// Database helpers of the AI server: daily limits (ai_usage) and the technique cache (ai_cache).
// Tables and the ai_take() function: supabase/migrations/20261227000000_scaling.sql.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL } from './env.ts';
import { TECHNIQUE_CACHE_DAYS, isCacheFresh } from './logic.ts';

export type Admin = SupabaseClient;

export const adminClient = (): Admin => createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

/**
 * Takes one request from today's allowance of the user and of the whole project (atomic, in Postgres).
 * Returns 'ok', 'user_limit' or 'project_limit'. If the database cannot be asked, the request is refused
 * ('project_limit' → "coach is busy"): an unlimited AI would be the more expensive failure.
 */
export async function takeQuota(admin: Admin, userId: string, bucket: string, userLimit: number, projectLimit: number): Promise<string> {
  const { data, error } = await admin.rpc('ai_take', {
    p_user: userId,
    p_bucket: bucket,
    p_user_limit: userLimit,
    p_project_limit: projectLimit,
  });
  if (error) {
    console.warn('ai_take failed', error.message);
    return 'project_limit';
  }
  return String(data);
}

/** sha-256 hex of the cache material (see techniqueCacheMaterial in logic.ts). */
export async function cacheKey(prefix: string, material: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return prefix + [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// deno-lint-ignore no-explicit-any
export async function readCache(admin: Admin, key: string): Promise<any | null> {
  const { data } = await admin.from('ai_cache').select('answer, created_at').eq('key', key).maybeSingle();
  return data && isCacheFresh(data.created_at, Date.now(), TECHNIQUE_CACHE_DAYS) ? data.answer : null;
}

export async function writeCache(admin: Admin, key: string, answer: unknown): Promise<void> {
  const { error } = await admin.from('ai_cache').upsert({ key, answer, created_at: new Date().toISOString() });
  if (error) console.warn('ai_cache write failed', error.message);
}
