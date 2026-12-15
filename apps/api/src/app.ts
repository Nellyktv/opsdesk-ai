import Fastify from 'fastify';
import { ZodError } from 'zod';
import { MAX_BYTES } from '@opsdesk/shared';
import { demoRouter } from './routes/demoRouter';
import { workspaceRouter } from './routes/workspaceRouter';
import { Problem } from './errors/problem';

export const createApp = () => {
  const app = Fastify({ logger: false, bodyLimit: MAX_BYTES * 4 + 16384 });
  app.addHook('onRequest', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'no-store');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    );
    if (
      req.method === 'POST' &&
      !req.url.startsWith('/api/service/') &&
      req.headers['x-opsdesk'] !== '1'
    )
      throw new Problem(403, 'FORBIDDEN');
  });
  app.setErrorHandler((error: Error, req, reply) => {
    if (error instanceof Problem)
      return reply.code(error.status).send({ code: error.code, issues: error.issues });
    if (error instanceof ZodError) return reply.code(400).send({ code: 'INVALID' });
    if ('statusCode' in error) {
      if (error.statusCode === 413) return reply.code(413).send({ code: 'FILE_SIZE' });
      if (error.statusCode === 400 || error.statusCode === 415)
        return reply.code(error.statusCode).send({ code: 'INVALID' });
    }
    console.warn('REQUEST_ERROR', req.id);
    return reply.code(500).send({ code: 'UNAVAILABLE' });
  });
  app.register(demoRouter);
  app.register(workspaceRouter);
  return app;
};
