import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Account,
  dataSchema,
  ticketSchema,
  detailSchema,
  cardSchema,
  previewSchema,
  answerSchema,
} from '@opsdesk/shared';
import { createApp } from './app';
import { seedGuides } from './service/knowledge-service';
import { getExample, parseImport } from './service/import-service';
import { saveSnapshot } from './service/snapshot-service';
import { seedPortfolio } from './service/portfolio-service';
import { db } from './service/db';

describe.skipIf(process.env.OPSDESK_TEST !== '1')('PostgreSQL workflow', () => {
  const app = createApp();
  const client = async (user: Account) => {
    const session = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-opsdesk': '1' },
      payload: { user },
    });
    expect(session.statusCode).toBe(200);
    const cookie = session.cookies[0];
    return (path: string, body?: object) =>
      app.inject({
        method: body ? 'POST' : 'GET',
        url: '/api/' + path,
        headers: { cookie: cookie?.name + '=' + cookie?.value, 'x-opsdesk': '1' },
        payload: body,
      });
  };
  beforeAll(seedGuides);
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });
  it('loads the portfolio once, with historical receipts and no pending deliveries', async () => {
    const rollback = new Error('ISOLATED_DEMO');
    await expect(
      db.$transaction(async (tx) => {
        await seedPortfolio(tx, false);
        const snapshots = await tx.snapshot.findMany({ orderBy: { created: 'desc' } });
        expect(snapshots.map((s) => s.version)).toEqual([1, 1, 2, 1]);
        const [shop, , corrected, initial] = snapshots;
        expect(dataSchema.parse(shop?.content).run.difference).toBe(-1840000);
        expect(dataSchema.parse(initial?.content).run).toMatchObject({
          count: 5,
          difference: -4200000,
        });
        expect(dataSchema.parse(corrected?.content).run).toMatchObject({
          expected: 29546050,
          paid: 25896050,
          difference: -3650000,
          count: 4,
        });
        const tickets = await tx.ticket.findMany({ where: { runId: corrected?.id } });
        expect(tickets.map((t) => t.state).sort()).toEqual([
          'closed',
          'new',
          'resolved',
          'review',
          'working',
        ]);
        const resolved = ticketSchema.parse(tickets.find((t) => t.doc === 'WB-081'));
        expect(resolved.history.map((h) => h.action)).toEqual([
          'created',
          'assign',
          'take',
          'submit',
          'close',
          'resolved',
        ]);
        expect(resolved.history.at(-1)?.version).toBe(2);
        expect(await tx.notice.count({ where: { state: 'queued' } })).toBe(0);
        expect(await tx.receipt.count()).toBe(8);
        await seedPortfolio(tx, true);
        expect(await tx.snapshot.count()).toBe(4);
        expect(await tx.notice.count()).toBe(8);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
  it('upgrades only untouched local examples and preserves their IDs', async () => {
    const rollback = new Error('ISOLATED_UPGRADE');
    await expect(
      db.$transaction(async (tx) => {
        for (const profile of ['studio', 'shop'] as const) {
          const input = parseImport(await getExample(profile));
          await saveSnapshot(tx, input, null, 'accountant');
        }
        const original = await tx.snapshot.findMany();
        await seedPortfolio(tx, false);
        expect(await tx.snapshot.count()).toBe(2);
        const item = await tx.ticket.findFirstOrThrow({ where: { doc: 'WB-103' } });
        await tx.ticket.update({ where: { id: item.id }, data: { revision: 2, team: 'finance' } });
        await seedPortfolio(tx, true);
        expect(await tx.snapshot.count()).toBe(2);
        expect(await tx.notice.count()).toBe(0);
        await tx.ticket.update({ where: { id: item.id }, data: { revision: 1, team: null } });
        await seedPortfolio(tx, true);
        expect(await tx.snapshot.count()).toBe(4);
        expect(await tx.snapshot.findMany()).toEqual(expect.arrayContaining(original));
        expect(await tx.ticket.findUnique({ where: { id: item.id } })).toMatchObject({
          state: 'working',
          team: 'operations',
        });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
  it('requires authentication and denies direct service use', async () => {
    expect((await app.inject('/api/runs')).statusCode).toBe(401);
    expect((await app.inject('/api/service/queue')).statusCode).toBe(403);
  });
  it('isolates roles, serializes actions, preserves versions and acknowledges once', async () => {
    const finance = await client('accountant'),
      owner = await client('director'),
      first = await client('finance1'),
      second = await client('finance2'),
      other = await client('operations1');
    const preview = async (data: object) =>
      previewSchema.parse((await finance('imports/preview', data)).json());
    const commit = async (data: object) => {
      const p = await preview(data);
      const res = await finance('imports/' + p.id + '/confirm', {});
      expect(res.statusCode).toBe(200);
      return String(res.json().id);
    };
    const shop = await commit({ example: 'shop' });
    const path = 'runs/' + shop;
    const result = detailSchema.parse((await owner(path)).json());
    expect(result.totals).toMatchObject({ difference: -1840000, down: -2040000, up: 200000 });
    expect((await owner('imports/preview', { example: 'shop' })).statusCode).toBe(403);
    const cardUrl = path + '/card?doc=WB-102';
    const ticket = cardSchema.parse((await owner(cardUrl)).json()).ticket;
    const edit = 'cases/' + ticket?.id + '/actions';
    expect((await owner(edit, { action: 'assign', team: 'finance', revision: 1 })).statusCode).toBe(
      200,
    );
    expect((await other(cardUrl)).statusCode).toBe(404);
    expect((await other('cases/' + ticket?.id)).statusCode).toBe(404);
    expect((await other(path + '/ask', { question: 'WB-102', doc: 'WB-102' })).statusCode).toBe(
      404,
    );
    expect(detailSchema.parse((await first(path)).json()).totals).toBeNull();
    const answer = answerSchema.parse(
      (await first(path + '/ask', { question: 'Какая разница?' })).json(),
    );
    expect(answer.facts.map((f) => f.id)).toEqual(['WB-102']);
    expect(answer.total).toBeNull();
    expect(
      (await other('answers/' + answer.id + '/feedback', { category: 'unclear' })).statusCode,
    ).toBe(404);
    expect(
      (await first('answers/' + answer.id + '/feedback', { category: 'unclear' })).statusCode,
    ).toBe(200);
    const take = { action: 'take', revision: 2 };
    const race = await Promise.all([first(edit, take), second(edit, take)]);
    expect(race.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const worker = race[0].statusCode === 200 ? first : second;
    expect(
      (await worker(edit, { action: 'submit', revision: 3, note: 'Проверено' })).statusCode,
    ).toBe(200);
    for (const action of ['return', 'close'])
      expect((await owner(edit, { action, revision: 4 })).statusCode).toBe(400);
    expect(
      (await owner(edit, { action: 'return', revision: 4, note: 'Уточнить' })).statusCode,
    ).toBe(200);
    expect(
      (await worker(edit, { action: 'submit', revision: 5, note: 'Уточнено' })).statusCode,
    ).toBe(200);
    expect(
      (await owner(edit, { action: 'close', revision: 6, note: 'Утверждено' })).statusCode,
    ).toBe(200);
    const event = await db.notice.findFirstOrThrow();
    const send = (route: string) =>
      app.inject({
        method: 'POST',
        url: '/api/service/' + route + '/' + event.id,
        headers: { authorization: 'Bearer ' + process.env.OPSDESK_WORKFLOW_TOKEN },
      });
    process.env.OPSDESK_DELIVERY = 'offline';
    expect((await send('receive')).json().received).toBe(false);
    process.env.OPSDESK_DELIVERY = 'manual';
    await owner('notices/' + event.id + '/retry', {});
    await send('receive');
    await send('receive');
    await send('ack');
    expect(await db.receipt.count()).toBe(1);
    expect((await db.notice.findUniqueOrThrow({ where: { id: event.id } })).state).toBe('sent');
    const input = await getExample('shop');
    const [header, ...lines] = input.documents.text.trim().split('\n');
    input.documents.text = [header, ...lines.reverse()].join('\n');
    expect(await commit(input)).toBe(shop);
    expect(await db.notice.count()).toBe(1);
    const corrected = await commit({ example: 'corrected' });
    expect(corrected).not.toBe(shop);
    expect((await owner(edit, { action: 'assign', revision: 7, team: 'finance' })).statusCode).toBe(
      409,
    );
    const fixed = cardSchema.parse((await owner('runs/' + corrected + '/card?doc=WB-102')).json());
    expect(fixed.ticket?.state).toBe('resolved');
    expect(fixed.ticket?.history.at(-2)?.action).toBe('close');
    expect(cardSchema.parse((await owner(cardUrl)).json()).active).toBe(false);
    const studio = await commit({ example: 'studio' });
    expect(detailSchema.parse((await owner('runs/' + studio)).json()).totals?.difference).toBe(
      -300000,
    );
  }, 30000);
  it('requires explicit consent for empty payments', async () => {
    const finance = await client('accountant');
    const input = await getExample('shop');
    input.payments.text = input.payments.text.split('\n')[0] ?? '';
    const p = previewSchema.parse((await finance('imports/preview', input)).json());
    expect(p.empty).toBe(true);
    expect((await finance('imports/' + p.id + '/confirm', {})).statusCode).toBe(400);
  });
  const prepare = async (end: string) => {
    const finance = await client('accountant');
    const input = { ...(await getExample('shop')), end };
    const check = async (data: typeof input) => {
      const result = await finance('imports/preview', data);
      expect(result.statusCode).toBe(200);
      return previewSchema.parse(result.json());
    };
    const confirm = (id: string) => finance('imports/' + id + '/confirm', {});
    return { finance, input, check, confirm };
  };
  it('counts the entire register but only previews five documents', async () => {
    const { finance, input } = await prepare('2026-12-15');
    input.documents.text += '\nWB-106,TEST,2026-12-12,9.25\n';
    const result = await finance('imports/preview', input);
    expect(result.json().documents).toHaveLength(5);
    expect(result.json().documentCount).toBe(6);
    expect(result.json().totals.expected).toBe(12000925);
  });
  it('coalesces concurrent confirmations and rejects a different stale replacement', async () => {
    const { input, check, confirm } = await prepare('2026-12-16');
    const pending = await check(input);
    const stale = await check({
      ...input,
      payments: { ...input.payments, text: input.payments.text.replace('21600.00', '21000.00') },
    });
    const responses = await Promise.all([confirm(pending.id), confirm(pending.id)]);
    expect(responses.map((res) => res.statusCode)).toEqual([200, 200]);
    expect(responses[0].json().id).toBe(responses[1].json().id);
    expect((await confirm(stale.id)).statusCode).toBe(409);
    expect(await db.ticket.count({ where: { runId: responses[0].json().id } })).toBe(3);
  });
  it('rejects invalid previews without modifying the active snapshot', async () => {
    const { input, check, confirm, finance } = await prepare('2026-12-17');
    const id = (await confirm((await check(input)).id)).json().id;
    const original = await finance('runs/' + id);
    for (const [from, to, code, line] of [
      ['P02', 'P01', 'DUPLICATE', 3],
      ['WB-104', 'ABSENT', 'ORPHAN', 5],
      ['2026-12-09', '2026-11-31', 'DATE', 2],
    ] as const) {
      const res = await finance('imports/preview', {
        ...input,
        payments: { ...input.payments, text: input.payments.text.replace(from, to) },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().issues).toContainEqual(
        expect.objectContaining({ file: 'payouts.csv', line, code }),
      );
    }
    expect((await finance('runs/' + id)).json()).toEqual(original.json());
  });
  it('moves pending assignments to the latest version and cancels superseded notices', async () => {
    const { input, check, confirm, finance } = await prepare('2026-12-18');
    const initial = (await confirm((await check(input)).id)).json().id;
    const getTicket = async (id: string, doc: string) =>
      cardSchema.parse((await finance('runs/' + id + '/card?doc=' + doc)).json()).ticket;
    const first = await getTicket(initial, 'WB-103');
    const other = await getTicket(initial, 'WB-102');
    for (const t of [first, other]) {
      expect(
        (
          await finance('cases/' + t?.id + '/actions', {
            revision: 1,
            action: 'assign',
            team: 'finance',
          })
        ).statusCode,
      ).toBe(200);
    }
    const changed = {
      ...input,
      payments: { ...input.payments, text: input.payments.text.replace('21600.00', '19000.00') },
    };
    const next = (await confirm((await check(changed)).id)).json().id;
    const carried = await getTicket(next, 'WB-103');
    const reopened = await getTicket(next, 'WB-102');
    expect(carried).toMatchObject({ team: 'finance', state: 'new', revision: 3 });
    expect(reopened).toMatchObject({ team: null, state: 'new' });
    expect(reopened?.history.at(-1)?.action).toBe('changed');
    expect(await db.notice.count({ where: { ticketId: carried?.id, state: 'queued' } })).toBe(1);
    expect(await db.notice.count({ where: { ticketId: other?.id, state: 'cancelled' } })).toBe(1);
    const worker = await client('finance1');
    expect((await worker('runs/' + initial)).statusCode).toBe(404);
    expect((await worker('runs/' + next + '/card?doc=WB-102')).statusCode).toBe(404);
    expect(
      (await worker('runs/' + next + '/ask', { question: 'Сумма', doc: 'WB-102' })).statusCode,
    ).toBe(404);
    expect((await worker('notices')).statusCode).toBe(403);
  });
  it('rejects expired snapshots and confirmation by an unauthorized role', async () => {
    const { check, input, confirm } = await prepare('2026-12-19');
    const pending = await check(input);
    const director = await client('director');
    expect((await director('imports/' + pending.id + '/confirm', {})).statusCode).toBe(403);
    await db.preview.update({ where: { id: pending.id }, data: { created: new Date(0) } });
    expect((await confirm(pending.id)).statusCode).toBe(404);
  });
  it('hides inaccessible tasks consistently before and after a replacement import', async () => {
    const { input, check, confirm, finance } = await prepare('2026-12-20');
    const runId = (await confirm((await check(input)).id)).json().id;
    const worker = await client('finance1');
    const other = await client('operations1');
    const task = await db.ticket.findFirstOrThrow({ where: { runId, doc: 'WB-102' } });
    const path = 'cases/' + task.id;
    const edit = path + '/actions';
    const take = { action: 'take', revision: 2 };
    const hidden = (result: Awaited<ReturnType<typeof worker>>) => {
      expect(result.statusCode).toBe(404);
      expect(result.json()).toEqual({ code: 'NOT_FOUND' });
    };
    expect(
      (await finance(edit, { action: 'assign', team: 'finance', revision: 1 })).statusCode,
    ).toBe(200);
    hidden(await other('cases/nonexistent/actions', take));
    hidden(await other(path));
    hidden(await other(edit, take));
    expect((await worker(path)).statusCode).toBe(200);
    expect(
      (await finance(edit, { action: 'assign', team: 'operations', revision: 2 })).statusCode,
    ).toBe(200);
    hidden(await worker(path));
    hidden(await worker(edit, take));
    hidden(await worker('runs/' + runId + '/card?doc=WB-102'));
    hidden(await worker('runs/' + runId + '/ask', { question: 'Сумма', doc: 'WB-102' }));
    expect((await other(path)).statusCode).toBe(200);
    const previous = await db.ticket.findUniqueOrThrow({ where: { id: task.id } });
    expect(previous).toMatchObject({ team: 'operations', revision: 3, worker: null });
    const next = {
      ...input,
      payments: { ...input.payments, text: input.payments.text.replace('21600.00', '19000.00') },
    };
    expect((await confirm((await check(next)).id)).json().id).not.toBe(runId);
    hidden(await worker(path));
    hidden(await worker(edit, take));
    hidden(await other(edit, take));
    expect((await finance(edit, take)).statusCode).toBe(409);
    const director = await client('director');
    expect((await director(edit, take)).statusCode).toBe(409);
    expect(await db.ticket.findUnique({ where: { id: task.id } })).toEqual(previous);
  });
});
