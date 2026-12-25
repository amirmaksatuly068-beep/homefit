import { EXERCISES, getExercise } from './exercises';
import { CheckIn, Exercise, HealthArea, Level, PlannedExercise, PlannedWorkout, Profile, UserEquipment } from './types';

const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

/** Слова в заметках, при которых тренировку нужно остановить и посоветовать врача. */
const RED_FLAG_WORDS = [
  'груд', // боль в груди
  'сердц',
  'давлен',
  'головокруж',
  'обморок',
  'одышк',
  'онемен',
  'немеет',
  'температур',
  'тошн',
  'перелом',
  'растяжен',
  'вывих',
];

export function hasEquipment(ex: Exercise, eq: UserEquipment): boolean {
  switch (ex.equipment) {
    case 'bodyweight':
      return true;
    case 'kettlebell':
      return eq.kettlebells.length > 0;
    case 'dumbbell':
      return eq.dumbbells.length > 0;
    case 'pullup_bar':
      return eq.pullupBar;
    case 'dip_bars':
      return eq.dipBars;
  }
}

/** Упражнения, которые разрешено назначать пользователю (инвентарь + уровень + здоровье). */
export function allowedExercises(profile: Profile, extraBlocked: HealthArea[] = []): Exercise[] {
  const blocked = new Set<HealthArea>([...profile.healthAreas, ...extraBlocked]);
  const maxLevel = LEVEL_RANK[profile.level];
  return EXERCISES.filter(
    (ex) => hasEquipment(ex, profile.equipment) && LEVEL_RANK[ex.level] <= maxLevel && !ex.contraindications.some((c) => blocked.has(c)),
  );
}

export interface RedFlagResult {
  stop: boolean;
  reason?: string;
}

/** Проверка чек-ина: нужно ли вообще тренироваться сегодня. */
export function checkRedFlags(checkIn: CheckIn): RedFlagResult {
  const note = checkIn.note.toLowerCase();
  const word = RED_FLAG_WORDS.find((w) => note.includes(w));
  if (word) {
    return {
      stop: true,
      reason:
        'В заметке упомянуты симптомы, при которых тренироваться небезопасно. Сегодня — только отдых. Если симптомы сохраняются, обратитесь к врачу.',
    };
  }
  if (checkIn.painLevel >= 7) {
    return {
      stop: true,
      reason: 'Сильная боль (7+ из 10). Сегодня — отдых и лёгкая мобильность. Если боль не проходит 2–3 дня, обратитесь к врачу.',
    };
  }
  return { stop: false };
}

function sortedWeights(eq: UserEquipment, type: Exercise['equipment']): number[] {
  if (type === 'kettlebell') return [...eq.kettlebells].sort((a, b) => a - b);
  if (type === 'dumbbell') return [...eq.dumbbells].sort((a, b) => a - b);
  // Для подтягиваний/отжиманий с весом можно использовать любой инвентарь
  return [...eq.kettlebells, ...eq.dumbbells].sort((a, b) => a - b);
}

export function availableWeights(eq: UserEquipment, ex: Exercise): number[] {
  if (ex.equipment === 'kettlebell' || ex.equipment === 'dumbbell') return sortedWeights(eq, ex.equipment);
  if (ex.id === 'bar_weighted_pullup' || ex.id === 'dip_weighted') return sortedWeights(eq, ex.equipment);
  return [];
}

/** Приводит вес к ближайшему реально имеющемуся снаряду. */
export function snapWeight(weight: number | undefined, weights: number[]): number | undefined {
  if (!weights.length) return undefined;
  if (weight == null || Number.isNaN(weight)) return weights[0];
  return weights.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), weights[0]);
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Проверка и «санитизация» тренировки (например, от ИИ):
 * - только разрешённые упражнения;
 * - веса только из инвентаря;
 * - разумные пределы подходов/повторов/отдыха;
 * - рост нагрузки не более одной ступени веса относительно прошлого раза.
 */
export function sanitizeExercises(
  items: PlannedExercise[],
  profile: Profile,
  allowedIds: Set<string>,
  lastWeights: Record<string, number | undefined> = {},
): PlannedExercise[] {
  const seen = new Set<string>();
  const result: PlannedExercise[] = [];
  for (const item of items) {
    const ex = getExercise(item.exerciseId);
    if (!ex || !allowedIds.has(ex.id) || seen.has(ex.id)) continue;
    seen.add(ex.id);
    const weights = availableWeights(profile.equipment, ex);
    let weightKg = weights.length ? snapWeight(item.weightKg, weights) : undefined;
    const prev = lastWeights[ex.id];
    if (weightKg != null && prev != null) {
      const prevIdx = weights.indexOf(snapWeight(prev, weights)!);
      const idx = weights.indexOf(weightKg);
      if (idx > prevIdx + 1) weightKg = weights[prevIdx + 1];
    }
    const out: PlannedExercise = {
      exerciseId: ex.id,
      sets: clamp(Math.round(item.sets || 3), 1, 8),
      restSec: clamp(Math.round(item.restSec || 60), 15, 300),
      note: item.note?.slice(0, 200),
    };
    if (ex.mode === 'time') out.seconds = clamp(Math.round(item.seconds || 30), 5, 180);
    else out.reps = clamp(Math.round(item.reps || 8), 1, 50);
    if (weightKg != null) out.weightKg = weightKg;
    result.push(out);
  }
  return result.slice(0, 10);
}

export function sanitizeWorkout(
  w: PlannedWorkout,
  profile: Profile,
  allowedIds: Set<string>,
  lastWeights: Record<string, number | undefined>,
): PlannedWorkout {
  return {
    ...w,
    title: (w.title || 'Тренировка').slice(0, 60),
    warmup: (w.warmup || []).slice(0, 8).map((s) => String(s).slice(0, 160)),
    exercises: sanitizeExercises(w.exercises || [], profile, allowedIds, lastWeights),
    explanation: w.explanation?.slice(0, 600),
  };
}

export const MEDICAL_DISCLAIMER =
  'HomeFit не заменяет консультацию врача. При хронических заболеваниях, травмах или болях проконсультируйтесь со специалистом перед началом тренировок.';
