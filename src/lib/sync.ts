import { parseCloudTemplates, resolveSync, SyncSnapshot } from '../domain/sync';
import { CustomTemplate, Profile, WorkoutLog } from '../domain/types';
import { useAppStore } from '../store/useAppStore';
import { ensureSession, supabase } from './supabase';

/**
 * Синхронизация с облаком. Ошибки сети глушатся: приложение работает и без сети.
 * Гость (анонимный вход) тоже сохраняет данные в облако; после входа по почте они доступны на любом устройстве.
 */

export async function pushProfile(profile: Profile, updatedAt = new Date().toISOString()): Promise<void> {
  try {
    const userId = await ensureSession();
    if (!supabase || !userId) return;
    await supabase.from('profiles').upsert({ user_id: userId, data: profile, updated_at: updatedAt });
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

/** Свои тренировки хранятся в строке профиля (только если профиль уже есть в облаке). */
export async function pushTemplates(items: CustomTemplate[], updatedAt: string): Promise<void> {
  try {
    const userId = await ensureSession();
    if (!supabase || !userId) return;
    await supabase.from('profiles').update({ templates: { updatedAt, items } }).eq('user_id', userId);
  } catch {
    /* офлайн */
  }
}

async function fetchRemote(userId: string): Promise<SyncSnapshot | null> {
  if (!supabase) return null;
  const [p, l] = await Promise.all([
    supabase.from('profiles').select('data, templates, updated_at').eq('user_id', userId).maybeSingle(),
    supabase.from('workout_logs').select('data').eq('user_id', userId).order('created_at', { ascending: true }),
  ]);
  if (p.error || l.error) return null;
  const tpl = parseCloudTemplates(p.data?.templates);
  return {
    profile: (p.data?.data as Profile) ?? null,
    profileUpdatedAt: (p.data?.updated_at as string) ?? null,
    logs: (l.data ?? []).map((r) => r.data as WorkoutLog),
    templates: tpl.items,
    templatesUpdatedAt: tpl.updatedAt,
  };
}

/**
 * Объединяет данные этого устройства и аккаунта: история — объединением, профиль и свои тренировки — новее побеждает.
 * Возвращает null без сети, иначе — пришёл ли профиль из облака (тогда план нужно перестроить).
 */
export async function syncNow(): Promise<{ profileFromCloud: boolean } | null> {
  try {
    const userId = await ensureSession();
    if (!supabase || !userId) return null;
    const remote = await fetchRemote(userId);
    if (!remote) return null;
    const s = useAppStore.getState();
    const local: SyncSnapshot = {
      profile: s.profile,
      profileUpdatedAt: s.profileUpdatedAt,
      logs: s.logs,
      templates: s.templates,
      templatesUpdatedAt: s.templatesUpdatedAt,
    };
    const { merged, push, profileFromCloud } = resolveSync(local, remote);
    syncing = true;
    s.applySync(merged);
    syncing = false;
    if (push.profile && merged.profile) await pushProfile(merged.profile, merged.profileUpdatedAt ?? new Date().toISOString());
    if (push.templates && merged.profile) {
      await pushTemplates(merged.templates, merged.templatesUpdatedAt ?? new Date().toISOString());
    }
    for (const log of push.logs) await pushLog(log);
    return { profileFromCloud };
  } catch {
    syncing = false;
    return null;
  }
}

/** Пользователь вошёл по почте (не гость). */
export async function signedInWithEmail(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  return u && !u.is_anonymous ? (u.email ?? null) : null;
}

let syncing = false;

/** Отправляет изменения профиля и своих тренировок в облако сразу после изменения (app/_layout.tsx). */
export function startAutoSync(): () => void {
  return useAppStore.subscribe((s, prev) => {
    // Загрузка с диска и данные, пришедшие из облака, обратно не отправляем
    if (!prev.hydrated || syncing) return;
    if (s.profile && s.profile !== prev.profile) void pushProfile(s.profile, s.profileUpdatedAt ?? undefined);
    if (s.templates !== prev.templates && s.templatesUpdatedAt) void pushTemplates(s.templates, s.templatesUpdatedAt);
  });
}
