import { sessionSchema, okSchema, type Account } from '@opsdesk/shared';
import { z } from 'zod';
import { request } from './client.api';
export const getConfig = (signal: AbortSignal) =>
  request(z.object({ demo: z.boolean() }), 'auth/config', signal);
export const getMe = (signal: AbortSignal) => request(sessionSchema, 'auth/me', signal);
export const login = (user: Account, password: string) =>
  request(sessionSchema, 'auth/login', undefined, { user, password });
export const logout = () => request(okSchema, 'auth/logout', undefined, {});
