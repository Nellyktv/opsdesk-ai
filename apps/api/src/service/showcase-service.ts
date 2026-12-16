import {
  answerSchema,
  cardSchema,
  detailSchema,
  ticketSchema,
  versionsSchema,
  type DataSet,
  type Ticket,
} from '@opsdesk/shared';
import { missing } from '../errors/problem';
import { getExample, parseImport } from './import-service';
import { readGuides } from './knowledge-service';
import { examples, playStory } from './portfolio-stories';
import { describeRun, describeCard, deriveTickets } from './snapshot-service';
import { explain } from './assistant-service';

const buildExample = async (
  id: keyof typeof examples,
  previous?: { data: DataSet; tickets: Map<string, Ticket> },
) => {
  const { date, stories } = examples[id];
  const created = new Date(date);
  const version = previous ? 2 : 1;
  const { data } = parseImport(await getExample(id));
  const prior = previous
    ? { content: previous.data, tickets: [...previous.tickets.values()] }
    : null;
  const { next } = deriveTickets(id, version, data, prior, 'accountant', created);
  const tickets = new Map<string, Ticket>();
  for (const item of next) {
    const ticket = ticketSchema.parse({ ...item, id: id + '-' + item.doc });
    const story = stories.find((s) => s.doc === item.doc);
    tickets.set(item.doc, story ? playStory(ticket, { created, version }, story).ticket : ticket);
  }
  return { id, data, version, tickets, active: id !== 'november', team: null };
};

// Только файлы из demo. Даже при наличии рабочей сессии здесь нет поиска по базе.
const buildShowcase = async () => {
  const november = await buildExample('november');
  const runs = [
    await buildExample('shop'),
    await buildExample('studio'),
    await buildExample('revisedNovember', november),
    november,
  ];
  const guides = await readGuides();
  const versions = versionsSchema.parse(
    runs.map(({ data, id, version, active }) => ({ ...data, id, version, active })),
  );
  return { runs, guides, versions };
};
let cache: ReturnType<typeof buildShowcase> | undefined;
const showcase = () =>
  (cache ??= buildShowcase().catch((error) => {
    cache = undefined;
    throw error;
  }));
const lookup = async (id: string) => {
  const snapshot = (await showcase()).runs.find((r) => r.id === id);
  if (!snapshot) throw missing();
  return snapshot;
};
export const demoVersions = async () => (await showcase()).versions;
export const demoGuides = async () => (await showcase()).guides;
export const demoDetail = async (id: string) =>
  detailSchema.parse(describeRun(id, await lookup(id)));
export const demoCard = async (id: string, doc: string) =>
  cardSchema.parse(describeCard(doc, await lookup(id)));
export const demoAnswer = async (id: string, question: string, doc?: string) => {
  const response = await explain(question, doc, await demoDetail(id), await demoGuides(), 'local');
  return answerSchema.parse({ ...response, id: 'demo' });
};
