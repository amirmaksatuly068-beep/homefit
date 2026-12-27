import { filterWorkout } from '../logic.ts';
import { ADAPT_SCHEMA, SYSTEM_ADAPT, withLang } from '../prompts.ts';
import type { ActionContext, ActionResult } from './context.ts';

/** Today's workout adapted to the check-in. */
export async function adapt(ctx: ActionContext): Promise<ActionResult> {
  const out = await ctx.ask(withLang(SYSTEM_ADAPT, ctx.lang), ctx.payload, ADAPT_SCHEMA);
  return { result: { workout: filterWorkout(out.workout, ctx.allowed) } };
}
