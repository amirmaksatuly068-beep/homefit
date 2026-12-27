import { cleanChanges } from '../logic.ts';
import { REVIEW_SCHEMA, SYSTEM_REVIEW, withLang } from '../prompts.ts';
import type { ActionContext, ActionResult } from './context.ts';

/** After a workout: a short review and proposed changes to the next workouts. */
export async function review(ctx: ActionContext): Promise<ActionResult> {
  const out = await ctx.ask(withLang(SYSTEM_REVIEW, ctx.lang), ctx.payload, REVIEW_SCHEMA);
  return {
    result: {
      message: String(out.message ?? '').slice(0, 1000),
      changeSummary: out.changeSummary ?? null,
      changes: cleanChanges(out.changes, ctx.allowed),
    },
  };
}
