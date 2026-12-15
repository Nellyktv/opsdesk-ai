import { accounts, type Account } from '@opsdesk/shared';
import { db } from '../../service/db';
import { forbidden, missing } from '../../errors/problem';

export const notices = async (user: Account) => {
  if (accounts[user].team) throw forbidden();
  return db.notice.findMany({ orderBy: { created: 'desc' }, take: 100 });
};
export const queue = async () => {
  const pending = await db.notice.findMany({
    where: { state: 'queued' },
    orderBy: { created: 'asc' },
    take: 50,
  });
  return pending.map((n) => ({ id: n.id, team: n.team, link: '/#/case/' + n.ticketId }));
};
export const receive = async (id: string) => {
  const notice = await db.notice.findUnique({ where: { id } });
  if (!notice || notice.state === 'cancelled') throw missing();
  if (process.env.OPSDESK_DELIVERY === 'offline') {
    await db.notice.updateMany({ where: { id, state: 'queued' }, data: { state: 'failed' } });
    return { id, received: false };
  }
  await db.receipt.upsert({ where: { id }, update: {}, create: { id } });
  return { id, received: true };
};
export const ack = async (id: string) => {
  const receipt = await db.receipt.findUnique({ where: { id } });
  await db.notice.updateMany({
    where: { id, state: 'queued' },
    data: { state: receipt ? 'sent' : 'failed' },
  });
  return { ok: true };
};
export const dispatch = async (id: string) => {
  await receive(id);
  await ack(id);
};
export const retry = async (user: Account, id: string) => {
  if (accounts[user].team) throw forbidden();
  await db.notice.updateMany({ where: { id, state: 'failed' }, data: { state: 'queued' } });
  if (process.env.OPSDESK_DELIVERY !== 'n8n') await dispatch(id);
  return { ok: true };
};
export const startOutbox = () => {
  if (['n8n', 'manual'].includes(process.env.OPSDESK_DELIVERY ?? '')) return;
  let busy = false;
  return setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const n of await queue()) await dispatch(n.id);
    } catch {
      console.warn('OUTBOX_RETRY');
    } finally {
      busy = false;
    }
  }, 2000).unref();
};
