import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { classify, type Plan } from './plan';

const local: Plan = { intent: 'guide', doc: 'WB-102', step: 1 };
const modelPlan = { ...local, step: 2 };
const request = vi.fn<typeof fetch>();
const ask = () => classify('Что проверить по WB-102?', local.doc, local);
const reply = (content: unknown, finish_reason = 'stop') =>
  Response.json({
    choices: [{ finish_reason, message: { content: JSON.stringify(content) } }],
  });

beforeEach(() => {
  vi.stubGlobal('fetch', request);
  vi.stubEnv('OPSDESK_MODEL', undefined);
  vi.stubEnv('DEEPSEEK_API_KEY', 'test-only');
});
afterEach(() => {
  request.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('uses Flash with JSON mode and only sends the question and selected document', async () => {
  request.mockResolvedValueOnce(reply(modelPlan));
  expect(await ask()).toEqual({ mode: 'model', plan: modelPlan });
  expect(request).toHaveBeenCalledOnce();
  const [url, init] = request.mock.calls[0] ?? [];
  expect(url).toBe('https://api.deepseek.com/chat/completions');
  expect(init?.redirect).toBe('error');
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-only');
  const body = JSON.parse(String(init?.body));
  expect(body).toMatchObject({
    model: 'deepseek-flash',
    thinking: { type: 'disabled' },
    response_format: { type: 'json_object' },
    stream: false,
  });
  expect(body.messages).toHaveLength(2);
  expect(body.messages[0].content).toMatch(/json/i);
  expect(JSON.parse(body.messages[1].content)).toEqual({
    question: 'Что проверить по WB-102?',
    doc: 'WB-102',
  });
  expect(init?.body).not.toContain('test-only');
});

it.each([
  ['unauthorized', new Response(null, { status: 401 })],
  ['insufficient funds', new Response(null, { status: 402 })],
  ['rate limited', new Response(null, { status: 429 })],
  ['truncated', reply(modelPlan, 'length')],
  ['empty choices', Response.json({ choices: [] })],
  [
    'invalid json',
    Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'x' } }] }),
  ],
  ['wrong document', reply({ ...local, doc: 'WB-101' })],
  ['unexpected amount', reply({ ...local, amount: 900 })],
  ['incompatible step', reply({ ...local, step: null })],
  ['timeout', new DOMException('timeout', 'TimeoutError')],
] as const)('uses the safe local plan after %s', async (_, response) => {
  if (response instanceof Response) request.mockResolvedValueOnce(response);
  else request.mockRejectedValueOnce(response);
  expect(await ask()).toEqual({ mode: 'fallback', plan: local });
  expect(request).toHaveBeenCalledOnce();
});

it('never sends the key to a local Ollama model', async () => {
  vi.stubEnv('OPSDESK_MODEL', 'local-test');
  request.mockResolvedValueOnce(Response.json({ message: { content: JSON.stringify(modelPlan) } }));
  expect(await ask()).toEqual({ mode: 'model', plan: modelPlan });
  const [url, init] = request.mock.calls[0] ?? [];
  expect(url).toBe('http://127.0.0.1:11434/api/chat');
  expect(new Headers(init?.headers).has('authorization')).toBe(false);
});
it('does not make a network request if Flash was selected without a key', async () => {
  vi.stubEnv('OPSDESK_MODEL', 'deepseek-flash');
  vi.stubEnv('DEEPSEEK_API_KEY', '  ');
  expect(await ask()).toEqual({ mode: 'fallback', plan: local });
  expect(request).not.toHaveBeenCalled();
});
it('can keep a test run local even with a configured key', async () => {
  vi.stubEnv('OPSDESK_MODEL', 'rules-only');
  expect(await ask()).toEqual({ mode: 'local', plan: local });
  expect(request).not.toHaveBeenCalled();
});

it('restricts a question without a document to summary and clarification', async () => {
  const summary: Plan = { intent: 'summary', doc: null, step: null };
  request.mockResolvedValueOnce(reply(summary));
  expect(await classify('Из чего сложилась разница?', null, summary)).toEqual({
    mode: 'model',
    plan: summary,
  });
  const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
  expect(body.messages[0].content).toContain('"intent":"summary"');
  expect(body.messages[0].content).toContain('"intent":"clarify"');
  expect(body.messages[0].content).not.toContain('guide');
});

it('rejects instructions instead of a summary without a selected document', async () => {
  const summary: Plan = { intent: 'summary', doc: null, step: null };
  request.mockResolvedValueOnce(reply({ intent: 'guide', doc: null, step: 2 }));
  expect(await classify('Из чего сложилась разница?', null, summary)).toEqual({
    mode: 'fallback',
    plan: summary,
  });
});
