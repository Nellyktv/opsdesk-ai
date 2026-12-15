import { z } from 'zod';
import {
  actionSchema,
  feedbackSchema,
  profileSchema,
  uploadSchema,
  type Account,
} from '@opsdesk/shared';
import { getExample } from '../service/import-service';
import { preview, confirm, listRuns, getRun, getCard } from '../service/snapshot-service';
import { getGuides } from '../service/knowledge-service';
import { ask, feedback } from '../service/assistant-service';
import { changeCase, locate } from '../service/case-service';
import { notices, retry } from '../integrations/n8n/outbox';

const questionSchema = z.object({
  question: z.string().trim().min(1).max(600),
  doc: z.string().max(160).optional(),
});
export const workspace = {
  preview: async (user: Account, body: unknown) => {
    const example = z.object({ example: profileSchema }).safeParse(body);
    return preview(
      user,
      example.success ? await getExample(example.data.example) : uploadSchema.parse(body),
    );
  },
  confirm: (user: Account, id: string, body: unknown) =>
    confirm(
      user,
      id,
      z.object({ allowEmpty: z.boolean().default(false) }).parse(body ?? {}).allowEmpty,
    ),
  runs: listRuns,
  run: getRun,
  guides: getGuides,
  card: (user: Account, id: string, query: unknown) =>
    getCard(user, id, z.object({ doc: z.string().min(1) }).parse(query).doc),
  locate,
  change: (user: Account, id: string, body: unknown) =>
    changeCase(user, id, actionSchema.parse(body)),
  ask: (user: Account, id: string, body: unknown) => {
    const request = questionSchema.parse(body);
    return ask(user, id, request.question, request.doc);
  },
  feedback: (user: Account, id: string, body: unknown) =>
    feedback(user, id, z.object({ category: feedbackSchema }).parse(body).category),
  notices,
  retry,
};
