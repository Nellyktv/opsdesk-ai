import { expect, it } from 'vitest';
import { reconcile, toKopecks } from './reconciliation-service';

it.each([
  ['0.01', 1],
  ['0004.2', 420],
  ['15', 1500],
  ['90071992547409.91', Number.MAX_SAFE_INTEGER],
] as const)('converts %s to exact integer kopecks', (amount, expected) => {
  expect(toKopecks(amount)).toBe(expected);
});

it.each(['.5', '12.', '1,50', '+2', '90071992547409.92'])('rejects %s', (amount) => {
  expect(() => toKopecks(amount)).toThrow('INVALID_AMOUNT');
});

it('keeps offsetting discrepancies and adds split payments without decimal rounding', () => {
  const documents = [
    { id: '001', amount: '0.30' },
    { id: '002', amount: '0.30' },
    { id: '003', amount: '0.30' },
  ];
  const payments = [
    { id: '001', amount: '0.10', operation: '01' },
    { id: '002', amount: '0.29', operation: '02' },
    { id: '001', amount: '0.20', operation: '03' },
    { id: '003', amount: '0.31', operation: '04' },
  ];
  expect(reconcile(documents, payments)).toEqual({
    expected: 90,
    paid: 90,
    difference: 0,
    count: 2,
    rows: [
      { id: '002', expected: 30, paid: 29, difference: -1, status: 'short' },
      { id: '003', expected: 30, paid: 31, difference: 1, status: 'extra' },
      { id: '001', expected: 30, paid: 30, difference: 0, status: 'matched' },
    ],
  });
});

it('rejects reuse of an operation ID across documents', () => {
  const documents = [
    { id: '001', amount: '1' },
    { id: '002', amount: '1' },
  ];
  const payments = documents.map((doc) => ({ ...doc, operation: '01' }));
  expect(() => reconcile(documents, payments)).toThrow('INVALID_OPERATION');
});
