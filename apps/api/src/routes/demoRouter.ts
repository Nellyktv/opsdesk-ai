import type { FastifyInstance } from 'fastify';
import { getDemo, showcase } from '../controllers/DemoController';

type Route = { Params: { id: string } };
export const demoRouter = async (app: FastifyInstance) => {
  app.get('/api/demo/:profile', getDemo);
  app.get('/api/showcase/runs', showcase.runs);
  app.get('/api/showcase/guides', showcase.guides);
  app.get<Route>('/api/showcase/runs/:id', (req) => showcase.run(req.params.id));
  app.get<Route>('/api/showcase/runs/:id/card', (req) => showcase.card(req.params.id, req.query));
  app.post<Route>('/api/showcase/runs/:id/ask', { bodyLimit: 8192 }, (req) =>
    showcase.ask(req.params.id, req.body),
  );
};
