import { cardSchema, okSchema, type Action } from '@opsdesk/shared';
import { z } from 'zod';
import { request } from './client.api';
export const getCard = (id: string, doc: string, signal: AbortSignal) =>
  request(cardSchema, 'runs/' + id + '/card?doc=' + encodeURIComponent(doc), signal);
export const getTarget = (id: string, signal: AbortSignal) =>
  request(z.object({ runId: z.string(), doc: z.string() }), 'cases/' + id, signal);
export const saveAction = (id: string, data: Action) =>
  request(okSchema, 'cases/' + id + '/actions', undefined, data);
