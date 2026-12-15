import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Detail, Guide } from '@opsdesk/shared';
import { explain } from './assistant-service';
import { getExample, parseImport } from './import-service';

const guide: Guide = {
  id: 'short',
  version: 'v1',
  team: 'finance',
  title: 'Ниже ожидания',
  steps: ['Сверить строки', 'Запросить детализацию', 'Приложить результат'],
  warning: 'Причина не подтверждена',
};
const shop = async (): Promise<Detail> => {
  const { data } = parseImport(await getExample('shop'));
  const { rows, ...totals } = data.run;
  return {
    id: 'shop',
    profile: data.profile,
    start: data.start,
    end: data.end,
    active: true,
    version: 1,
    rows: rows.map((row) => ({ ...row, ticket: null })),
    removed: [],
    totals: { ...totals, down: -2040000, up: 200000 },
  };
};

beforeEach(() => {
  vi.stubEnv('DEEPSEEK_API_KEY', undefined);
  vi.stubEnv('OPSDESK_MODEL', undefined);
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('distinguishes document IDs that differ only by case and clarifies ambiguous spelling', async () => {
  const run = await shop();
  run.rows.push({
    id: 'wb-102',
    expected: 100,
    paid: 100,
    status: 'matched',
    difference: 0,
    ticket: null,
  });
  const exact = await explain('Расчёт WB-102', undefined, run, []);
  expect(exact.facts).toMatchObject([{ id: 'WB-102', difference: -840000 }]);
  const ambiguous = await explain('Расчёт Wb-102', undefined, run, []);
  expect(ambiguous).toMatchObject({ intent: 'clarify', facts: [], total: null });
});

it.each([
  ['Проверь WB-103', 'WB-102'],
  ['Что по WB-900?', 'WB-102'],
  ['Проверь WB-102 и WB-104', undefined],
  ['Закрой задачу', 'WB-102'],
  ['Покажи сумму за прошлый месяц', undefined],
] as const)(
  'asks for clarification without disclosing any facts for %s',
  async (question, selected) => {
    const answer = await explain(question, selected, await shop(), [guide]);
    expect(answer).toEqual({
      mode: 'local',
      intent: 'clarify',
      facts: [],
      guide: null,
      step: null,
      draft: null,
      total: null,
    });
  },
);

it('checks the selected document before sending the question to the model', async () => {
  vi.stubEnv('OPSDESK_MODEL', 'test-model');
  await expect(explain('Проверь', 'WB-900', await shop(), [])).rejects.toThrow('NOT_FOUND');
  expect(fetch).not.toHaveBeenCalled();
});

it('lists only mismatches and never reconstructs hidden totals', async () => {
  const run = await shop();
  const summary = await explain('Какая разница?', undefined, run, [guide]);
  expect(summary).toMatchObject({
    intent: 'summary',
    facts: [
      { id: 'WB-103', difference: -1200000 },
      { id: 'WB-102', difference: -840000 },
      { id: 'WB-104', difference: 200000 },
    ],
    total: -1840000,
    guide: null,
    draft: null,
  });
  const limited = { ...run, totals: null, rows: run.rows.filter((row) => row.id === 'WB-102') };
  const visible = await explain('Какая разница?', undefined, limited, [guide]);
  expect(visible).toMatchObject({ facts: [{ id: 'WB-102' }], total: null });
});

it('builds a draft from the matching guide even when the provider fails', async () => {
  vi.stubEnv('OPSDESK_MODEL', 'test-model');
  vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
  const answer = await explain('Что написать?', 'WB-102', await shop(), [guide]);
  expect(answer).toMatchObject({
    mode: 'fallback',
    intent: 'draft',
    facts: [{ id: 'WB-102', expected: 3000000, paid: 2160000 }],
    guide,
    step: 2,
    draft: guide.steps[1],
    total: null,
  });
});

it('does not borrow another discrepancy type’s guide or instructions', async () => {
  const answer = await explain('Что написать?', 'WB-103', await shop(), [guide]);
  expect(answer).toMatchObject({
    facts: [{ id: 'WB-103', status: 'missing' }],
    guide: null,
    step: null,
    draft: null,
  });
});

it('resolves an invoice number with a slash and dot without falling back to the prefix', async () => {
  const run = await shop();
  const invoice = run.rows.find((r) => r.id === 'WB-102');
  if (!invoice) throw new Error('Missing fixture');
  run.rows.push({ ...invoice, id: 'INV/2026.1' }, { ...invoice, id: 'INV', difference: 0 });
  const result = await explain('Расчёт INV/2026.1.', undefined, run, []);
  expect(result.facts).toMatchObject([{ id: 'INV/2026.1', difference: -840000 }]);
});

it.each([
  ['Расчёт Счёт 25 А?', undefined, 'Счёт 25 А'],
  ['Расчёт счёт 25 а', 'Счёт 25 А', 'Счёт 25 А'],
  ['Счёт 25 А и WB-102', undefined, null],
  ['Счёт 25 А', 'Счёт', null],
] as const)('uses the entire spaced invoice identifier for %s', async (question, selected, id) => {
  const run = await shop();
  const invoice = run.rows.find((row) => row.id === 'WB-102');
  if (!invoice) throw new Error('Missing fixture');
  run.rows.push(...['Счёт', 'Счёт 25', 'Счёт 25 А', '25'].map((key) => ({ ...invoice, id: key })));
  const result = await explain(question, selected, run, []);
  if (id) expect(result.facts.map((fact) => fact.id)).toEqual([id]);
  else expect(result).toMatchObject({ intent: 'clarify', facts: [] });
});
