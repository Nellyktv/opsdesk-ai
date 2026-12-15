import { guidesSchema } from '@opsdesk/shared';
import { request } from './client.api';
export const getGuides = (signal: AbortSignal) => request(guidesSchema, 'guides', signal);
