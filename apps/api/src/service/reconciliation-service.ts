import { KOPECKS_PER_RUBLE, runSchema, type Run } from '@opsdesk/shared';

interface DocumentAmount {
  id: string;
  amount: string;
}
type Payment = DocumentAmount & { operation: string };

export const toKopecks = (amount: string) => {
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) throw new Error('INVALID_AMOUNT');
  const [whole, fraction = ''] = amount.split('.');
  const result = Number(whole) * KOPECKS_PER_RUBLE + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(result) || result <= 0) throw new Error('INVALID_AMOUNT');
  return result;
};

const getStatus = (difference: number, paid: number) => {
  if (!paid) return 'missing';
  if (difference < 0) return 'short';
  if (difference > 0) return 'extra';
  return 'matched';
};

export const reconcile = (documents: DocumentAmount[], payments: Payment[]): Run => {
  const ids = new Set(documents.map(({ id }) => id));
  if (ids.size !== documents.length) throw new Error('DUPLICATE_DOCUMENT');
  const operations = new Set<string>();
  const totals = new Map<string, number>();
  for (const { id, operation, amount } of payments) {
    if (!ids.has(id)) throw new Error('UNKNOWN_DOCUMENT');
    if (!operation || operations.has(operation)) throw new Error('INVALID_OPERATION');
    operations.add(operation);
    totals.set(id, (totals.get(id) ?? 0) + toKopecks(amount));
  }

  const rows = documents
    .map(({ id, amount }) => {
      const expected = toKopecks(amount);
      const paid = totals.get(id) ?? 0;
      const difference = paid - expected;
      return { id, expected, paid, difference, status: getStatus(difference, paid) };
    })
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));

  const expected = rows.reduce((sum, row) => sum + row.expected, 0);
  const paid = rows.reduce((sum, row) => sum + row.paid, 0);
  const count = rows.filter((row) => row.difference !== 0).length;
  return runSchema.parse({ rows, expected, paid, difference: paid - expected, count });
};
