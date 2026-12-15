import { noticesSchema, okSchema } from '@opsdesk/shared';
import { request } from './client.api';
export const getNotices = (signal: AbortSignal) => request(noticesSchema, 'notices', signal);
export const retry = (id: string) => request(okSchema, 'notices/' + id + '/retry', undefined, {});
