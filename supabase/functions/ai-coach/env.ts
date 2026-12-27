// Settings of the ai-coach function, all from Supabase secrets / platform variables.
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are set by the platform.
import { DEFAULT_LIMITS, envLimit } from './logic.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

export const SUPABASE_URL = env('SUPABASE_URL');
export const SUPABASE_ANON_KEY = env('SUPABASE_ANON_KEY');
export const SUPABASE_SERVICE_ROLE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');

export const GEMINI_API_KEY = env('GEMINI_API_KEY');
// gemini-2.5-flash закрыт для новых ключей (декабрь 2026), Google рекомендует gemini-3.5-flash-lite
export const GEMINI_MODEL = env('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
export const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest'];

export const YOUTUBE_API_KEY = env('YOUTUBE_API_KEY');
export const SENTRY_DSN = env('SENTRY_DSN');

// Research mode (research/run-eval.ts) and load-test mode (load/k6-ai.js): off unless the owner sets EVAL_SECRET.
export const EVAL_SECRET = env('EVAL_SECRET');

/** Daily limits (per UTC day, counted in the ai_usage table). */
export const LIMITS = {
  // AI requests per user (videos are not counted here)
  userAi: envLimit(Deno.env.get('AI_DAILY_LIMIT'), DEFAULT_LIMITS.userAi),
  // AI requests for the whole project: keeps the free Gemini quota from being used up by a few people
  projectAi: envLimit(Deno.env.get('AI_PROJECT_DAILY_LIMIT'), DEFAULT_LIMITS.projectAi),
  // YouTube searches for the whole project (free quota ≈100 a day) and per user
  projectYoutube: envLimit(Deno.env.get('YOUTUBE_DAILY_LIMIT'), DEFAULT_LIMITS.projectYoutube),
  userYoutube: envLimit(Deno.env.get('YOUTUBE_USER_DAILY_LIMIT'), DEFAULT_LIMITS.userYoutube),
};
