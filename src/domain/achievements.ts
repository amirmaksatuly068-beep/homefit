/**
 * Achievements (badges) and the muscle-group chart: pure functions of the workout history.
 * Nothing is stored: badges are recomputed from the logs, so they also work after a sync on a new phone.
 */
import { Key } from '../i18n/core';
import { addDays, todayStr } from '../lib/utils';
import { getExercise } from './exercises';
import { weekStart } from './stats';
import { CustomTemplate, Muscle, WorkoutLog } from './types';

export interface AchievementContext {
  logs: WorkoutLog[];
  templates: CustomTemplate[];
}

export interface Achievement {
  id: string;
  icon: string;
  /** i18n key prefix: `${key}.title`, `${key}.text`. */
  key: string;
  target: number;
  value: (ctx: AchievementContext) => number;
}

export interface AchievementStatus {
  id: string;
  icon: string;
  titleKey: Key;
  textKey: Key;
  done: boolean;
  current: number;
  target: number;
}

/** Longest run of consecutive weeks (Monday to Sunday) with at least one workout, over the whole history. */
export function bestWeekStreak(logs: WorkoutLog[]): number {
  const weeks = [...new Set(logs.map((l) => weekStart(l.date)))].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const w of weeks) {
    run = prev && addDays(prev, 7) === w ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  return best;
}

/** How many different exercises have at least one completed set. */
export function distinctExercises(logs: WorkoutLog[]): number {
  const ids = new Set<string>();
  for (const l of logs) for (const e of l.exercises) if (e.sets.some((s) => s.done)) ids.add(e.exerciseId);
  return ids.size;
}

const count = (ctx: AchievementContext) => ctx.logs.length;
const minutes = (ctx: AchievementContext) => ctx.logs.reduce((s, l) => s + l.durationMin, 0);
const volume = (ctx: AchievementContext) => ctx.logs.reduce((s, l) => s + l.volumeKg, 0);

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', icon: 'footsteps', key: 'ach.first', target: 1, value: count },
  { id: 'workouts10', icon: 'barbell', key: 'ach.workouts10', target: 10, value: count },
  { id: 'workouts25', icon: 'medal', key: 'ach.workouts25', target: 25, value: count },
  { id: 'workouts50', icon: 'ribbon', key: 'ach.workouts50', target: 50, value: count },
  { id: 'workouts100', icon: 'trophy', key: 'ach.workouts100', target: 100, value: count },
  { id: 'streak2', icon: 'flame', key: 'ach.streak2', target: 2, value: (c) => bestWeekStreak(c.logs) },
  { id: 'streak4', icon: 'flame', key: 'ach.streak4', target: 4, value: (c) => bestWeekStreak(c.logs) },
  { id: 'streak8', icon: 'bonfire', key: 'ach.streak8', target: 8, value: (c) => bestWeekStreak(c.logs) },
  { id: 'hours10', icon: 'time', key: 'ach.hours10', target: 600, value: minutes },
  { id: 'ton', icon: 'trending-up', key: 'ach.ton', target: 1000, value: volume },
  { id: 'tons10', icon: 'rocket', key: 'ach.tons10', target: 10000, value: volume },
  { id: 'variety', icon: 'apps', key: 'ach.variety', target: 10, value: (c) => distinctExercises(c.logs) },
  { id: 'builder', icon: 'construct', key: 'ach.builder', target: 1, value: (c) => c.templates.length },
];

export function achievementStatus(ctx: AchievementContext): AchievementStatus[] {
  return ACHIEVEMENTS.map((a) => {
    const current = Math.round(a.value(ctx));
    return {
      id: a.id,
      icon: a.icon,
      titleKey: `${a.key}.title` as Key,
      textKey: `${a.key}.text` as Key,
      done: current >= a.target,
      current: Math.min(current, a.target),
      target: a.target,
    };
  });
}

/** Badges earned by the newest workout: those done now that were not done before it. */
export function newlyEarned(before: AchievementContext, after: AchievementContext): AchievementStatus[] {
  const was = new Set(
    achievementStatus(before)
      .filter((a) => a.done)
      .map((a) => a.id),
  );
  return achievementStatus(after).filter((a) => a.done && !was.has(a.id));
}

export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs';
export const MUSCLE_GROUPS: MuscleGroup[] = ['chest', 'back', 'shoulders', 'arms', 'core', 'legs'];

const GROUP_OF: Record<Muscle, MuscleGroup[]> = {
  chest: ['chest'],
  back: ['back'],
  shoulders: ['shoulders'],
  biceps: ['arms'],
  triceps: ['arms'],
  forearms: ['arms'],
  core: ['core'],
  glutes: ['legs'],
  quads: ['legs'],
  hamstrings: ['legs'],
  calves: ['legs'],
  // a full-body exercise (swing, burpee) loads everything a bit: counted for legs, back and core
  full_body: ['legs', 'back', 'core'],
};

/**
 * Completed sets per muscle group over the last `days` days. Sets, not kilograms: bodyweight exercises count too.
 * An exercise that works several groups counts one set for each of them.
 */
export function muscleGroupSets(logs: WorkoutLog[], days = 28, today = todayStr()): { group: MuscleGroup; sets: number }[] {
  const from = addDays(today, -(days - 1));
  const sets: Record<MuscleGroup, number> = { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 };
  for (const l of logs) {
    if (l.date < from || l.date > today) continue;
    for (const e of l.exercises) {
      const ex = getExercise(e.exerciseId);
      if (!ex) continue;
      const done = e.sets.filter((s) => s.done).length;
      if (!done) continue;
      const groups = new Set(ex.muscles.flatMap((m) => GROUP_OF[m]));
      groups.forEach((g) => (sets[g] += done));
    }
  }
  return MUSCLE_GROUPS.map((group) => ({ group, sets: sets[group] }));
}

/** The group that got clearly less work than the others (under a third of the busiest), if any. */
export function laggingGroup(series: { group: MuscleGroup; sets: number }[]): MuscleGroup | null {
  const max = Math.max(0, ...series.map((s) => s.sets));
  if (max < 6) return null;
  const low = series.filter((s) => s.sets < max / 3).sort((a, b) => a.sets - b.sets);
  return low[0]?.group ?? null;
}
