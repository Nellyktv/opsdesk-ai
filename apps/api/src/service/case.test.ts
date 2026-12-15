import { expect, it } from 'vitest';
import { actionSchema, type Ticket } from '@opsdesk/shared';
import { applyAction } from './case-service';

const ticket: Ticket = {
  id: 'a',
  doc: 'test',
  runId: 't',
  team: 'finance',
  worker: null,
  revision: 1,
  history: [],
  state: 'new',
};
it('requires assignment to the correct team and version', () => {
  const command = { action: 'take', revision: 1, note: '' } as const;
  expect(() => applyAction(ticket, 'operations1', command, 1)).toThrow('NOT_FOUND');
  expect(() => applyAction(ticket, 'finance1', { ...command, revision: 2 }, 1)).toThrow('STALE');
  const taken = applyAction(ticket, 'finance1', command, 1);
  expect(taken.worker).toBe('finance1');
  expect(() =>
    applyAction(
      { ...ticket, ...taken },
      'finance2',
      { action: 'submit', revision: 2, note: 'verified' },
      1,
    ),
  ).toThrow();
});
it.each(['return', 'close'] as const)('requires a reason to %s', (action) => {
  expect(() =>
    applyAction({ ...ticket, state: 'review' }, 'director', { action, revision: 1, note: '' }, 1),
  ).toThrow('NOTE');
});

it('records each reassignment with its version and preserves prior history', () => {
  const first = applyAction(
    { ...ticket, team: null },
    'director',
    { action: 'assign', team: 'finance', note: 'Проверить', revision: 1 },
    3,
  );
  const second = applyAction(
    { ...ticket, ...first },
    'accountant',
    { action: 'assign', team: 'operations', note: 'Уточнить', revision: 2 },
    3,
  );
  expect(second).toMatchObject({
    state: 'new',
    worker: null,
    team: 'operations',
    revision: 3,
    history: [
      { action: 'assign', user: 'director', team: 'finance', note: 'Проверить', version: 3 },
      { action: 'assign', user: 'accountant', team: 'operations', note: 'Уточнить', version: 3 },
    ],
  });
  expect(first.history).toHaveLength(1);
  expect(ticket.history).toHaveLength(0);
});

it.each([
  ['director', 'new', 'take'],
  ['director', 'new', 'close'],
  ['finance1', 'new', 'assign'],
  ['director', 'working', 'assign'],
  ['finance1', 'working', 'take'],
  ['finance1', 'review', 'submit'],
  ['finance1', 'review', 'return'],
  ['finance1', 'review', 'close'],
  ['accountant', 'closed', 'return'],
  ['director', 'resolved', 'assign'],
] as const)('forbids %s in %s from performing %s', (user, state, action) => {
  const worker = state === 'new' ? null : 'finance1';
  expect(() =>
    applyAction(
      { ...ticket, state, worker },
      user,
      { action, revision: 1, note: 'Проверено', team: 'operations' },
      1,
    ),
  ).toThrow('FORBIDDEN');
});

it('requires a non-blank explanation before review', () => {
  const command = actionSchema.parse({ action: 'submit', note: '  \n ', revision: 1 });
  expect(() =>
    applyAction({ ...ticket, state: 'working', worker: 'finance1' }, 'finance1', command, 1),
  ).toThrow('NOTE');
});
