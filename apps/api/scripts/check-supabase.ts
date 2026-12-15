import { z } from 'zod';
import { db } from '../src/service/db';

const validConnection = (value: string | undefined) => {
  if (!value || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === 'postgresql:' &&
    url.hostname.endsWith('.pooler.supabase.com') &&
    url.port === '5432' &&
    url.password.length > 0 &&
    url.searchParams.get('sslmode') === 'require'
  );
};

const check = async () => {
  if (!validConnection(process.env.OPSDESK_DATABASE_URL)) {
    console.error('Проверьте адрес Session pooler, порт 5432, пароль и sslmode=require.');
    process.exitCode = 1;
    return;
  }
  const tables = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const rows = await tx.$queryRaw`
      SELECT count(*)::integer AS total
      FROM pg_catalog.pg_tables
      WHERE schemaname = 'public'
    `;
    return z.tuple([z.object({ total: z.number().int().nonnegative() })]).parse(rows)[0].total;
  });
  console.log('Подключение установлено. Число таблиц в public —', tables);
};

try {
  await check();
} catch {
  console.error(
    'Не удалось проверить подключение к PostgreSQL. Проверьте параметры и доступность базы.',
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
