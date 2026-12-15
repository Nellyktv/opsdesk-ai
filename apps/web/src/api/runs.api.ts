import { versionsSchema, detailSchema } from '@opsdesk/shared';
import { request } from './client.api';
export const getRuns = (signal: AbortSignal) => request(versionsSchema, 'runs', signal);
export const getRun = (id: string, signal: AbortSignal) =>
  request(detailSchema, 'runs/' + id, signal);
