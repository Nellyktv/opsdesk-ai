import { failureSchema, type Failure } from '@opsdesk/shared';
import { showcase } from '../shared/viewer';
import type { z } from 'zod';

export class RequestError extends Error {
  constructor(readonly data: Failure) {
    super(data.code);
  }
}
export const request = async <T>(
  schema: z.ZodType<T>,
  path: string,
  signal?: AbortSignal,
  body?: object,
): Promise<T> => {
  const res = await fetch((showcase ? '/api/showcase/' : '/api/') + path, {
    credentials: showcase ? 'omit' : 'same-origin',
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json', 'X-Opsdesk': '1' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const payload: unknown = await res.json();
  if (!res.ok) {
    if (!showcase && res.status === 401 && !path.startsWith('auth/')) location.reload();
    throw new RequestError(failureSchema.parse(payload));
  }
  return schema.parse(payload);
};
