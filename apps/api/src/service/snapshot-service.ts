import {
  accounts,
  dataSchema,
  historySchema,
  ticketSchema,
  type Account,
  type Upload,
  type DataSet,
  type Ticket,
} from '@opsdesk/shared';
import { Problem, forbidden, missing, stale } from '../errors/problem';
import { db, latest, lock, type Tx } from './db';
import { parseImport } from './import-service';

const PREVIEW_TTL = 30 * 60 * 1000;
const checkImporter = (user: Account) => {
  if (user !== 'accountant') throw forbidden();
};
const diff = (before: DataSet, after: DataSet) => {
  const old = new Map(before.run.rows.map((r) => [r.id, r]));
  const updates = [];
  for (const row of after.run.rows) {
    const prior = old.get(row.id);
    old.delete(row.id);
    if (row.paid !== prior?.paid || row.expected !== prior?.expected)
      updates.push({ id: row.id, before: prior?.difference ?? null, after: row.difference });
  }
  for (const r of old.values()) updates.push({ id: r.id, before: r.difference, after: null });
  return updates;
};
export const preview = async (user: Account, input: Upload) => {
  checkImporter(user);
  const { data, key, hash } = parseImport(input);
  const previous = await latest(db, key);
  await db.preview.deleteMany({ where: { created: { lt: new Date(Date.now() - PREVIEW_TTL) } } });
  const record = await db.preview.create({
    data: { owner: user, key, hash, base: previous?.id, content: data },
  });
  const { documents, payments, run, ...meta } = data;
  return {
    ...meta,
    id: record.id,
    documentCount: documents.length,
    documents: documents.slice(0, 5),
    payments: payments.slice(0, 5),
    totals: { ...run, rows: undefined },
    empty: !payments.length,
    same: hash === previous?.hash,
    base: previous?.version ?? 0,
    changes: previous ? diff(dataSchema.parse(previous.content), data) : [],
  };
};

export const deriveTickets = (
  runId: string,
  version: number,
  data: DataSet,
  prior: { content: unknown; tickets: { doc: string }[] } | null,
  user: Account,
  created: Date,
) => {
  const oldRows = new Map(
    prior ? dataSchema.parse(prior.content).run.rows.map((row) => [row.id, row]) : [],
  );
  const old = new Map(prior?.tickets.map((t) => [t.doc, ticketSchema.parse(t)]));
  const rows = new Map(data.run.rows.map((row) => [row.id, row]));
  const next = [];
  const cancelled: string[] = [];
  for (const doc of new Set([...old.keys(), ...rows.keys()])) {
    const row = rows.get(doc),
      before = oldRows.get(doc),
      ticket = old.get(doc);
    if (!row?.difference && !ticket) continue;
    const changed =
      row?.expected !== before?.expected ||
      row?.paid !== before?.paid ||
      row?.status !== before?.status;
    const action = !row?.difference ? 'resolved' : ticket ? 'changed' : 'created';
    const preserve = ticket && (!changed || (ticket.state === 'resolved' && action === 'resolved'));
    const history = historySchema.parse(ticket?.history ?? []);
    if (!preserve) {
      history.push({
        at: created.toISOString(),
        user,
        action,
        version,
        note: '',
        team: ticket?.team ?? null,
      });
      if (ticket) cancelled.push(ticket.id);
    }
    next.push({
      runId,
      doc,
      history,
      state: preserve ? ticket.state : action === 'resolved' ? 'resolved' : 'new',
      team: preserve ? ticket.team : null,
      worker: preserve ? ticket.worker : null,
      revision: (ticket?.revision ?? 0) + 1,
    });
  }
  return { old, next, cancelled };
};
const copyTickets = async (
  tx: Tx,
  runId: string,
  version: number,
  data: DataSet,
  base: string | null,
  user: Account,
  created: Date,
) => {
  const prior = base
    ? await tx.snapshot.findUnique({ where: { id: base }, include: { tickets: true } })
    : null;
  const { old, next, cancelled } = deriveTickets(runId, version, data, prior, user, created);
  if (next.length) await tx.ticket.createMany({ data: next });
  if (cancelled.length)
    await tx.notice.updateMany({
      where: { ticketId: { in: cancelled }, state: { in: ['failed', 'queued'] } },
      data: { state: 'cancelled' },
    });
  if (prior && (await tx.notice.count({ where: { state: { in: ['failed', 'queued'] } } }))) {
    const pending = new Set(
      (
        await tx.notice.findMany({
          where: { state: { in: ['failed', 'queued'] } },
          select: { ticketId: true },
        })
      ).map((n) => n.ticketId),
    );
    const current = await tx.ticket.findMany({
      where: { runId, team: { not: null } },
      select: { doc: true, id: true },
    });
    for (const item of current) {
      const previousId = old.get(item.doc)?.id;
      if (previousId && pending.has(previousId))
        await tx.notice.updateMany({
          where: { ticketId: previousId, state: { in: ['failed', 'queued'] } },
          data: { ticketId: item.id },
        });
    }
  }
};

export const saveSnapshot = async (
  tx: Tx,
  { key, hash, data }: ReturnType<typeof parseImport>,
  previous: { id: string; version: number } | null,
  user: Account,
  created = new Date(),
) => {
  const version = (previous?.version ?? 0) + 1;
  const run = await tx.snapshot.create({
    data: { key, hash, version, content: data, created },
    select: { id: true, version: true, created: true },
  });
  await copyTickets(tx, run.id, version, data, previous?.id ?? null, user, created);
  return run;
};

export const confirm = async (user: Account, id: string, allowEmpty: boolean) => {
  checkImporter(user);
  return db.$transaction(
    async (tx) => {
      const p = await tx.preview.findFirst({ where: { id, owner: user } });
      if (!p || Date.now() - p.created.getTime() > PREVIEW_TTL) throw missing();
      await lock(tx, p.key);
      const previous = await latest(tx, p.key);
      const data = dataSchema.parse(p.content);
      if (!data.payments.length && !allowEmpty) throw new Problem(400, 'CONFIRM_EMPTY');
      if (previous?.hash === p.hash) return { id: previous.id };
      if ((previous?.id ?? null) !== p.base) throw stale();
      const run = await saveSnapshot(tx, { key: p.key, hash: p.hash, data }, previous, user);
      return { id: run.id };
    },
    { timeout: 30000 },
  );
};

export const listRuns = async (user: Account) => {
  const team = accounts[user].team;
  const runs = await db.snapshot.findMany({
    select: { id: true, version: true, key: true },
    orderBy: [{ created: 'desc' }, { version: 'desc' }],
  });
  const visible = team
    ? new Set(
        (
          await db.ticket.findMany({
            where: { team },
            select: { runId: true },
            distinct: ['runId'],
          })
        ).map((r) => r.runId),
      )
    : null;
  const seen = new Set<string>();
  return runs.flatMap(({ key, id, version }) => {
    const active = !seen.has(key);
    seen.add(key);
    if (visible && (!active || !visible.has(id))) return [];
    const [, profile, start, end] = key.split('/');
    return [{ id, profile, start, end, version, active }];
  });
};

const load = async (user: Account, id: string) => {
  const snapshot = await db.snapshot.findUnique({ where: { id }, include: { tickets: true } });
  if (!snapshot) throw missing();
  const active = (await latest(db, snapshot.key))?.id === id;
  const team = accounts[user].team;
  const tickets = new Map<string, Ticket>();
  for (const t of snapshot.tickets)
    if (!team || team === t.team) tickets.set(t.doc, ticketSchema.parse(t));
  if (team && (!active || !tickets.size)) throw missing();
  return {
    data: dataSchema.parse(snapshot.content),
    active,
    tickets,
    team,
    version: snapshot.version,
  };
};

export const getRun = async (user: Account, id: string) => {
  return describeRun(id, await load(user, id));
};

export const describeRun = (id: string, snapshot: Awaited<ReturnType<typeof load>>) => {
  const { data, active, tickets, team, version } = snapshot;
  const { profile, start, end, run } = data;
  const rows = run.rows
    .filter((r) => !team || tickets.has(r.id))
    .map((row) => {
      const ticket = tickets.get(row.id);
      return { ...row, ticket: ticket ? { ...ticket, history: undefined } : null };
    });
  const ids = new Set(rows.map((r) => r.id));
  return {
    id,
    profile,
    start,
    end,
    active,
    version,
    rows,
    removed: team ? [] : [...tickets.keys()].filter((doc) => !ids.has(doc)),
    totals: team
      ? null
      : {
          ...run,
          rows: undefined,
          down: rows.reduce((n, r) => n + Math.min(0, r.difference), 0),
          up: rows.reduce((n, r) => n + Math.max(0, r.difference), 0),
        },
  };
};

export const getCard = async (user: Account, id: string, doc: string) => {
  return describeCard(doc, await load(user, id));
};

export const describeCard = (doc: string, snapshot: Awaited<ReturnType<typeof load>>) => {
  const { data, active, tickets, team, version } = snapshot;
  const ticket = tickets.get(doc) ?? null;
  const row = data.run.rows.find((r) => r.id === doc) ?? null;
  if (!ticket && (team || !row)) throw missing();
  return {
    ticket,
    row,
    files: data.files,
    sources: [...data.documents, ...data.payments].filter((r) => r.id === doc),
    active,
    version,
  };
};
