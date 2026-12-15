import { answerSchema, okSchema } from '@opsdesk/shared';
import { request } from './client.api';
export const ask = (id: string, question: string, doc?: string) =>
  request(answerSchema, 'runs/' + id + '/ask', undefined, { question, doc });
export const feedback = (id: string, category: string) =>
  request(okSchema, 'answers/' + id + '/feedback', undefined, { category });
