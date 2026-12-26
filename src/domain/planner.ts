/**
 * Планировщик на правилах. Работает без интернета и служит запасным вариантом,
 * если ИИ недоступен. Также используется для оценки длительности и проверки.
 */
import { addDays, todayStr, uid } from '../lib/utils';
import { Key, t as tr } from '../i18n/core';
import { getExercise, recoveryRoutine, warmupGeneral } from './exercises';
import { allowedExercises, availableWeights, checkRedFlags, snapWeight } from './safety';
import { Category, CheckIn, Exercise, Goal, Level, PlannedExercise, PlannedWorkout, Profile, WorkoutLog } from './types';

const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

// ───────────── Расписание и сплиты ─────────────

const DAY_OFFSETS: Record<number, number[]> = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

interface DayTemplate {
  title: Key;
  focus: Category[];
  slots: Category[];
}

const FULL_A: DayTemplate = {
  title: 'plan.fullA',
  focus: ['legs', 'push', 'pull', 'core'],
  slots: ['legs', 'push', 'pull', 'full', 'core'],
};
const FULL_B: DayTemplate = {
  title: 'plan.fullB',
  focus: ['legs', 'push', 'pull', 'core'],
  slots: ['full', 'pull', 'legs', 'push', 'core'],
};
const UPPER: DayTemplate = { title: 'plan.upper', focus: ['push', 'pull'], slots: ['pull', 'push', 'pull', 'push', 'core'] };
const LOWER: DayTemplate = { title: 'plan.lower', focus: ['legs', 'core'], slots: ['legs', 'full', 'legs', 'legs', 'core'] };
const PUSH: DayTemplate = { title: 'plan.push', focus: ['push'], slots: ['push', 'push', 'push', 'push', 'core'] };
const PULL: DayTemplate = { title: 'plan.pull', focus: ['pull'], slots: ['pull', 'pull', 'pull', 'pull', 'core'] };
const LEGS: DayTemplate = { title: 'plan.legs', focus: ['legs', 'full'], slots: ['legs', 'full', 'legs', 'legs', 'core'] };

function templatesFor(days: number): DayTemplate[] {
  if (days <= 3) return [FULL_A, FULL_B, FULL_A];
  if (days === 4) return [UPPER, LOWER, UPPER, LOWER];
  return [PUSH, PULL, LEGS, PUSH, PULL, LEGS, PUSH];
}

export function scheduleDates(daysPerWeek: number, start = todayStr()): string[] {
  const offsets = DAY_OFFSETS[Math.min(7, Math.max(1, daysPerWeek))];
  return offsets.map((o) => addDays(start, o));
}

// ───────────── Подбор упражнений ─────────────

/** Исключаем упражнения, к которым пользователь физически ещё не готов (по тесту). */
export function abilityOk(ex: Exercise, p: Profile): boolean {
  const { pullups, pushups } = p.test;
  switch (ex.id) {
    case 'bar_pullup':
    case 'bar_chinup':
      return pullups >= 3;
    case 'bar_weighted_pullup':
      return pullups >= 10;
    case 'bar_muscle_up_negative':
      return pullups >= 8;
    case 'bar_muscle_up':
      return pullups >= 12;
    case 'bw_pushup':
      return pushups >= 5;
    case 'bw_diamond_pushup':
      return pushups >= 15;
    case 'bw_archer_pushup':
      return pushups >= 25;
    case 'dip':
      return pushups >= 15;
    case 'dip_weighted':
      return pushups >= 30;
    default:
      return true;
  }
}

function scoreExercise(ex: Exercise, p: Profile): number {
  const diff = LEVEL_RANK[p.level] - LEVEL_RANK[ex.level];
  let s = diff === 0 ? 3 : diff === 1 ? 2 : 1;
  if (ex.equipment !== 'bodyweight') s += 1; // если есть инвентарь — используем его
  if (p.goals.includes('skills') && (ex.equipment === 'pullup_bar' || ex.equipment === 'dip_bars')) s += 1;
  if (p.goals.includes('fatloss') && ex.category === 'full') s += 1;
  return s;
}

export function pickExercises(slots: Category[], pool: Exercise[], profile: Profile, variant: number): string[] {
  const used = new Set<string>();
  const ids: string[] = [];
  slots.forEach((cat, i) => {
    let candidates = pool.filter((e) => e.category === cat && !used.has(e.id));
    if (!candidates.length && cat === 'full') candidates = pool.filter((e) => e.category === 'legs' && !used.has(e.id));
    if (!candidates.length && cat === 'skill') candidates = pool.filter((e) => e.category === 'pull' && !used.has(e.id));
    if (!candidates.length) return;
    candidates.sort((a, b) => scoreExercise(b, profile) - scoreExercise(a, profile) || a.id.localeCompare(b.id));
    const top = candidates.slice(0, Math.min(3, candidates.length));
    const chosen = top[(variant + i) % top.length];
    used.add(chosen.id);
    ids.push(chosen.id);
  });
  return ids;
}

// ───────────── Предписание (подходы/повторы/вес) ─────────────

const GOAL_PRESCRIPTION: Record<Goal, { sets: number; reps: number; rest: number }> = {
  strength: { sets: 4, reps: 5, rest: 150 },
  muscle: { sets: 3, reps: 10, rest: 90 },
  endurance: { sets: 3, reps: 15, rest: 45 },
  fatloss: { sets: 3, reps: 12, rest: 40 },
  skills: { sets: 4, reps: 5, rest: 120 },
};

const TIME_BY_LEVEL: Record<Level, number> = { beginner: 20, intermediate: 30, advanced: 45 };

export function basePrescription(ex: Exercise, profile: Profile): PlannedExercise {
  const goal = profile.goals[0] ?? 'muscle';
  const g = GOAL_PRESCRIPTION[goal];
  let sets = g.sets + (profile.level === 'beginner' ? -1 : profile.level === 'advanced' ? 1 : 0);
  sets = Math.max(2, Math.min(5, sets));
  const out: PlannedExercise = { exerciseId: ex.id, sets, restSec: g.rest };

  if (ex.mode === 'time') {
    out.seconds = TIME_BY_LEVEL[profile.level] + (ex.category === 'core' ? 10 : 0);
    out.restSec = Math.min(g.rest, 60);
    return out;
  }

  let reps = g.reps;
  if (ex.category === 'core') reps = Math.max(10, reps);
  const { pullups, pushups } = profile.test;
  if (ex.id === 'bar_pullup' || ex.id === 'bar_chinup') reps = Math.max(2, Math.min(reps, Math.round(pullups * 0.6)));
  if (ex.id.includes('negative')) reps = Math.min(reps, 5);
  if (ex.id === 'bw_pushup') reps = Math.max(3, Math.min(reps + 4, Math.round(pushups * 0.6)));
  if (ex.id === 'dip') reps = Math.max(3, Math.min(reps, Math.round(pushups * 0.3)));
  if (ex.id === 'bar_muscle_up') reps = Math.min(reps, 3);
  if (ex.id === 'kb_turkish_getup') reps = Math.min(reps, 3);
  out.reps = reps;

  const weights = availableWeights(profile.equipment, ex);
  if (weights.length) {
    let idx =
      profile.level === 'beginner' ? 0 : profile.level === 'intermediate' ? Math.floor((weights.length - 1) / 2) : weights.length - 1;
    if ((ex.category === 'legs' || ex.category === 'full') && profile.level !== 'beginner') idx += 1;
    if (ex.id === 'bar_weighted_pullup' || ex.id === 'dip_weighted' || ex.id === 'kb_turkish_getup') idx = 0;
    if (ex.muscles.includes('shoulders') && ex.category === 'push') idx -= 1; // плечи — легче
    if (['db_curl', 'db_hammer_curl', 'db_lateral_raise', 'db_overhead_ext'].includes(ex.id)) idx = Math.min(idx, 0);
    idx = Math.max(0, Math.min(weights.length - 1, idx));
    out.weightKg = weights[idx];
  }
  return out;
}

// ───────────── Прогрессия по истории ─────────────

export function lastPerformance(exerciseId: string, logs: WorkoutLog[]) {
  for (let i = logs.length - 1; i >= 0; i--) {
    const log = logs[i];
    const ex = log.exercises.find((e) => e.exerciseId === exerciseId);
    if (ex && ex.sets.some((s) => s.done)) return { log, ex };
  }
  return null;
}

export function lastWeightsMap(logs: WorkoutLog[]): Record<string, number | undefined> {
  const map: Record<string, number | undefined> = {};
  for (const log of logs) for (const e of log.exercises) if (e.target.weightKg != null) map[e.exerciseId] = e.target.weightKg;
  return map;
}

/** Двойная прогрессия: сначала повторы, потом вес. При провале — откат. */
export function applyProgression(pe: PlannedExercise, profile: Profile, logs: WorkoutLog[]): PlannedExercise {
  const ex = getExercise(pe.exerciseId);
  const last = lastPerformance(pe.exerciseId, logs);
  if (!ex || !last) return pe;
  const t = last.ex.target;
  const next: PlannedExercise = { ...pe, sets: t.sets, reps: t.reps, seconds: t.seconds, weightKg: t.weightKg ?? pe.weightKg };
  const doneSets = last.ex.sets.filter((s) => s.done);
  const allDone = doneSets.length >= t.sets;
  const hitTarget = doneSets.every((s) => (ex.mode === 'time' ? (s.seconds ?? 0) >= (t.seconds ?? 0) : (s.reps ?? 0) >= (t.reps ?? 0)));
  const failed = last.log.failedExerciseIds.includes(ex.id) || !allDone || !hitTarget;
  const rpe = last.log.rpe;
  const weights = availableWeights(profile.equipment, ex);
  const goal = profile.goals[0] ?? 'muscle';
  const topReps = GOAL_PRESCRIPTION[goal].reps + 2;

  if (failed || rpe >= 9) {
    if (ex.mode === 'time') next.seconds = Math.max(10, (t.seconds ?? 20) - 5);
    else if (
      next.weightKg != null &&
      weights.indexOf(snapWeight(next.weightKg, weights)!) > 0 &&
      (t.reps ?? 0) <= GOAL_PRESCRIPTION[goal].reps
    ) {
      next.weightKg = weights[weights.indexOf(snapWeight(next.weightKg, weights)!) - 1];
    } else next.reps = Math.max(1, (t.reps ?? 5) - 2);
    next.note = tr('plan.noteLower');
  } else if (rpe <= 7) {
    if (ex.mode === 'time') next.seconds = Math.min(180, (t.seconds ?? 20) + 5);
    else if (next.weightKg != null && (t.reps ?? 0) >= topReps) {
      const idx = weights.indexOf(snapWeight(next.weightKg, weights)!);
      if (idx < weights.length - 1) {
        next.weightKg = weights[idx + 1];
        next.reps = GOAL_PRESCRIPTION[goal].reps;
        next.note = tr('plan.noteWeight');
      } else next.reps = (t.reps ?? 0) + 1;
    } else {
      next.reps = (t.reps ?? 0) + 1;
      next.note = tr('plan.noteRep');
    }
  }
  return next;
}

// ───────────── Длительность ─────────────

export function estimateMinutes(exercises: PlannedExercise[]): number {
  let sec = 5 * 60; // разминка
  for (const pe of exercises) {
    const ex = getExercise(pe.exerciseId);
    const work = pe.seconds ?? (pe.reps ?? 8) * (ex?.secPerRep ?? 3);
    sec += pe.sets * (work + pe.restSec);
  }
  return Math.round(sec / 60);
}

export function fitToTime(exercises: PlannedExercise[], minutes: number): PlannedExercise[] {
  let list = exercises.map((e) => ({ ...e }));
  let guard = 0;
  while (estimateMinutes(list) > minutes && guard++ < 40) {
    const reducible = list.filter((e) => e.sets > 2);
    if (reducible.length) {
      // убираем подход с самого «длинного» упражнения
      reducible.sort((a, b) => b.sets - a.sets);
      reducible[0].sets -= 1;
    } else if (list.some((e) => e.restSec > 45)) {
      list.forEach((e) => (e.restSec = Math.max(45, Math.round(e.restSec * 0.75))));
    } else if (list.length > 2) {
      list = list.slice(0, -1);
    } else break;
  }
  guard = 0;
  while (estimateMinutes(list) < minutes * 0.7 && guard++ < 20) {
    const growable = list.filter((e) => e.sets < 5);
    if (!growable.length) break;
    growable.sort((a, b) => a.sets - b.sets)[0].sets += 1;
  }
  return list;
}

// ───────────── Генерация недели ─────────────

export function generateWeekRules(profile: Profile, logs: WorkoutLog[], start = todayStr()): PlannedWorkout[] {
  const pool = allowedExercises(profile).filter((e) => abilityOk(e, profile));
  const dates = scheduleDates(profile.daysPerWeek, start);
  const templates = templatesFor(profile.daysPerWeek);
  const weekIndex = logs.length; // вариативность от недели к неделе

  return dates.map((date, i) => {
    const tpl = templates[i % templates.length];
    const slots =
      profile.goals.includes('skills') && pool.some((e) => e.category === 'skill') && tpl.slots.includes('pull')
        ? [...tpl.slots.slice(0, -1), 'skill' as Category, 'core' as Category]
        : tpl.slots;
    const ids = pickExercises(slots, pool, profile, i + weekIndex);
    let exercises = ids.map((id) => applyProgression(basePrescription(getExercise(id)!, profile), profile, logs));
    exercises = fitToTime(exercises, profile.minutesPerSession);
    return {
      id: uid(),
      date,
      title: tr(tpl.title),
      focus: tpl.focus,
      warmup: warmupGeneral(),
      exercises,
      estMinutes: estimateMinutes(exercises),
      source: 'rules',
      explanation: tr('plan.explanation'),
      status: 'planned',
    } satisfies PlannedWorkout;
  });
}

// ───────────── Адаптация к сегодняшнему состоянию ─────────────

export function readinessScore(c: CheckIn): number {
  const base = ((c.sleep + c.energy + (6 - c.stress)) / 15) * 10; // 2..10
  return Math.max(0, Math.min(10, base - c.soreness * 0.3 - c.painLevel * 0.2));
}

export function recoveryWorkout(w: PlannedWorkout, reason: string): PlannedWorkout {
  return {
    ...w,
    title: tr('plan.recovery'),
    exercises: [],
    warmup: recoveryRoutine(),
    estMinutes: 20,
    explanation: reason,
    adapted: true,
    recovery: true,
  };
}

export function adaptWorkoutRules(w: PlannedWorkout, checkIn: CheckIn, profile: Profile): PlannedWorkout {
  const flag = checkRedFlags(checkIn);
  if (flag.stop) return recoveryWorkout(w, flag.reason!);

  const reasons: string[] = [];
  const pool = allowedExercises(profile, checkIn.painAreas).filter((e) => abilityOk(e, profile));
  const poolIds = new Set(pool.map((e) => e.id));
  let exercises: PlannedExercise[] = [];
  // Упражнения, которые остаются, заняты сразу: замена не должна повторить то, что ниже по списку
  const used = new Set<string>(w.exercises.map((pe) => pe.exerciseId).filter((id) => poolIds.has(id)));
  const kept = new Set<string>();

  // 1. Замена упражнений, которые нагружают больные зоны
  for (const pe of w.exercises) {
    if (poolIds.has(pe.exerciseId)) {
      if (kept.has(pe.exerciseId)) continue;
      kept.add(pe.exerciseId);
      exercises.push({ ...pe });
      continue;
    }
    const orig = getExercise(pe.exerciseId);
    const alt =
      pool.find((e) => e.category === orig?.category && !used.has(e.id)) ?? pool.find((e) => e.category === 'core' && !used.has(e.id));
    if (alt) {
      used.add(alt.id);
      exercises.push(basePrescription(alt, profile));
      reasons.push(tr('plan.swapped', { from: orig?.name ?? '', to: alt.name }));
    }
  }

  const readiness = readinessScore(checkIn);
  const stepDown = (pe: PlannedExercise): PlannedExercise => {
    const ex = getExercise(pe.exerciseId)!;
    const weights = availableWeights(profile.equipment, ex);
    const out = { ...pe };
    if (out.weightKg != null && weights.length) {
      const idx = weights.indexOf(snapWeight(out.weightKg, weights)!);
      if (idx > 0) out.weightKg = weights[idx - 1];
    }
    if (out.reps) out.reps = Math.max(1, out.reps - 2);
    if (out.seconds) out.seconds = Math.max(10, out.seconds - 10);
    out.sets = Math.max(2, out.sets - 1);
    return out;
  };

  // 2. Состояние: сон/энергия/стресс/крепатура/боль
  if (readiness < 4.5 || (checkIn.painLevel >= 4 && checkIn.painLevel < 7)) {
    exercises = exercises.map(stepDown);
    reasons.push(tr('plan.lowerToday'));
  } else if (readiness >= 8) {
    exercises = exercises.map((pe, i) => (i < 2 ? { ...pe, sets: Math.min(5, pe.sets + 1) } : pe));
    reasons.push(tr('plan.moreToday'));
  }

  // 3. Время
  const before = estimateMinutes(exercises);
  exercises = fitToTime(exercises, checkIn.minutesAvailable);
  if (checkIn.minutesAvailable < before) reasons.push(tr('plan.fitTime', { min: checkIn.minutesAvailable }));

  return {
    ...w,
    exercises,
    estMinutes: estimateMinutes(exercises),
    adapted: true,
    explanation: reasons.length ? reasons.join('. ') + '.' : tr('plan.normal'),
  };
}
