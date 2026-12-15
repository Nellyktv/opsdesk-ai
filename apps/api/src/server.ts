import { fileURLToPath } from 'node:url';
import staticFiles from '@fastify/static';
import config from '../../../config.json' with { type: 'json' };
import { createApp } from './app';
import { seedGuides } from './service/knowledge-service';
import { db } from './service/db';
import { startOutbox } from './integrations/n8n/outbox';
import { seedPortfolio } from './service/portfolio-service';
import { demoMode } from './middleware/session';
const app = createApp();
if (process.env.OPSDESK_STATIC === '1')
  app.register(staticFiles, { root: fileURLToPath(new URL('../../web/dist/', import.meta.url)) });
await seedGuides();
if (demoMode || process.env.OPSDESK_SEED_DEMO === '1') {
  await db.$transaction((tx) => seedPortfolio(tx, demoMode), { timeout: 30000 });
}
const timer = startOutbox();
app.addHook('onClose', async () => {
  clearInterval(timer);
  await db.$disconnect();
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void app.close());
console.log(
  'OpsDesk',
  await app.listen({
    host: process.env.OPSDESK_HOST ?? '127.0.0.1',
    port: Number(process.env.OPSDESK_PORT ?? config.apiPort),
  }),
);
