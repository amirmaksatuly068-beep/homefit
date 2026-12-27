/** Request parts used by several coach actions. */
import { PlannedWorkout } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { todayStr } from '../utils';

/** Ближайшие запланированные тренировки — чтобы ИИ мог предлагать изменения. */
export function upcomingSummary(plan: PlannedWorkout[]) {
  const today = todayStr();
  return plan
    .filter((w) => w.status === 'planned' && w.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 7)
    .map((w) => ({ date: w.date, title: w.title, exercises: w.exercises }));
}

/** Что болит сегодня (из чек-ина), чтобы тренер не предлагал эти упражнения. */
export function todayPainAreas() {
  const today = todayStr();
  return useAppStore.getState().checkIns.find((c) => c.date === today)?.painAreas ?? [];
}
