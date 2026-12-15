import { getCard } from './snapshot-service';
import { accounts, ticketSchema, type Account, type Action, type Ticket } from '@opsdesk/shared';
import { forbidden, missing, stale, Problem } from '../errors/problem';
import { db, latest, lock } from './db';

export const applyAction = (
  ticket: Ticket,
  user: Account,
  command: Action,
  version: number,
  at = new Date(),
) => {
  const { action, note, revision } = command;
  const scope = accounts[user].team;
  if (scope && scope !== ticket.team) throw missing();
  if (revision !== ticket.revision) throw stale();
  if (!note && ['submit', 'return', 'close'].includes(action)) throw new Problem(400, 'NOTE');
  let { team, state, worker } = ticket;
  switch (action) {
    case 'assign':
      if (scope || state !== 'new' || !command.team || command.team === team) throw forbidden();
      team = command.team;
      break;
    case 'take':
      if (!scope || !team || state !== 'new' || worker) throw forbidden();
      worker = user;
      state = 'working';
      break;
    case 'submit':
      if (worker !== user || state !== 'working') throw forbidden();
      state = 'review';
      break;
    case 'return':
    case 'close':
      if (scope || state !== 'review') throw forbidden();
      state = action === 'close' ? 'closed' : 'working';
      break;
  }
  return {
    state,
    worker,
    team,
    revision: revision + 1,
    history: [...ticket.history, { user, action, note, team, at: at.toISOString(), version }],
  };
};

const accessibleTicket = (user: Account, id: string) => {
  const team = accounts[user].team;
  return team ? { id, team } : { id };
};

export const changeCase = async (user: Account, id: string, command: Action) =>
  db.$transaction(async (tx) => {
    const where = accessibleTicket(user, id);
    const record = await tx.ticket.findUnique({
      where,
      include: { snapshot: { select: { key: true, version: true } } },
    });
    if (!record) throw missing();
    const { key, version } = record.snapshot;
    await lock(tx, key);
    if ((await latest(tx, key))?.id !== record.runId) {
      if (accounts[user].team) throw missing();
      throw stale();
    }
    const data = applyAction(ticketSchema.parse(record), user, command, version);
    const updated = await tx.ticket.updateMany({
      where: { ...where, revision: record.revision },
      data,
    });
    if (!updated.count) {
      if (accounts[user].team && !(await tx.ticket.count({ where }))) throw missing();
      throw stale();
    }
    if (command.action === 'assign' && data.team) {
      await tx.notice.updateMany({
        where: { ticketId: id, state: { in: ['failed', 'queued'] } },
        data: { state: 'cancelled' },
      });
      await tx.notice.create({ data: { ticketId: id, team: data.team } });
    }
    return { ok: true };
  });

export const locate = async (user: Account, id: string) => {
  const ticket = await db.ticket.findUnique({
    where: accessibleTicket(user, id),
    select: { runId: true, doc: true },
  });
  if (!ticket) throw missing();
  await getCard(user, ticket.runId, ticket.doc);
  return { runId: ticket.runId, doc: ticket.doc };
};
