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
