import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createApp } from './app';

const headers = { 'x-opsdesk': '1' };
const login = '/api/auth/login';
let app: ReturnType<typeof createApp>;
beforeEach(() => {
  app = createApp();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await app.close();
});
const signIn = async () => {
  const result = await app.inject({
    method: 'POST',
    url: login,
    headers,
    payload: { user: 'accountant' },
  });
  expect(result.statusCode).toBe(200);
  expect(result.cookies[0]).toMatchObject({ httpOnly: true, path: '/api' });
  return result.headers['set-cookie']?.toString().split(';')[0] ?? '';
};
const me = (cookie: string) => app.inject({ url: '/api/auth/me', headers: { cookie } });
it('does not accept an unknown account', async () => {
  expect(
    (await app.inject({ method: 'POST', url: login, headers, payload: { user: 'unknown' } }))
      .statusCode,
  ).toBe(400);
});
it('rejects a write without the client header', async () => {
  expect(
    (await app.inject({ method: 'POST', url: login, payload: { user: 'director' } })).statusCode,
  ).toBe(403);
});
it.each([
  ['application/json', '{', 400],
  ['text/csv', 'invalid', 415],
] as const)(
  'reports client errors for %s without echoing the payload',
  async (type, payload, status) => {
    const res = await app.inject({
      method: 'POST',
      url: login,
      headers: { ...headers, 'content-type': type },
      payload,
    });
    expect(res.statusCode).toBe(status);
    expect(res.json()).toEqual({ code: 'INVALID' });
  },
);
it('expires sessions after eight hours', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const cookie = await signIn();
  const end = Date.now() + 8 * 3600000;
  vi.setSystemTime(end - 1);
  expect((await me(cookie)).statusCode).toBe(200);
  vi.setSystemTime(end);
  expect((await me(cookie)).statusCode).toBe(401);
});
it('invalidates previous authentication on switching accounts and on logout', async () => {
  const cookie = await signIn();
  const next = await app.inject({
    method: 'POST',
    url: login,
    headers: { ...headers, cookie },
    payload: { user: 'finance1' },
  });
  expect((await me(cookie)).statusCode).toBe(401);
  const current = next.headers['set-cookie']?.toString().split(';')[0] ?? '';
  expect((await me(current)).json().user).toBe('finance1');
  await app.inject({
    method: 'POST',
    url: '/api/auth/logout',
    headers: { ...headers, cookie: current },
  });
  expect((await me(current)).statusCode).toBe(401);
});
it('requires the configured password outside demo mode', async () => {
  const password = randomUUID();
  vi.stubEnv('OPSDESK_DEMO', '0');
  vi.stubEnv('OPSDESK_PASSWORDS', JSON.stringify({ director: password }));
  vi.resetModules();
  const { createApp: makeApp } = await import('./app');
  const protectedApp = makeApp();
  try {
    const auth = (user: string, value: string) =>
      protectedApp.inject({
        method: 'POST',
        url: login,
        headers,
        payload: { user, password: value },
      });
    expect((await auth('director', '')).statusCode).toBe(401);
    expect((await auth('accountant', password)).statusCode).toBe(401);
    const res = await auth('director', password);
    expect(res.json()).toEqual({ user: 'director', demo: false });
  } finally {
    await protectedApp.close();
    vi.resetModules();
  }
});
