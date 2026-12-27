import { filterWorkout } from '../logic.ts';
import { PLAN_SCHEMA, SYSTEM_PLAN, withLang } from '../prompts.ts';
import type { ActionContext, ActionResult } from './context.ts';

/** Weekly plan: the AI improves the rule-based draft; only allowed exercises survive. */
export async function plan(ctx: ActionContext): Promise<ActionResult> {
  const out = await ctx.ask(withLang(SYSTEM_PLAN, ctx.lang), ctx.payload, PLAN_SCHEMA);
  return { result: { coachNote: out.coachNote, workouts: (out.workouts ?? []).map((w: unknown) => filterWorkout(w, ctx.allowed)) } };
}
