import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parse, CsvError } from 'csv-parse/sync';
import { z } from 'zod';
import {
  fieldMap as FIELDS,
  MAX_BYTES,
  MAX_ROWS,
  type Upload,
  type Profile,
  type DataSet,
  type Failure,
} from '@opsdesk/shared';
import { Problem } from '../errors/problem';
import { reconcile, toKopecks } from './reconciliation-service';

const EXAMPLES = {
  shop: ['orders.csv', 'payouts.csv'],
  corrected: ['orders.csv', 'payouts-v2.csv'],
  studio: ['invoices.csv', 'receipts.csv'],
  november: ['orders-nov.csv', 'payouts-nov.csv'],
  revisedNovember: ['orders-nov.csv', 'payouts-nov-v2.csv'],
} as const;

export const getExample = async (
  example: Profile | 'november' | 'revisedNovember',
): Promise<Upload> => {
  const profile = example === 'studio' ? 'studio' : 'shop';
  const november = example === 'november' || example === 'revisedNovember';
  const read = async (name: string) => ({
    name,
    text: await readFile(
      new URL('../../../../demo/' + profile + '/' + name, import.meta.url),
      'utf8',
    ),
  });
  const [first, second] = EXAMPLES[example];
  return {
    profile,
    start: november ? '2026-11-16' : '2026-12-01',
    end: november ? '2026-11-30' : '2026-12-14',
    documents: await read(first),
    payments: await read(second),
  };
};

type Source = DataSet['documents'][number];
type Issues = NonNullable<Failure['issues']>;
const readRows = (
  input: Upload,
  kind: 'documents' | 'payments',
  issues: Issues,
  documents: Set<string>,
) => {
  const { name, text } = input[kind];
  const error = (line: number, code: string, field = '') => {
    if (issues.length < 100) issues.push({ file: name, line, code, field });
  };
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Problem(413, 'FILE_SIZE');
  const f = FIELDS[input.profile];
  const doc = kind === 'documents';
  const dateKey = doc ? f.due : f.date;
  const moneyKey = doc ? f.expected : f.paid;
  const required = [f.id, doc ? f.sku : f.operation, dateKey, moneyKey];
  const rows: Source[] = [];
  const seen = new Set<string>();
  let records: { record: string[]; info: { lines: number } }[];
  try {
    records = z
      .array(z.object({ record: z.array(z.string()), info: z.object({ lines: z.number() }) }))
      .parse(
        parse(text, {
          info: true,
          bom: true,
          trim: true,
          skip_empty_lines: true,
          to: MAX_ROWS + 2,
        }),
      );
  } catch (err) {
    error(err instanceof CsvError ? Number(err.lines) || 1 : 1, 'CSV');
    return rows;
  }
  if (records.length > MAX_ROWS + 1) throw new Problem(413, 'ROW_LIMIT');
  const headers = records.shift()?.record ?? [];
  for (const key of required) if (!headers.includes(key)) error(1, 'COLUMN', key);
  if (new Set(headers).size !== headers.length) error(1, 'DUPLICATE_HEADER');
  if (!records.length && doc) error(1, 'EMPTY');
  if (required.some((key) => !headers.includes(key))) return rows;
  for (const { record, info } of records) {
    const line =
      info.lines - record.reduce((n, value) => n + (value.match(/\r\n|\n|\r/g)?.length ?? 0), 0);
    const value = (key: string) => record[headers.indexOf(key)]?.trim() ?? '';
    for (const key of required)
      if (!value(key) || value(key).length > 160 || value(key).includes('\0'))
        error(line, 'FIELD', key);
    const id = value(f.id),
      date = value(dateKey),
      amount = value(moneyKey);
    const key = doc ? f.id : f.operation;
    if (seen.has(value(key))) error(line, 'DUPLICATE', key);
    seen.add(value(key));
    if (!doc && !documents.has(id)) error(line, 'ORPHAN', f.id);
    if (!z.iso.date().safeParse(date).success || date < input.start || date > input.end)
      error(line, 'DATE', dateKey);
    try {
      toKopecks(amount);
    } catch {
      error(line, 'AMOUNT', moneyKey);
    }
    rows.push({
      id,
      date,
      amount,
      line,
      ...(doc ? { sku: value(f.sku) } : { operation: value(f.operation) }),
    });
  }
  return rows;
};

const normalize = (rows: Source[]) =>
  rows.map((r) => JSON.stringify([r.id, r.sku, r.operation, r.date, toKopecks(r.amount)])).sort();

export const parseImport = (input: Upload) => {
  if (input.start > input.end) throw new Problem(400, 'PERIOD');
  const issues: Issues = [];
  const documents = readRows(input, 'documents', issues, new Set());
  const payments = readRows(input, 'payments', issues, new Set(documents.map((r) => r.id)));
  if (issues.length) throw new Problem(400, 'IMPORT', issues);
  const { start, end, profile } = input;
  const key = ['demo', profile, start, end].join('/');
  const hash = createHash('sha256')
    .update(JSON.stringify([normalize(documents), normalize(payments)]))
    .digest('hex');
  try {
    const run = reconcile(
      documents,
      payments.map((p) => ({ ...p, operation: p.operation ?? '' })),
    );
    const data: DataSet = {
      start,
      end,
      profile,
      documents,
      payments,
      files: [input.documents.name, input.payments.name],
      run,
    };
    return { key, hash, data };
  } catch {
    throw new Problem(400, 'TOTAL_LIMIT');
  }
};
