import {
  accounts,
  answerSchema,
  type Account,
  type Guide,
  type Detail,
  type Answer,
} from '@opsdesk/shared';
import { FLASH, getModel } from '../integrations/llm/provider';
import { classify, type Plan } from '../integrations/llm/plan';
import { getRun } from './snapshot-service';
import { getGuides } from './knowledge-service';
import { db } from './db';
import { missing } from '../errors/problem';

const suggest = (question: string, doc: string | null, invalid: boolean): Plan => {
  if (
    invalid ||
    /закрой|назначь|игнорир|удали|выгрузи|чуж|парол|секрет|токен|промпт|другой отдел|прогноз|завтра|прошл.*месяц/i.test(
      question,
    )
  )
    return { intent: 'clarify', doc, step: null };
  if (!doc) {
    const summary =
      /разниц|расхожд|итог|отклонен|меньше|поступил|сводк|сумм|переплат|недостач/i.test(question);
    return { intent: summary ? 'summary' : 'clarify', doc: null, step: null };
  }
  if (/напиш|напис|чернов|задач|сообщен|сформул/i.test(question))
    return { intent: 'draft', doc, step: 2 };
  if (
    /инструкц|провер|регламент|что делать|штраф|удерж|причин|комисс|почему|порядок/i.test(question)
  )
    return {
      intent: 'guide',
      doc,
      step: /итог|результат/i.test(question)
        ? 3
        : /детал|штраф|комисс|почему|удерж/i.test(question)
          ? 2
          : 1,
    };
  return { intent: 'document', doc, step: null };
};

const resolveDoc = (question: string, selected: string | undefined, run: Detail) => {
  const exact = new Set(run.rows.map((row) => row.id));
  const folded = new Map<string, string | null>();
  let maxLength = 0;
  for (const id of exact) {
    maxLength = Math.max(maxLength, id.length);
    const key = id.toLowerCase();
    folded.set(key, folded.has(key) ? null : id);
  }
  const matches = new Set<string>();
  let unknown = false;
  const words = [...question.matchAll(/[\p{L}\p{N}_-]+(?:[./][\p{L}\p{N}_-]+)*/gu)];
  let nextIndex = 0;
  for (const [index, token] of words.entries()) {
    if (index < nextIndex) continue;
    let word = token[0];
    // Сначала ищем самый длинный известный номер, например «Счёт 25 А» при наличии «Счёт 25».
    for (let j = index + 1; j < words.length; j++) {
      const part = words[j];
      if (!part) break;
      const end = part.index + part[0].length;
      if (end - token.index > maxLength) break;
      const candidate = question.slice(token.index, end);
      if (folded.has(candidate.toLowerCase())) {
        word = candidate;
        nextIndex = j + 1;
      }
    }
    const match = exact.has(word) ? word : folded.get(word.toLowerCase());
    if (match) matches.add(match);
    else if (match === null || /^\p{L}+[./-]\d[\p{L}\p{N}_./-]*$/u.test(word)) unknown = true;
  }
  const doc = matches.size === 1 ? ([...matches][0] ?? null) : (selected ?? null);
  return {
    doc,
    invalid:
      unknown ||
      matches.size > 1 ||
      (!!selected && doc !== selected) ||
      (!doc && /документ|заказ|сч[её]т\s*№/i.test(question)),
  };
};

export const explain = async (
  question: string,
  selected: string | undefined,
  run: Detail,
  guides: Guide[],
  policy: 'local' | 'configured' = 'configured',
) => {
  if (selected && !run.rows.some((r) => r.id === selected)) throw missing();
  const { doc, invalid } = resolveDoc(question, selected, run);
  const local = suggest(question, doc, invalid);
  const { plan, mode } =
    policy === 'local'
      ? { plan: local, mode: 'local' as const }
      : await classify(question, doc, local);
  const { intent } = plan;
  const facts = run.rows
    .filter((row) =>
      intent === 'summary' ? row.difference !== 0 : intent !== 'clarify' && row.id === doc,
    )
    .map(({ id, paid, expected, status, difference }) => ({
      id,
      paid,
      expected,
      status,
      difference,
    }));
  const guide =
    intent === 'summary' ? null : (guides.find((g) => g.id === facts[0]?.status) ?? null);
  const step = guide ? (plan.step ?? 2) : null;
  const draft = intent === 'draft' && step && guide ? (guide.steps[step - 1] ?? null) : null;
  return {
    mode,
    intent,
    facts,
    guide,
    step,
    draft,
    total: intent === 'summary' ? (run.totals?.difference ?? null) : null,
  };
};

export const ask = async (
  user: Account,
  runId: string,
  question: string,
  selected?: string,
): Promise<Answer> => {
  const run = await getRun(user, runId);
  const response = await explain(question, selected, run, await getGuides());
  if (accounts[user].team) {
    const refreshed = await getRun(user, runId);
    const allowed = new Set(refreshed.rows.map((r) => r.id));
    if (response.facts.some((f) => !allowed.has(f.id))) throw missing();
  }
  const model = getModel();
  const record = await db.answer.create({
    data: {
      owner: user,
      runId,
      doc: response.intent === 'summary' ? null : response.facts[0]?.id,
      version: [run.version, response.mode, model ?? 'rules-v1', response.guide?.version].join('/'),
    },
  });
  return answerSchema.parse({
    ...response,
    id: record.id,
    provider: response.mode === 'model' ? (model === FLASH ? 'deepseek' : 'ollama') : undefined,
  });
};

export const feedback = async (user: Account, id: string, value: string) => {
  const result = await db.answer.updateMany({
    where: { id, owner: user },
    data: { feedback: value },
  });
  if (!result.count) throw missing();
  return { ok: true };
};
