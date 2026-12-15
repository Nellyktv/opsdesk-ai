import { afterAll, expect, it } from 'vitest';
import { runSchema } from '@opsdesk/shared';
import { createApp } from './app';
import { reconcile } from './service/reconciliation-service';

const app = createApp();
afterAll(() => app.close());

it.each([
  ['shop', 12000000, 10160000, -1840000, 3],
  ['corrected', 12000000, 11000000, -1000000, 2],
  ['studio', 3000000, 2700000, -300000, 1],
] as const)('checks the %s fixture', async (profile, expected, paid, difference, count) => {
  const response = await app.inject({ url: '/api/demo/' + profile });
  expect(response.statusCode).toBe(200);
  const run = runSchema.parse(response.json());
  expect(run).toMatchObject({ expected, paid, difference, count });
  if (profile === 'shop') {
    expect(run.rows).toContainEqual(
      expect.objectContaining({ id: 'WB-101', paid: 4000000, status: 'matched' }),
    );
    expect(run.rows).toContainEqual(expect.objectContaining({ id: 'WB-103', status: 'missing' }));
    expect(run.rows).toContainEqual(expect.objectContaining({ id: 'WB-104', status: 'extra' }));
  }
});

it('rejects unknown profiles', async () => {
  expect((await app.inject({ url: '/api/demo/unknown' })).statusCode).toBe(400);
});

const invoice = { id: '001', amount: '0.30' };
const payment = { id: '001', operation: 'P1', amount: '0.29' };

it('preserves one kopeck and leading zeros', () => {
  expect(reconcile([invoice], [payment]).rows[0]).toMatchObject({
    id: '001',
    difference: -1,
    status: 'short',
  });
});

it('rejects duplicate documents', () => {
  expect(() => reconcile([invoice, invoice], [payment])).toThrow();
});
it('rejects duplicate payments', () => {
  expect(() => reconcile([invoice], [payment, payment])).toThrow();
});
it('rejects orphan payments', () => {
  expect(() => reconcile([invoice], [{ ...payment, id: '1' }])).toThrow();
});
it.each(['', '-1', '1.005', '0.00', '1e3', '999999999999999999'])(
  'rejects bad amount %s',
  (amount) => {
    expect(() => reconcile([{ ...invoice, amount }], [])).toThrow();
  },
);
