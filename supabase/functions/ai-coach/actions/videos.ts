import { EX, exName, isKnownExercise } from '../exercises.ts';
import { json } from '../http.ts';
import { type Lang, techniqueQueryFor, videoCacheKey } from '../logic.ts';
import type { Admin } from '../store.ts';
import { findVideos } from '../youtube.ts';

/**
 * Видео ищем только для упражнений из списка сервера (название — тоже из списка).
 * Лимит ИИ не тратится; поиски YouTube ограничены отдельно (внутри findVideos).
 */
// deno-lint-ignore no-explicit-any
export async function videos(admin: Admin, userId: string, body: Record<string, any>, lang: Lang, load: boolean): Promise<Response> {
  const id = String(body.exerciseId ?? '');
  const ex = isKnownExercise(id) ? EX[id] : null;
  if (!ex) return json({ videos: [] });
  return json({ videos: await findVideos(admin, userId, videoCacheKey(id, lang), techniqueQueryFor(exName(id, lang), lang), lang, load) });
}
