import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { accountSchema, type Account } from '@opsdesk/shared';
import { Problem, forbidden } from '../errors/problem';

const COOKIE = 'opsdesk_session';
const HOURS = 8;
const secureEqual = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const token = (req: FastifyRequest) =>
  req.headers.cookie
    ?.split('; ')
    .find((x) => x.startsWith(COOKIE + '='))
    ?.slice(COOKIE.length + 1) ?? '';

export const demoMode =
  process.env.OPSDESK_DEMO === '1' ||
  (process.env.OPSDESK_DEMO === undefined &&
    !process.env.OPSDESK_PASSWORDS &&
    process.env.NODE_ENV !== 'production');
export const registerSession = (app: FastifyInstance) => {
  const demo = demoMode;
  const passwords = demo
    ? {}
    : z
        .record(z.string(), z.string().min(12))
        .parse(JSON.parse(process.env.OPSDESK_PASSWORDS ?? '{}'));
  if (!demo && !Object.keys(passwords).length) throw new Error('OPSDESK_PASSWORDS_REQUIRED');
  const sessions = new Map<string, { user: Account; expires: number }>();
  let attempts = 0,
    windowStart = Date.now();
  const authenticate = (request: FastifyRequest) => {
    const session = sessions.get(token(request));
    if (!session || session.expires <= Date.now()) throw new Problem(401, 'SESSION');
    return session.user;
  };
  const cookie = (id: string, ttl: number) =>
    COOKIE +
    '=' +
    id +
    '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' +
    ttl +
    (process.env.OPSDESK_HTTPS === '1' ? '; Secure' : '');
  app.get('/api/auth/config', async () => ({ demo }));
  app.get('/api/auth/me', async (req) => ({ user: authenticate(req), demo }));
  app.post('/api/auth/login', async (req, reply) => {
    const input = z
      .object({ user: accountSchema, password: z.string().max(256).default('') })
      .parse(req.body);
    const now = Date.now();
    if (now - windowStart > 60000) {
      windowStart = now;
      attempts = 0;
    }
    if (++attempts > 40) throw new Problem(429, 'RATE');
    if (
      !demo &&
      (!passwords[input.user] || !secureEqual(input.password, passwords[input.user] ?? ''))
    )
      throw new Problem(401, 'LOGIN');
    for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
    sessions.delete(token(req));
    const id = randomBytes(32).toString('hex');
    sessions.set(id, { user: input.user, expires: now + HOURS * 3600000 });
    reply.header('set-cookie', cookie(id, HOURS * 3600));
    return { user: input.user, demo };
  });
  app.post('/api/auth/logout', async (req, reply) => {
    sessions.delete(token(req));
    reply.header('set-cookie', cookie('', 0));
    return { ok: true };
  });
  return authenticate;
};
export const serviceOnly = (request: FastifyRequest) => {
  const secret = process.env.OPSDESK_WORKFLOW_TOKEN;
  if (!secret || !secureEqual(request.headers.authorization ?? '', 'Bearer ' + secret))
    throw forbidden();
};
