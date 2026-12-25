import { Profile, WorkoutLog } from '../domain/types';
import { ensureSession, supabase } from './supabase';

/** Синхронизация с облаком. Все ошибки глушатся: приложение работает и без сети. */

export async function pushProfile(profile: Profile): Promise<void> {
  try {
    const userId = await ensureSession();
    if (!supabase || !userId) return;
    await supabase.from('profiles').upsert({ user_id: userId, data: profile, updated_at: new Date().toISOString() });
  } catch {
    /* офлайн */
  }
}

export async function pushLog(log: WorkoutLog): Promise<void> {
  try {
    const userId = await ensureSession();
    if (!supabase || !userId) return;
    await supabase.from('workout_logs').upsert({ id: log.id, user_id: userId, data: log, created_at: log.finishedAt });
  } catch {
    /* офлайн */
  }
}

/** Загружает данные аккаунта (после входа на новом телефоне). */
export async function pullAll(): Promise<{ profile: Profile | null; logs: WorkoutLog[] } | null> {
  try {
    const userId = await ensureSession();
    if (!supabase || !userId) return null;
    const [{ data: p }, { data: l }] = await Promise.all([
      supabase.from('profiles').select('data').eq('user_id', userId).maybeSingle(),
      supabase.from('workout_logs').select('data').eq('user_id', userId).order('created_at', { ascending: true }),
    ]);
    return {
      profile: (p?.data as Profile) ?? null,
      logs: (l ?? []).map((r) => r.data as WorkoutLog),
    };
  } catch {
    return null;
  }
}
