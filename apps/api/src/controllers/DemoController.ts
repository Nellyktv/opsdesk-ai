import { cardQuery, questionSchema } from './queries';
import {
  demoVersions,
  demoDetail,
  demoCard,
  demoGuides,
  demoAnswer,
} from '../service/showcase-service';

import type { FastifyReply, FastifyRequest } from 'fastify';
import { profileSchema } from '@opsdesk/shared';
import { getDemoRun } from '../service/demo-service';

export const getDemo = async (
  request: FastifyRequest<{ Params: { profile: string } }>,
  reply: FastifyReply,
) => {
  const profile = profileSchema.safeParse(request.params.profile);
  if (!profile.success) return reply.code(400).send({ code: 'INVALID_PROFILE' });
  return getDemoRun(profile.data);
};

export const showcase = {
  runs: demoVersions,
  guides: demoGuides,
  run: demoDetail,
  card: (id: string, query: unknown) => demoCard(id, cardQuery.parse(query).doc),
  ask: (id: string, body: unknown) => {
    const { question, doc } = questionSchema.parse(body);
    return demoAnswer(id, question, doc);
  },
};
