import { z } from 'zod';
export const cardQuery = z.object({ doc: z.string().min(1) });
export const questionSchema = z.object({
  question: z.string().trim().min(1).max(600),
  doc: z.string().max(160).optional(),
});
