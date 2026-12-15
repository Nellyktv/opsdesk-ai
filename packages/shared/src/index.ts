import { z } from 'zod';

export const profileSchema = z.enum(['shop', 'corrected', 'studio']);
export type Profile = z.infer<typeof profileSchema>;

export const KOPECKS_PER_RUBLE = 100;
export const discrepancySchema = z.enum(['missing', 'short', 'extra']);
const rowSchema = z.object({
  id: z.string().min(1),
  expected: z.int().positive(),
  paid: z.int().nonnegative(),
  difference: z.int(),
  status: z.enum([...discrepancySchema.options, 'matched']),
});
export const runSchema = rowSchema.pick({ expected: true, paid: true, difference: true }).extend({
  count: z.int().nonnegative(),
  rows: z.array(rowSchema).min(1),
});
export type Run = z.infer<typeof runSchema>;

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 10000;
export const teamSchema = z.enum(['finance', 'operations']);
export const accountSchema = z.enum([
  'director',
  'accountant',
  'finance1',
  'finance2',
  'operations1',
]);
export const accounts = {
  director: { role: 'director', team: null },
  accountant: { role: 'accountant', team: null },
  finance1: { role: 'worker', team: 'finance' },
  finance2: { role: 'worker', team: 'finance' },
  operations1: { role: 'worker', team: 'operations' },
} as const;
export type Account = z.infer<typeof accountSchema>;
export const sessionSchema = z.object({ user: accountSchema, demo: z.boolean() });
export const periodSchema = z.object({
  profile: z.enum(['shop', 'studio']),
  start: z.iso.date(),
  end: z.iso.date(),
});
const fileSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(180)
    .regex(/^[^/\\\p{Cc}]+$/u),
  text: z.string().max(MAX_BYTES),
});
export const uploadSchema = periodSchema.extend({ documents: fileSchema, payments: fileSchema });
export type Upload = z.infer<typeof uploadSchema>;
export const sourceSchema = z.object({
  id: z.string(),
  amount: z.string(),
  date: z.string(),
  line: z.int(),
  sku: z.string().optional(),
  operation: z.string().optional(),
});
export const dataSchema = periodSchema.extend({
  documents: z.array(sourceSchema),
  payments: z.array(sourceSchema),
  files: z.tuple([z.string(), z.string()]),
  run: runSchema,
});
export type DataSet = z.infer<typeof dataSchema>;
export const previewSchema = dataSchema.omit({ run: true }).extend({
  id: z.string(),
  documentCount: z.int().positive(),
  totals: runSchema.omit({ rows: true }),
  empty: z.boolean(),
  same: z.boolean(),
  base: z.int(),
  changes: z.array(
    z.object({ id: z.string(), before: z.int().nullable(), after: z.int().nullable() }),
  ),
});
export const issueSchema = z.object({
  file: z.string(),
  line: z.int(),
  code: z.string(),
  field: z.string(),
});
export const failureSchema = z.object({
  code: z.string(),
  issues: z.array(issueSchema).optional(),
});
export type Failure = z.infer<typeof failureSchema>;
export const stateSchema = z.enum(['new', 'working', 'review', 'closed', 'resolved']);
export const actionSchema = z.object({
  action: z.enum(['assign', 'take', 'submit', 'return', 'close']),
  revision: z.int().positive(),
  team: teamSchema.optional(),
  note: z.string().trim().max(1200).default(''),
});
export type Action = z.infer<typeof actionSchema>;
export const historySchema = z.array(
  z.object({
    at: z.string(),
    user: accountSchema,
    action: z.enum([...actionSchema.shape.action.options, 'created', 'changed', 'resolved']),
    version: z.int(),
    note: z.string(),
    team: teamSchema.nullable(),
  }),
);
export const ticketSchema = z.object({
  id: z.string(),
  doc: z.string(),
  runId: z.string(),
  revision: z.int(),
  team: teamSchema.nullable(),
  state: stateSchema,
  worker: accountSchema.nullable(),
  history: historySchema,
});
export type Ticket = z.infer<typeof ticketSchema>;
export const versionSchema = periodSchema.extend({
  id: z.string(),
  version: z.int(),
  active: z.boolean(),
});
export type Version = z.infer<typeof versionSchema>;
export const versionsSchema = z.array(versionSchema);
export const detailSchema = versionSchema.extend({
  rows: z.array(rowSchema.extend({ ticket: ticketSchema.omit({ history: true }).nullable() })),
  totals: runSchema.omit({ rows: true }).extend({ down: z.int(), up: z.int() }).nullable(),
  removed: z.array(z.string()),
});
export type Detail = z.infer<typeof detailSchema>;
export const cardSchema = z.object({
  row: rowSchema.nullable(),
  ticket: ticketSchema.nullable(),
  sources: z.array(sourceSchema),
  files: dataSchema.shape.files,
  active: z.boolean(),
  version: z.int(),
});
export type Card = z.infer<typeof cardSchema>;
export const guideSchema = z.object({
  id: discrepancySchema,
  team: teamSchema,
  version: z.string(),
  title: z.string(),
  steps: z.array(z.string()),
  warning: z.string(),
});
export type Guide = z.infer<typeof guideSchema>;
export const guidesSchema = z.array(guideSchema);
export const noticeSchema = z.object({
  id: z.string(),
  team: teamSchema,
  state: z.enum(['queued', 'failed', 'sent', 'cancelled']),
  ticketId: z.string(),
});
export const noticesSchema = z.array(noticeSchema);
export const answerSchema = z.object({
  id: z.string(),
  mode: z.enum(['local', 'model', 'fallback']),
  provider: z.enum(['deepseek', 'ollama']).optional(),
  intent: z.enum(['summary', 'document', 'guide', 'draft', 'clarify']),
  facts: z.array(rowSchema),
  guide: guideSchema.nullable(),
  step: z.int().nullable(),
  draft: z.string().nullable(),
  total: z.int().nullable(),
});
export type Answer = z.infer<typeof answerSchema>;
export const feedbackSchema = z.enum(['wrongDoc', 'wrongGuide', 'unclear']);
export const idSchema = z.object({ id: z.string() });
export const okSchema = z.object({ ok: z.literal(true) });
export const fieldMap = {
  shop: {
    id: 'order_id',
    sku: 'sku',
    due: 'due_date',
    expected: 'expected_rub',
    operation: 'operation_id',
    date: 'paid_on',
    paid: 'amount_rub',
  },
  studio: {
    id: 'invoice',
    sku: 'service',
    due: 'deadline',
    expected: 'total',
    operation: 'receipt',
    date: 'date',
    paid: 'received',
  },
};
