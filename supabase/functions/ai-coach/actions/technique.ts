import { EX, exName, isKnownExercise } from '../exercises.ts';
import { json } from '../http.ts';
import { pickSwap, techniqueCacheMaterial, techniqueQueryFor, techniqueVideoQuery, videoCacheKey } from '../logic.ts';
import { SYSTEM_TECHNIQUE, TECHNIQUE_SCHEMA, withLang } from '../prompts.ts';
import { cacheKey, readCache, writeCache } from '../store.ts';
import { findVideos } from '../youtube.ts';
import type { ActionContext, ActionResult } from './context.ts';

const exerciseIdOf = (ctx: ActionContext) => String(ctx.body.exerciseId ?? '');

/** Cache key of this request, or null when it is personal (free-text note, health notes) and must not be cached. */
function keyFor(ctx: ActionContext, id: string): Promise<string | null> {
  const material = techniqueCacheMaterial(ctx.payload, id, ctx.allowed, ctx.lang);
  return material ? cacheKey(ctx.load ? 'load:tech:' : 'tech:', material) : Promise.resolve(null);
}

/** The model's answer → what the app gets: a checked swap and videos for the variant. */
// deno-lint-ignore no-explicit-any
async function finish(ctx: ActionContext, id: string, out: any) {
  const { admin, userId, lang } = ctx;
  const swap = pickSwap(out.swapExerciseId, id, ctx.allowed, isKnownExercise);
  // Видео по варианту. Ключ кэша — нормализованный запрос, его составил ИИ, а не пользователь.
  const query = techniqueVideoQuery(out, exName(id, lang));
  const videos = swap
    ? await findVideos(admin, userId, videoCacheKey(swap, lang), techniqueQueryFor(exName(swap, lang), lang), lang, ctx.load)
    : await findVideos(admin, userId, (lang === 'en' ? 'en:q:' : 'q:') + query.toLowerCase(), query, lang, ctx.load);
  return { technique: { ...out, swapExerciseId: swap }, videos };
}

/**
 * The same question was answered recently (same exercise, reasons, equipment, level, health areas, language):
 * reuse the answer. Costs no AI request and no daily limit. Null → ask the AI.
 */
export async function techniqueFromCache(ctx: ActionContext): Promise<ActionResult | null> {
  const id = exerciseIdOf(ctx);
  if (!isKnownExercise(id)) return { error: json({ error: 'unknown exercise' }, 400) };
  const key = await keyFor(ctx, id);
  const out = key ? await readCache(ctx.admin, key) : null;
  return out ? { result: await finish(ctx, id, out), cached: true } : null;
}

/** «Подстроить под меня»: a personal variant of one exercise. */
export async function technique(ctx: ActionContext): Promise<ActionResult> {
  const id = exerciseIdOf(ctx);
  if (!isKnownExercise(id)) return { error: json({ error: 'unknown exercise' }, 400) };
  const out = await ctx.ask(
    withLang(SYSTEM_TECHNIQUE, ctx.lang),
    { ...ctx.payload, exercise: { id, ...EX[id], name: exName(id, ctx.lang) } },
    TECHNIQUE_SCHEMA,
    0.5,
  );
  const key = await keyFor(ctx, id);
  if (key) await writeCache(ctx.admin, key, out);
  return { result: await finish(ctx, id, out) };
}
