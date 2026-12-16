import { ticketSchema } from '@opsdesk/shared';
import { examples, playStory, type Story } from './portfolio-stories';
import { lock, type Tx } from './db';
import { getExample, parseImport } from './import-service';
import { saveSnapshot } from './snapshot-service';

type Run = Awaited<ReturnType<typeof saveSnapshot>>;

const play = async (tx: Tx, run: Run, stories: readonly Story[]) => {
  for (const story of stories) {
    const record = await tx.ticket.findUniqueOrThrow({
      where: { runId_doc: { runId: run.id, doc: story.doc } },
    });
    const { ticket, assigned, team } = playStory(ticketSchema.parse(record), run, story);
    const { id, revision, state, history } = ticket;
    await tx.ticket.update({
      where: { id },
      data: { state, revision, history, team, worker: ticket.worker },
    });
    // Исторические учебные события не должны попадать в очередь n8n.
    const notice = await tx.notice.create({
      data: { ticketId: id, team, state: 'sent', created: assigned },
    });
    await tx.receipt.create({ data: { id: notice.id, received: assigned } });
  }
};

const loadExample = async (name: Parameters<typeof getExample>[0]) =>
  parseImport(await getExample(name));

export const seedPortfolio = async (tx: Tx, allowUpgrade: boolean) => {
  await lock(tx, 'opsdesk/portfolio');
  const count = await tx.snapshot.count();
  if (count && (!allowUpgrade || count !== 2)) return;
  const shop = await loadExample('shop');
  const studio = await loadExample('studio');
  const november = await loadExample('november');
  for (const { key } of [shop, studio, november]) await lock(tx, key);
  const existing = await tx.snapshot.findMany({
    take: 3,
    select: { id: true, key: true, hash: true, version: true, created: true },
  });
  const original = (input: typeof shop) =>
    existing.find((r) => r.key === input.key && r.version === 1 && r.hash === input.hash);
  const oldShop = original(shop);
  const oldStudio = original(studio);
  if (existing.length) {
    if (!allowUpgrade || existing.length !== 2 || !oldShop || !oldStudio) return;
    const untouched = { state: 'new', revision: 1, team: null, worker: null };
    if ((await tx.ticket.count()) !== 4 || (await tx.ticket.count({ where: untouched })) !== 4)
      return;
    if (await tx.notice.count()) return;
  }

  const create = (input: typeof shop, date: string, previous: Run | null = null) =>
    saveSnapshot(tx, input, previous, 'accountant', new Date(date));
  const first = await create(november, examples.november.date);
  await play(tx, first, examples.november.stories);
  const revised = await create(
    await loadExample('revisedNovember'),
    examples.revisedNovember.date,
    first,
  );
  await play(tx, revised, examples.revisedNovember.stories);
  const services = oldStudio ?? (await create(studio, examples.studio.date));
  const store = oldShop ?? (await create(shop, examples.shop.date));
  await play(tx, services, examples.studio.stories);
  await play(tx, store, examples.shop.stories);
};
