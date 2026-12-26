/**
 * Anonymous usage statistics, stored in our own Supabase database (table public.events).
 * Sent: a random device number (not linked to the account), the event name and the platform. Nothing else:
 * no name, email, questionnaire, health data, chat or workout contents. The site cannot read the table back.
 * Off when the user switches it off in Profile, or when the browser asks not to track (Do Not Track / GPC).
 * See docs/metrics.md for the funnel and docs/privacy.md.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export const EVENTS = ['app_open', 'onboarding_done', 'workout_started', 'workout_finished', 'ai_applied', 'feedback_sent'] as const;
export type EventName = (typeof EVENTS)[number];

const ID_KEY = 'homefit-anon-id';
const OPEN_KEY = 'homefit-last-open';

let enabled = true;
let queue: { anon_id: string; name: EventName; platform: string }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let anonId: string | null = null;

/** The browser asked sites not to track: respect it. */
export function browserOptOut(nav: { doNotTrack?: string | null; globalPrivacyControl?: boolean } | undefined = globalNav()): boolean {
  return !!nav && (nav.doNotTrack === '1' || nav.globalPrivacyControl === true);
}
function globalNav() {
  return Platform.OS === 'web' && typeof navigator !== 'undefined'
    ? (navigator as unknown as { doNotTrack?: string | null; globalPrivacyControl?: boolean })
    : undefined;
}

export function setAnalyticsEnabled(on: boolean) {
  enabled = on;
  if (!on) queue = [];
}

export function analyticsActive(): boolean {
  return enabled && !browserOptOut();
}

/** RFC 4122 v4 from Math.random — only needs to be unique, not secret. */
export function randomId(rand: () => number = Math.random): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(rand() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

async function deviceId(): Promise<string> {
  if (anonId) return anonId;
  const saved = await AsyncStorage.getItem(ID_KEY).catch(() => null);
  anonId = saved && /^[0-9a-f-]{36}$/.test(saved) ? saved : randomId();
  if (anonId !== saved) await AsyncStorage.setItem(ID_KEY, anonId).catch(() => {});
  return anonId;
}

/** After "delete all my data": the next events come from a new, unrelated device number. */
export async function resetAnalyticsId(): Promise<void> {
  anonId = null;
  queue = [];
  await AsyncStorage.multiRemove([ID_KEY, OPEN_KEY]).catch(() => {});
}

/** Records an event. Fire-and-forget: never throws, never slows the app down; lost events are fine. */
export function track(name: EventName): void {
  if (!supabase || !analyticsActive()) return;
  void deviceId().then((id) => {
    queue.push({ anon_id: id, name, platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web' });
    if (!timer) timer = setTimeout(flush, 2000);
  });
}

async function flush(): Promise<void> {
  timer = null;
  const batch = queue.splice(0, 20);
  if (!batch.length || !supabase || !analyticsActive()) return;
  try {
    await supabase.from('events').insert(batch);
  } catch {
    /* statistics must never break the app */
  }
  if (queue.length) timer = setTimeout(flush, 2000);
}

/** "Opened the app today" — at most once per day per device. */
export async function trackDailyOpen(today: string): Promise<void> {
  if (!supabase || !analyticsActive()) return;
  const last = await AsyncStorage.getItem(OPEN_KEY).catch(() => null);
  if (last === today) return;
  await AsyncStorage.setItem(OPEN_KEY, today).catch(() => {});
  track('app_open');
}
