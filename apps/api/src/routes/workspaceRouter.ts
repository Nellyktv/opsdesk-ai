import type { FastifyInstance } from 'fastify';
import { workspace as c } from '../controllers/WorkspaceController';
import { registerSession, serviceOnly } from '../middleware/session';
import { queue, receive, ack } from '../integrations/n8n/outbox';

type Route = { Params: { id: string } };
export const workspaceRouter = async (app: FastifyInstance) => {
  const user = registerSession(app);
  app.post('/api/imports/preview', async (req) => c.preview(user(req), req.body));
  app.post<Route>('/api/imports/:id/confirm', async (req) =>
    c.confirm(user(req), req.params.id, req.body),
  );
  app.get('/api/runs', async (req) => c.runs(user(req)));
  app.get<Route>('/api/runs/:id', async (req) => c.run(user(req), req.params.id));
  app.get<Route>('/api/runs/:id/card', async (req) => c.card(user(req), req.params.id, req.query));
  app.get<Route>('/api/cases/:id', async (req) => c.locate(user(req), req.params.id));
  app.post<Route>('/api/cases/:id/actions', async (req) =>
    c.change(user(req), req.params.id, req.body),
  );
  app.get('/api/guides', async (req) => {
    user(req);
    return c.guides();
  });
  app.post<Route>('/api/runs/:id/ask', async (req) => c.ask(user(req), req.params.id, req.body));
  app.post<Route>('/api/answers/:id/feedback', async (req) =>
    c.feedback(user(req), req.params.id, req.body),
  );
  app.get('/api/notices', async (req) => c.notices(user(req)));
  app.post<Route>('/api/notices/:id/retry', async (req) => c.retry(user(req), req.params.id));
  app.get('/api/service/queue', async (req) => {
    serviceOnly(req);
    return queue();
  });
  app.post<Route>('/api/service/receive/:id', async (req) => {
    serviceOnly(req);
    return receive(req.params.id);
  });
  app.post<Route>('/api/service/ack/:id', async (req) => {
    serviceOnly(req);
    return ack(req.params.id);
  });
};
