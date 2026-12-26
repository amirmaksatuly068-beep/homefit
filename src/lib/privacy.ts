/**
 * Privacy tools: download all my data as JSON, and delete my account with all data.
 * Export: everything stored on this device + everything stored in the cloud for this user.
 * Delete: the server removes the user; profile, workouts and AI journal go with it (on delete cascade).
 */
import { Platform, Share } from 'react-native';
import { ensureSession, supabase } from './supabase';

export const EXPORT_FORMAT = 'homefit-export-v1';

export interface CloudData {
  profile: unknown;
  workoutLogs: unknown[];
  aiLogs: unknown[];
  /** Feedback about the app that this user sent. */
  feedback?: unknown[];
}

/** Local state fields that belong to the user (no UI flags). */
const LOCAL_KEYS = [
  'profile',
  'plan',
  'logs',
  'checkIns',
  'session',
  'coachNote',
  'chat',
  'proposals',
  'templates',
  'techniqueNotes',
] as const;

export function buildExport(state: Record<string, unknown>, cloud: CloudData | null, now = new Date()) {
  const device: Record<string, unknown> = {};
  for (const k of LOCAL_KEYS) device[k] = state[k] ?? null;
  return {
    format: EXPORT_FORMAT,
    exportedAt: now.toISOString(),
    note: 'All HomeFit data about you: "device" is stored on this phone/browser, "cloud" on the HomeFit server (Supabase).',
    device,
    cloud,
  };
}

export function exportFileName(now = new Date()) {
  return `homefit-data-${now.toISOString().slice(0, 10)}.json`;
}

/** Everything the server keeps for the signed-in user. Row Level Security returns only own rows. */
export async function fetchCloudData(): Promise<CloudData | null> {
  try {
    if (!supabase) return null;
    const userId = await ensureSession();
    if (!userId) return null;
    const [p, w, a, f] = await Promise.all([
      supabase.from('profiles').select('data, templates, updated_at').eq('user_id', userId).maybeSingle(),
      supabase.from('workout_logs').select('id, data, created_at').eq('user_id', userId).order('created_at'),
      supabase.from('ai_logs').select('action, ok, request, response, created_at').eq('user_id', userId).order('created_at'),
      supabase.from('app_feedback').select('rating, message, can_quote, lang, created_at').eq('user_id', userId).order('created_at'),
    ]);
    return { profile: p.data ?? null, workoutLogs: w.data ?? [], aiLogs: a.data ?? [], feedback: f.data ?? [] };
  } catch {
    return null;
  }
}

/** Saves the JSON: a file download in the browser, the share sheet on a phone. */
export async function saveJson(fileName: string, data: unknown): Promise<void> {
  const text = JSON.stringify(data, null, 2);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  await Share.share({ title: fileName, message: text });
}

export type DeleteResult = 'deleted' | 'local-only' | 'failed';

/** Deletes the account on the server (if there is one) and signs out. Local data is cleared by the caller. */
export async function deleteCloudAccount(): Promise<DeleteResult> {
  if (!supabase) return 'local-only';
  try {
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return 'local-only'; // never signed in: nothing on the server
    const { data, error } = await supabase.functions.invoke('ai-coach', { body: { action: 'delete_account', confirm: 'DELETE' } });
    if (error || !(data as { deleted?: boolean })?.deleted) return 'failed';
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    return 'deleted';
  } catch {
    return 'failed';
  }
}
