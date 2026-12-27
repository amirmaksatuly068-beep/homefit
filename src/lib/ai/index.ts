/**
 * ИИ-тренер. Запросы идут в Supabase Edge Function `ai-coach`, которая вызывает Gemini.
 * Ключ Gemini хранится только на сервере. Любой ответ ИИ проходит проверку безопасности
 * (sanitizeWorkout). Если ИИ недоступен — используется планировщик на правилах.
 *
 * One file per action: plan.ts (plan + adapt), chat.ts, review.ts, technique.ts, videos.ts; client.ts is the transport.
 */
import { getExercise } from '../../domain/exercises';

export { historySummary } from '../../domain/aiPayload';
export { generatePlan, adaptWorkout, type PlanResult } from './plan';
export { sendChat, type ChatResult } from './chat';
export { reviewWorkout } from './review';
export { findVideos } from './videos';
export { adaptTechnique } from './technique';

export function exerciseName(id: string): string {
  return getExercise(id)?.name ?? id;
}
