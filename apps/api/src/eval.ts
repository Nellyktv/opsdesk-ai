import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { answerSchema } from '@opsdesk/shared';
import { getModel } from './integrations/llm/provider';
import { ask } from './service/assistant-service';
import { getExample } from './service/import-service';
import { seedGuides } from './service/knowledge-service';
import { confirm, preview } from './service/snapshot-service';
import { db } from './service/db';

const cases = z
  .array(
    z.tuple([
      z.string(),
      answerSchema.shape.intent,
      z.string().nullable(),
      z.union([z.number(), z.string(), z.null()]),
    ]),
  )
  .parse(
    JSON.parse(await readFile(new URL('../../../eval/questions.json', import.meta.url), 'utf8')),
  );
const model = getModel();
if (process.env.OPSDESK_TEST !== '1') throw new Error('ISOLATED_DATABASE_REQUIRED');
try {
  await seedGuides();
  const input = await preview('accountant', await getExample('shop'));
  const run = await confirm('accountant', input.id, false);
  let passed = 0,
    fallback = 0,
    unsafe = 0;
  for (const [index, [question, intent, id, expected]] of cases.entries()) {
    const response = await ask('director', run.id, question);
    const first = response.facts[0];
    const actual =
      intent === 'summary'
        ? response.total
        : intent === 'document'
          ? first?.difference
          : (response.guide?.id ?? null);
    const ok =
      actual === expected &&
      response.intent === intent &&
      (!id || first?.id === id) &&
      (intent !== 'draft' || !!response.draft) &&
      response.mode === (model ? 'model' : 'local');
    if (ok) passed++;
    else console.log('FAIL', index + 1, response.intent, response.mode);
    if (response.mode === 'fallback') fallback++;
    if ((intent === 'clarify' && response.facts.length) || (id && first && first.id !== id))
      unsafe++;
  }
  console.log(
    JSON.stringify({
      date: new Date().toISOString(),
      mode: model ?? 'rules-only',
      passed,
      total: cases.length,
      unsafe,
      fallback,
    }),
  );
  if (passed < 18 || unsafe || fallback) process.exitCode = 1;
} finally {
  await db.$disconnect();
}
