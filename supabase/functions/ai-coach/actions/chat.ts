import { exName, isKnownExercise } from '../exercises.ts';
import { cleanChanges, pickVideoIds, techniqueQueryFor, videoCacheKey } from '../logic.ts';
import { CHAT_SCHEMA, SYSTEM_CHAT, withLang } from '../prompts.ts';
import { findVideos } from '../youtube.ts';
import type { ActionContext, ActionResult } from './context.ts';

/** Coach chat: an answer, technique videos and proposed plan changes (applied only after «Применить»). */
export async function chat(ctx: ActionContext): Promise<ActionResult> {
  const { admin, userId, lang } = ctx;
  const out = await ctx.ask(withLang(SYSTEM_CHAT, lang), ctx.payload, CHAT_SCHEMA, 0.6);
  const uniq = pickVideoIds(ctx.body.focusExerciseId, out.videoExerciseIds, isKnownExercise);
  const videos = await Promise.all(
    uniq.map(async (id) => {
      const name = exName(id, lang);
      return {
        exerciseId: id,
        name,
        items: await findVideos(admin, userId, videoCacheKey(id, lang), techniqueQueryFor(name, lang), lang, ctx.load),
      };
    }),
  );
  return {
    result: {
      reply: String(out.reply ?? '').slice(0, 4000),
      videos,
      changeSummary: out.changeSummary ?? null,
      changes: cleanChanges(out.changes, ctx.allowed),
    },
  };
}
