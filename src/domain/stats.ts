import { t } from '../i18n/core';
import { addDays, parseDay, todayStr } from '../lib/utils';
import { getExercise } from './exercises';
import { LoggedExercise, WorkoutLog } from './types';

/** Понедельник недели для даты. */
export function weekStart(day: string): string {
  const d = parseDay(day);
  const dow = (d.getDay() + 6) % 7; // 0 = пн
  return addDays(day, -dow);
}

/** Сколько недель подряд (включая текущую или прошлую) была хотя бы одна тренировка. */
export function weekStreak(logs: WorkoutLog[]): number {
  if (!logs.length) return 0;
  const weeks = new Set(logs.map((l) => weekStart(l.date)));
  let w = weekStart(todayStr());
  if (!weeks.has(w)) w = addDays(w, -7); // текущая неделя ещё может быть впереди
  let n = 0;
  while (weeks.has(w)) {
    n++;
    w = addDays(w, -7);
  }
  return n;
}

export function weeklySeries(logs: WorkoutLog[], weeks = 8, metric: 'count' | 'minutes' | 'volume' = 'count') {
  const start = weekStart(todayStr());
  const out: { label: string; value: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = addDays(start, -7 * i);
    const we = addDays(ws, 7);
    const inWeek = logs.filter((l) => l.date >= ws && l.date < we);
    const value =
      metric === 'count'
        ? inWeek.length
        : metric === 'minutes'
          ? inWeek.reduce((s, l) => s + l.durationMin, 0)
          : Math.round(inWeek.reduce((s, l) => s + l.volumeKg, 0));
    const d = parseDay(ws);
    out.push({ label: `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`, value });
  }
  return out;
}

export function computeTotals(exercises: LoggedExercise[]) {
  let volumeKg = 0;
  let totalReps = 0;
  for (const e of exercises) {
    for (const s of e.sets) {
      if (!s.done) continue;
      totalReps += s.reps ?? 0;
      volumeKg += (s.reps ?? 0) * (s.weightKg ?? 0);
    }
  }
  return { volumeKg: Math.round(volumeKg), totalReps };
}

export interface RecordItem {
  exerciseId: string;
  name: string;
  text: string;
  date: string;
}

/** Личные рекорды: максимальный вес (с повторами), максимум повторов или время. */
export function personalRecords(logs: WorkoutLog[]): RecordItem[] {
  const best: Record<string, { score: number; text: string; date: string }> = {};
  for (const log of logs) {
    for (const e of log.exercises) {
      const ex = getExercise(e.exerciseId);
      if (!ex) continue;
      for (const s of e.sets) {
        if (!s.done) continue;
        let score: number;
        let text: string;
        if (ex.mode === 'time') {
          score = s.seconds ?? 0;
          text = t('stats.seconds', { n: s.seconds ?? 0 });
        } else if (s.weightKg) {
          score = s.weightKg * 1000 + (s.reps ?? 0);
          text = t('stats.weightReps', { w: s.weightKg, r: s.reps ?? 0 });
        } else {
          score = s.reps ?? 0;
          text = t('stats.reps', { n: s.reps ?? 0 });
        }
        if (!best[e.exerciseId] || score > best[e.exerciseId].score) best[e.exerciseId] = { score, text, date: log.date };
      }
    }
  }
  return Object.entries(best)
    .map(([id, b]) => ({ exerciseId: id, name: getExercise(id)?.name ?? id, text: b.text, date: b.date }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
