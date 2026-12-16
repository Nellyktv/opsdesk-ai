import { afterAll, expect, it, vi } from 'vitest';
import { cardSchema, detailSchema, versionsSchema } from '@opsdesk/shared';
import { createApp } from './app';
import { classify } from './integrations/llm/plan';

vi.mock('./integrations/llm/plan', () => ({ classify: vi.fn() }));
vi.mock('./service/db', () => ({ db: {}, latest: vi.fn(), lock: vi.fn() }));

const app = createApp();
afterAll(() => app.close());
const post = (url: string, payload: object = {}) =>
  app.inject({ method: 'POST', url, headers: { 'x-opsdesk': '1' }, payload });

it('opens only fixture snapshots without creating a session or requiring a database', async () => {
  const response = await app.inject('/api/showcase/runs');
  expect(response.statusCode).toBe(200);
  expect(response.headers['set-cookie']).toBeUndefined();
  const runs = versionsSchema.parse(response.json());
  expect(runs.map((r) => r.id)).toEqual(['shop', 'studio', 'revisedNovember', 'november']);
  expect(runs.filter((r) => r.active)).toHaveLength(3);
  const run = detailSchema.parse((await app.inject('/api/showcase/runs/shop')).json());
  expect(run.totals?.difference).toBe(-1840000);
  const card = cardSchema.parse(
    (await app.inject('/api/showcase/runs/revisedNovember/card?doc=WB-083')).json(),
  );
  expect(card.ticket?.history.at(-1)?.action).toBe('return');
  expect((await app.inject('/api/showcase/guides')).json()).toHaveLength(3);
  expect((await app.inject('/api/runs')).statusCode).toBe(401);
  expect((await post('/api/cases/shop-WB-103/actions')).statusCode).toBe(401);
});

it.each(['runs/private', 'runs/shop/card?doc=INV-2', 'notices'])(
  'does not expose %s',
  async (path) => {
    expect((await app.inject('/api/showcase/' + path)).statusCode).toBe(404);
  },
);
it.each(['cases/shop-WB-103/actions', 'imports/preview', 'answers/demo/feedback'])(
  'does not register %s',
  async (path) => {
    expect((await post('/api/showcase/' + path)).statusCode).toBe(404);
  },
);
it('answers only from the selected fixture, with no external classifier', async () => {
  const url = '/api/showcase/runs/shop/ask';
  expect((await post(url, { question: 'Из чего сложилась разница?' })).json()).toMatchObject({
    mode: 'local',
    total: -1840000,
  });
  expect((await post(url, { question: 'Что проверить?', doc: 'INV-2' })).statusCode).toBe(404);
  expect((await post(url, { question: ' ' })).statusCode).toBe(400);
  expect(classify).not.toHaveBeenCalled();
});
