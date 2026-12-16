import { readFile } from 'node:fs/promises';
import { guideSchema, guidesSchema } from '@opsdesk/shared';
import { db } from './db';

const FILES = { short: 'shortfall', missing: 'missing', extra: 'excess' };
export const readGuides = async () => {
  const guides = [];
  for (const [id, file] of Object.entries(FILES)) {
    const raw = await readFile(
      new URL('../../../../demo/knowledge/' + file + '.md', import.meta.url),
      'utf8',
    );
    const lines = raw.trim().split('\n');
    const [, version, title] = lines[0]?.split(' • ') ?? [];
    const content = guideSchema.parse({
      id,
      version,
      title,
      team: id === 'missing' ? 'operations' : 'finance',
      steps: lines
        .filter((line) => /^\d+\. /.test(line))
        .map((line) => line.replace(/^\d+\. /, '')),
      warning: lines.at(-1),
    });
    guides.push(content);
  }
  return guides;
};
export const seedGuides = async () => {
  for (const content of await readGuides()) {
    const { id } = content;
    await db.guide.upsert({ where: { id }, update: { content }, create: { id, content } });
  }
};
export const getGuides = async () =>
  guidesSchema.parse(
    (await db.guide.findMany({ orderBy: { id: 'asc' } })).map((record) => record.content),
  );
