/**
 * Workout reminders: pure logic (when to remind, about what). The platform part lives in src/lib/reminders.ts:
 * on Android/iOS the notifications are scheduled in advance; in the browser the site shows one when it is open
 * (or installed and running in the background) and the reminder time has come.
 */
import { addDays, parseDay, todayStr } from '../lib/utils';
import { PlannedWorkout } from './types';

export interface ReminderSettings {
  enabled: boolean;
  /** HH:MM, local time. */
  time: string;
}

export const DEFAULT_REMINDERS: ReminderSettings = { enabled: false, time: '18:00' };

export const REMINDER_TIMES = ['07:00', '09:00', '12:00', '18:00', '20:00'];

/** Validates HH:MM; anything else falls back to the default time. */
export function parseTime(time: string): { h: number; m: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  const h = match ? Number(match[1]) : NaN;
  const m = match ? Number(match[2]) : NaN;
  if (!(h >= 0 && h <= 23 && m >= 0 && m <= 59)) return parseTime(DEFAULT_REMINDERS.time);
  return { h, m };
}

/** The workout still to do on this day (a recovery day counts too), or null. */
export function workoutOn(plan: PlannedWorkout[], day: string): PlannedWorkout | null {
  return plan.find((w) => w.date === day && w.status === 'planned') ?? null;
}

/** Reminder moment on a given day, local time. */
export function reminderAt(day: string, time: string): Date {
  const { h, m } = parseTime(time);
  const d = parseDay(day);
  d.setHours(h, m, 0, 0);
  return d;
}

/**
 * Should the site show a reminder right now? Yes when reminders are on, today has a planned workout,
 * the reminder time has passed and today's reminder was not shown yet.
 */
export function dueReminder(settings: ReminderSettings, plan: PlannedWorkout[], now: Date, shownOn: string | null): PlannedWorkout | null {
  if (!settings.enabled) return null;
  const today = todayStr(now);
  if (shownOn === today) return null;
  const w = workoutOn(plan, today);
  if (!w) return null;
  return now >= reminderAt(today, settings.time) ? w : null;
}

/** Reminders to schedule ahead (phone app): one per planned day in the next `days` days, only in the future. */
export function upcomingReminders(
  settings: ReminderSettings,
  plan: PlannedWorkout[],
  now: Date,
  days = 14,
): { at: Date; workout: PlannedWorkout }[] {
  if (!settings.enabled) return [];
  const out: { at: Date; workout: PlannedWorkout }[] = [];
  const today = todayStr(now);
  for (let i = 0; i < days; i++) {
    const day = addDays(today, i);
    const w = workoutOn(plan, day);
    if (!w) continue;
    const at = reminderAt(day, settings.time);
    if (at > now) out.push({ at, workout: w });
  }
  return out;
}
