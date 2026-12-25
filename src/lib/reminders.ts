/**
 * Workout reminders in the browser (Notification API). There is no push server: the site checks every minute
 * while it is open, even in a background tab or as an installed app, and shows the reminder once the time has come.
 * The phone app schedules real notifications instead: see reminders.native.ts.
 */
import { dueReminder, ReminderSettings } from '../domain/reminders';
import { PlannedWorkout } from '../domain/types';
import { t } from '../i18n/core';
import { useAppStore } from '../store/useAppStore';
import { todayStr } from './utils';

export type Permission = 'granted' | 'denied' | 'default' | 'unsupported';

export function remindersSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function reminderPermission(): Permission {
  return remindersSupported() ? (Notification.permission as Permission) : 'unsupported';
}

export async function requestReminderPermission(): Promise<Permission> {
  if (!remindersSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission as Permission;
  return (await Notification.requestPermission()) as Permission;
}

/** Text of a reminder about this workout. */
export function reminderText(w: PlannedWorkout): { title: string; body: string } {
  return { title: t('reminder.title'), body: t('reminder.body', { title: w.title, min: w.estMinutes }) };
}

async function show(w: PlannedWorkout): Promise<boolean> {
  const { title, body } = reminderText(w);
  const options = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'homefit-workout', data: { url: '/today' } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
      return true;
    }
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

/** Shows today's reminder if it is due (called every minute and when the tab becomes visible). */
export async function checkDueReminder(now = new Date()): Promise<boolean> {
  if (reminderPermission() !== 'granted') return false;
  const { reminders, plan, reminderShownOn, markReminderShown } = useAppStore.getState();
  const w = dueReminder(reminders, plan, now, reminderShownOn);
  if (!w) return false;
  markReminderShown(todayStr(now));
  return show(w);
}

/** The browser cannot schedule notifications ahead: nothing to do here (see reminders.native.ts). */
export async function syncReminders(_settings: ReminderSettings, _plan: PlannedWorkout[]): Promise<void> {}

/** Starts the minute-by-minute check. Returns a stop function. */
export function startReminderLoop(): () => void {
  if (!remindersSupported()) return () => {};
  const tick = () => void checkDueReminder().catch(() => {});
  tick();
  const id = setInterval(tick, 60_000);
  const onVisible = () => document.visibilityState === 'visible' && tick();
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
