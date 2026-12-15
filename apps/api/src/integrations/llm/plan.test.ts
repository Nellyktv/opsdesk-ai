import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { classify, type Plan } from './plan';

const local: Plan = { doc: 'WB-102', intent: 'guide', step: 2 };
const request = vi.fn<typeof fetch>();
const reply = (value: unknown) =>
  request.mockResolvedValueOnce(Response.json({ message: { content: JSON.stringify(value) } }));

beforeEach(() => {
  vi.stubEnv('DEEPSEEK_API_KEY', undefined);
  vi.stubEnv('OPSDESK_MODEL', 'test-model');
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  request.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  { ...local, doc: 'WB-103' },
  { ...local, step: 4 },
  { ...local, intent: 'close' },
  { ...local, amount: 5000 },
  { ...local, intent: 'summary', step: null },
  { ...local, intent: 'document' },
  { ...local, intent: 'clarify' },
  { ...local, step: null },
  { ...local, intent: 'draft', step: null },
  null,
])('rejects invalid model plan %j and preserves local fallback', async (value) => {
  reply(value);
  expect(await classify('Проверка', local.doc, local)).toEqual({ mode: 'fallback', plan: local });
});

it.each([
  { intent: 'summary', doc: null, step: 2 },
  { intent: 'guide', doc: null, step: 2 },
  { intent: 'document', doc: null, step: null },
])('rejects an inconsistent plan without a selected document %j', async (value) => {
  const summary: Plan = { intent: 'summary', doc: null, step: null };
  reply(value);
  expect(await classify('Итог', null, summary)).toEqual({ mode: 'fallback', plan: summary });
});

it('does not let the model override a clarification', async () => {
  const clarify: Plan = { ...local, intent: 'clarify', step: null };
  reply(local);
  expect(await classify('Закрой WB-102', local.doc, clarify)).toEqual({
    mode: 'fallback',
    plan: clarify,
  });
});

it('accepts a validated plan for the selected document', async () => {
  const plan = { ...local, step: 3 };
  reply(plan);
  expect(await classify('Как проверить результат?', local.doc, local)).toEqual({
    mode: 'model',
    plan,
  });
});

it('does not contact the provider when no model is configured', async () => {
  vi.stubEnv('OPSDESK_MODEL', undefined);
  expect(await classify('Проверка', local.doc, local)).toEqual({ mode: 'local', plan: local });
  expect(request).not.toHaveBeenCalled();
});

it.each([
  ['network error', new Error('offline')],
  ['timeout', new DOMException('timeout', 'TimeoutError')],
  ['HTTP error', Response.json({ message: { content: JSON.stringify(local) } }, { status: 503 })],
  ['broken envelope', Response.json({ message: {} })],
  ['invalid response JSON', new Response('invalid')],
  ['invalid plan JSON', Response.json({ message: { content: 'invalid' } })],
] as const)('falls back after %s', async (_reason, failure) => {
  if (failure instanceof Response) request.mockResolvedValueOnce(failure);
  else request.mockRejectedValueOnce(failure);
  expect(await classify('Проверка', local.doc, local)).toEqual({ mode: 'fallback', plan: local });
  expect(request).toHaveBeenCalledOnce();
});
