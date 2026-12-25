/**
 * Workout reminders in the phone app: real local notifications, scheduled ahead for the planned days
 * of the next two weeks. They are rescheduled whenever the plan or the reminder settings change.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { ReminderSettings, upcomingReminders } from '../domain/reminders';
import { PlannedWorkout } from '../domain/types';
import { t } from '../i18n/core';

export type Permission = 'granted' | 'denied' | 'default' | 'unsupported';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export function remindersSupported(): boolean {
  return true;
}

export function reminderPermission(): Permission {
  return 'default';
}

export async function requestReminderPermission(): Promise<Permission> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('workouts', {
      name: t('reminder.channel'),
      // re-exported enum: TypeScript sees it, the eslint import plugin cannot follow the re-export
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return 'granted';
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted ? 'granted' : 'denied';
}

export function reminderText(w: PlannedWorkout): { title: string; body: string } {
  return { title: t('reminder.title'), body: t('reminder.body', { title: w.title, min: w.estMinutes }) };
}

export async function syncReminders(settings: ReminderSettings, plan: PlannedWorkout[]): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;
    for (const { at, workout } of upcomingReminders(settings, plan, new Date())) {
      await Notifications.scheduleNotificationAsync({
        content: { ...reminderText(workout), data: { url: '/today' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'workouts' },
      });
    }
  } catch {
    /* notifications are optional */
  }
}

/** Scheduled notifications fire on their own: nothing to check. */
export async function checkDueReminder(): Promise<boolean> {
  return false;
}

export function startReminderLoop(): () => void {
  return () => {};
}
