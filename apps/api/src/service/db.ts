import { PrismaClient, type Prisma } from '@prisma/client';
export const db = new PrismaClient();
export type Tx = Prisma.TransactionClient;
export const latest = (tx: Tx, key: string) =>
  tx.snapshot.findFirst({ where: { key }, orderBy: { version: 'desc' } });
export const lock = async (tx: Tx, key: string) => {
  await tx.$queryRaw`SELECT 1::integer AS locked FROM pg_advisory_xact_lock(hashtext(${key}))`;
};
