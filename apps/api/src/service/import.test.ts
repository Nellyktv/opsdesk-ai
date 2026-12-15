import { expect, it } from 'vitest';
import { parseImport, getExample } from './import-service';

it('hashes normalized data and preserves source locations', async () => {
  const input = await getExample('shop');
  const [header, ...lines] = input.payments.text.trim().split('\n');
  const modified = {
    ...input,
    payments: { ...input.payments, text: [header, ...lines.reverse()].join('\n') },
  };
  const first = parseImport(input);
  const second = parseImport(modified);
  expect(first.hash).toBe(second.hash);
  expect(first.data.payments[0]?.line).toBe(2);
  expect(first.data.payments[0]?.operation).not.toBe(second.data.payments[0]?.operation);
});
it.each([
  ['P02', 'P01'],
  ['WB-104', 'ABSENT'],
  ['2026-12-10', '2026-11-31'],
  ['2026-12-09', '2026-12-15'],
  ['amount_rub', 'unknown'],
  ['21600.00', '1.999'],
])('rejects invalid CSV %s', async (from, to) => {
  const input = await getExample('shop');
  input.payments.text = input.payments.text.replace(from, to);
  expect(() => parseImport(input)).toThrow();
});

it('rejects a snapshot above 10000 rows before reconciling', async () => {
  const input = await getExample('shop');
  input.documents.text =
    'order_id,sku,due_date,expected_rub\n' + 'A,X,2026-12-10,1.00\n'.repeat(10001);
  expect(() => parseImport(input)).toThrow('ROW_LIMIT');
});
it('keeps multiline CSV locations and validates the following line', async () => {
  const input = await getExample('shop');
  input.documents.text = input.documents.text.replace('JACKET-01', '"A,\nB"');
  expect(parseImport(input).data.documents[1]?.line).toBe(4);
});
it('enforces the byte limit on Unicode', async () => {
  const input = await getExample('studio');
  input.payments.text = 'я'.repeat(3 * 1024 * 1024);
  expect(() => parseImport(input)).toThrow('FILE_SIZE');
});

it('normalizes BOM, line endings, whitespace and monetary notation but retains ID case', async () => {
  const input = await getExample('shop');
  const first = parseImport(input);
  input.payments.text =
    '\uFEFF' +
    input.payments.text
      .replace('P01', ' P01 ')
      .replace('21600.00', '021600.0')
      .replaceAll('\n', '\r\n');
  expect(parseImport(input).hash).toBe(first.hash);
  input.payments.text = input.payments.text.replace('P01', 'p01');
  expect(parseImport(input).hash).not.toBe(first.hash);
});

it('preserves string IDs and accepts dates on both inclusive period boundaries', async () => {
  const input = await getExample('studio');
  input.documents.text = 'invoice,service,deadline,total\n 001 ,X,2026-12-01,1\n1,Y,2026-12-14,2';
  input.payments.text = 'receipt,invoice,date,received\n01,001,2026-12-14,1\n1,1,2026-12-01,2';
  expect(parseImport(input).data.run.rows).toMatchObject([
    { id: '001', paid: 100, status: 'matched' },
    { id: '1', paid: 200, status: 'matched' },
  ]);
});

it('reports precise errors across both files without a partial result', async () => {
  const input = await getExample('shop');
  input.documents.text = input.documents.text.replace('WB-102', 'WB-101');
  input.payments.text = input.payments.text.replace('21600.00', '-1');
  expect(() => parseImport(input)).toThrow(
    expect.objectContaining({
      code: 'IMPORT',
      issues: [
        { file: 'orders.csv', line: 3, field: 'order_id', code: 'DUPLICATE' },
        { file: 'payouts.csv', line: 4, field: 'order_id', code: 'ORPHAN' },
        { file: 'payouts.csv', line: 4, field: 'amount_rub', code: 'AMOUNT' },
      ],
    }),
  );
});

it.each([
  ['invoice,service,deadline,total', 'EMPTY'],
  ['invoice,service,deadline,total,total\nA,X,2026-12-10,1,2', 'DUPLICATE_HEADER'],
  ['invoice,service,deadline,total\nA,"broken,2026-12-10,1', 'CSV'],
  ['invoice,service,deadline,total\nA,,2026-12-10,1', 'FIELD'],
] as const)('rejects an invalid document source %s with %s', async (text, code) => {
  const input = await getExample('studio');
  input.documents.text = text;
  input.payments.text = 'receipt,invoice,date,received';
  expect(() => parseImport(input)).toThrow(
    expect.objectContaining({
      code: 'IMPORT',
      issues: [expect.objectContaining({ file: 'invoices.csv', code })],
    }),
  );
});

it('rejects a reversed period before reading files', async () => {
  const input = await getExample('studio');
  expect(() => parseImport({ ...input, start: input.end, end: input.start })).toThrow('PERIOD');
});

it.each(['documents', 'payments'] as const)('rejects unsafe totals in %s', async (source) => {
  const input = await getExample('studio');
  input[source].text = input[source].text.replace('15000.00', '90071992547409.91');
  expect(() => parseImport(input)).toThrow('TOTAL_LIMIT');
});
