import { accounts, type Account, type Action, type Ticket } from '@opsdesk/shared';
import { applyAction } from './case-service';

export interface Story {
  offset: number;
  doc: string;
  worker: 'finance1' | 'finance2' | 'operations1';
  request: string;
  take?: boolean;
  result?: string;
  decision?: 'return' | 'close';
  reason?: string;
}

const MINUTE = 60000;

export const playStory = (
  initial: Ticket,
  run: { created: Date; version: number },
  story: Story,
) => {
  const { offset, worker, request, take, result, decision, reason } = story;
  const team = accounts[worker].team;
  let ticket = initial;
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
  return { ticket, assigned, team };
};

export const examples = {
  november: {
    date: '2026-12-01T06:00:00Z',
    stories: [
      {
        offset: 8,
        doc: 'WB-081',
        worker: 'finance1',
        request: 'Сверьте выплату за парку. В реестре не хватает 5 500 ₽.',
        result:
          'В приложении к отчёту нашли ещё одну выплату за 30 ноября. Запросили полную выписку.',
        decision: 'close',
        reason: 'Доплата подтверждена. Проверим сумму повторно при импорте выписки.',
      },
    ],
  },
  revisedNovember: {
    date: '2026-12-02T07:15:00Z',
    stories: [
      {
        offset: 12,
        doc: 'WB-082',
        worker: 'finance2',
        request: 'Уточните причину переплаты 1 300 ₽ по операции N02.',
        result: 'В платёж включили компенсацию доставки. Нашли её в приложении к отчёту.',
        decision: 'close',
        reason: 'Компенсация согласована. Отражаем отдельно от стоимости заказа.',
      },
      {
        offset: 24,
        doc: 'WB-083',
        worker: 'operations1',
        request: 'Заказ отгружен, но в выписке нет платежа. Проверьте дату приёмки.',
        result: 'Отгрузка принята складом. Запросили у площадки дату расчёта.',
        decision: 'return',
        reason: 'Приложите номер реестра отгрузки и ответ площадки по сроку выплаты.',
      },
      {
        offset: 38,
        doc: 'WB-084',
        worker: 'finance1',
        request: 'Проверьте удержание 3 300 ₽ по операции N03.',
        result: 'Нашли удержание за обратную доставку. Сумма совпадает с детализацией отчёта.',
      },
      {
        offset: 51,
        doc: 'WB-085',
        worker: 'finance2',
        request: 'Сопоставьте выплату по жилету с отчётом по возвратам за ноябрь.',
      },
    ],
  },
  shop: {
    date: '2026-12-14T09:00:00Z',
    stories: [
      {
        offset: 9,
        doc: 'WB-103',
        worker: 'operations1',
        take: true,
        request: 'Проверьте статус выдачи пальто. В выписке за декабрь нет платежа по заказу.',
      },
      {
        offset: 17,
        doc: 'WB-104',
        worker: 'finance2',
        request: 'Найдите источник дополнительных 2 000 ₽ по операции P04.',
        result:
          'В расчёт попала компенсация за доставку. Сверили её с приложением к отчёту площадки.',
      },
    ],
  },
  studio: {
    date: '2026-12-14T08:30:00Z',
    stories: [
      {
        offset: 6,
        doc: 'INV-2',
        worker: 'finance1',
        request: 'Проверьте график оплаты исследования. По счёту поступило только 7 000 ₽.',
      },
    ],
  },
} as const;
