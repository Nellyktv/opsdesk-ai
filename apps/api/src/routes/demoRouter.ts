import type { FastifyInstance } from 'fastify';
import { getDemo } from '../controllers/DemoController';

export const demoRouter = async (app: FastifyInstance) => {
  app.get('/api/demo/:profile', getDemo);
};
