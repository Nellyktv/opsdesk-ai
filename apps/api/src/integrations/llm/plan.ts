import { z } from 'zod';
import { getModel, requestPlan } from './provider';

const schema = z
  .object({
    intent: z.enum(['summary', 'document', 'guide', 'draft', 'clarify']),
    doc: z.string().nullable(),
    step: z.int().min(1).max(3).nullable(),
  })
  .strict();
export type Plan = z.infer<typeof schema>;

export const classify = async (question: string, doc: string | null, local: Plan) => {
  const model = getModel();
  if (!model) return { plan: local, mode: 'local' as const };
  try {
    const content = await requestPlan(model, question, doc, schema);
    const plan = schema.parse(JSON.parse(content));
    if (
      (plan.intent === 'guide' || plan.intent === 'draft') !== (plan.step !== null) ||
      plan.doc !== doc ||
      (!doc && !['summary', 'clarify'].includes(plan.intent)) ||
      (doc && plan.intent === 'summary') ||
      (local.intent === 'clarify' && plan.intent !== 'clarify')
    )
      throw new Error('REFERENCE');
    return { plan, mode: 'model' as const };
  } catch {
    return { plan: local, mode: 'fallback' as const };
  }
};
