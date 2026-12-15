import { accounts, ticketSchema, type Account, type Action } from '@opsdesk/shared';
import { applyAction } from './case-service';
import { lock, type Tx } from './db';
import { getExample, parseImport } from './import-service';
import { saveSnapshot } from './snapshot-service';

type Run = Awaited<ReturnType<typeof saveSnapshot>>;
interface Story {
  doc: string;
  worker: 'finance1' | 'finance2' | 'operations1';
  request: string;
  take?: boolean;
  result?: string;
  decision?: 'return' | 'close';
  reason?: string;
}

const MINUTE = 60000;

const play = async (tx: Tx, run: Run, story: Story, offset: number) => {
  const { doc, worker, request, take, result, decision, reason } = story;
  const team = accounts[worker].team;
  const record = await tx.ticket.findUniqueOrThrow({
    where: { runId_doc: { runId: run.id, doc } },
  });
  let ticket = ticketSchema.parse(record);
  const time = (minutes: number) =>
    new Date(Math.min(Date.now(), run.created.getTime() + (offset + minutes) * MINUTE));
  const assigned = time(0);
  const step = (user: Account, action: Action['action'], minutes: number, note = '') => {
    const at = time(minutes);
    const command = { action, revision: ticket.revision, team, note };
    ticket = { ...ticket, ...applyAction(ticket, user, command, run.version, at) };
  };
  step('accountant', 'assign', 0, request);
  if (take || result) step(worker, 'take', 12);
  if (result) step(worker, 'submit', 47, result);
  if (decision) step('director', decision, 95, reason);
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
  const first = await create(november, '2026-12-01T06:00:00Z');
  await play(
    tx,
    first,
    {
      doc: 'WB-081',
      worker: 'finance1',
      request: 'Сверьте выплату за парку. В реестре не хватает 5 500 ₽.',
      result:
        'В приложении к отчёту нашли ещё одну выплату за 30 ноября. Запросили полную выписку.',
      decision: 'close',
      reason: 'Доплата подтверждена. Проверим сумму повторно при импорте выписки.',
    },
    8,
  );
  const revised = await create(await loadExample('revisedNovember'), '2026-12-02T07:15:00Z', first);
  await play(
    tx,
    revised,
    {
      doc: 'WB-082',
      worker: 'finance2',
      request: 'Уточните причину переплаты 1 300 ₽ по операции N02.',
      result: 'В платёж включили компенсацию доставки. Нашли её в приложении к отчёту.',
      decision: 'close',
      reason: 'Компенсация согласована. Отражаем отдельно от стоимости заказа.',
    },
    12,
  );
  await play(
    tx,
    revised,
    {
      doc: 'WB-083',
      worker: 'operations1',
      request: 'Заказ отгружен, но в выписке нет платежа. Проверьте дату приёмки.',
      result: 'Отгрузка принята складом. Запросили у площадки дату расчёта.',
      decision: 'return',
      reason: 'Приложите номер реестра отгрузки и ответ площадки по сроку выплаты.',
    },
    24,
  );
  await play(
    tx,
    revised,
    {
      doc: 'WB-084',
      worker: 'finance1',
      request: 'Проверьте удержание 3 300 ₽ по операции N03.',
      result: 'Нашли удержание за обратную доставку. Сумма совпадает с детализацией отчёта.',
    },
    38,
  );
  await play(
    tx,
    revised,
    {
      doc: 'WB-085',
      worker: 'finance2',
      request: 'Сопоставьте выплату по жилету с отчётом по возвратам за ноябрь.',
    },
    51,
  );

  const services = oldStudio ?? (await create(studio, '2026-12-14T08:30:00Z'));
  const store = oldShop ?? (await create(shop, '2026-12-14T09:00:00Z'));
  await play(
    tx,
    services,
    {
      doc: 'INV-2',
      worker: 'finance1',
      request: 'Проверьте график оплаты исследования. По счёту поступило только 7 000 ₽.',
    },
    6,
  );
  await play(
    tx,
    store,
    {
      doc: 'WB-103',
      worker: 'operations1',
      take: true,
      request: 'Проверьте статус выдачи пальто. В выписке за декабрь нет платежа по заказу.',
    },
    9,
  );
  await play(
    tx,
    store,
    {
      doc: 'WB-104',
      worker: 'finance2',
      request: 'Найдите источник дополнительных 2 000 ₽ по операции P04.',
      result:
        'В расчёт попала компенсация за доставку. Сверили её с приложением к отчёту площадки.',
    },
    17,
  );
};
