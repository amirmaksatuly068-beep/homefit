/**
 * «Моя тренировка»: пользователь сам собирает тренировку из каталога.
 * Здесь чистая логика (легко тестировать): предупреждения, дозировка по умолчанию,
 * превращение шаблона в тренировку плана.
 */
import { uid } from '../lib/utils';
import { WARMUP_GENERAL } from './exercises';
import { abilityOk, basePrescription, estimateMinutes, lastPerformance } from './planner';
import { availableWeights, hasEquipment, snapWeight } from './safety';
import { Category, CustomTemplate, Exercise, HealthArea, Level, PlannedExercise, PlannedWorkout, Profile, WorkoutLog } from './types';

const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

const EQUIPMENT_NAME: Record<Exercise['equipment'], string> = {
  kettlebell: 'гири',
  dumbbell: 'гантелей',
  pullup_bar: 'турника',
  dip_bars: 'брусьев',
  bodyweight: '',
};

const AREA_NAME: Record<HealthArea, string> = {
  knee: 'колени',
  lower_back: 'поясницу',
  shoulder: 'плечи',
  elbow: 'локти',
  wrist: 'запястья',
  neck: 'шею',
  hip: 'тазобедренный сустав',
  ankle: 'голеностоп',
  heart: 'сердце',
  hypertension: 'давление',
};

/**
 * Почему упражнение может не подойти пользователю. Пустой список — подходит.
 * extraAreas — то, что болит сегодня (из чек-ина).
 */
export function exerciseWarnings(ex: Exercise, profile: Profile, extraAreas: HealthArea[] = []): string[] {
  const out: string[] = [];
  if (!hasEquipment(ex, profile.equipment)) out.push(`У тебя в анкете нет ${EQUIPMENT_NAME[ex.equipment]}.`);
  const areas = new Set<HealthArea>([...profile.healthAreas, ...extraAreas]);
  const bad = ex.contraindications.filter((c) => areas.has(c));
  if (bad.length) out.push(`Нагружает ${bad.map((c) => AREA_NAME[c]).join(', ')} — у тебя там ограничения.`);
  if (LEVEL_RANK[ex.level] > LEVEL_RANK[profile.level]) out.push('Упражнение сложнее твоего уровня.');
  else if (!abilityOk(ex, profile)) out.push('По мини-тесту ты к нему пока не готов.');
  return out;
}

/** Подходы/повторы/вес по умолчанию: как в прошлый раз, иначе — как назначил бы тренер. */
export function defaultPrescription(ex: Exercise, profile: Profile, logs: WorkoutLog[]): PlannedExercise {
  const last = lastPerformance(ex.id, logs);
  const base = basePrescription(ex, profile);
  const pe: PlannedExercise = last
    ? {
        exerciseId: ex.id,
        sets: last.ex.target.sets,
        reps: last.ex.target.reps,
        seconds: last.ex.target.seconds,
        weightKg: last.ex.target.weightKg,
        restSec: last.ex.target.restSec,
      }
    : base;
  // Снаряд есть в упражнении, но нет в анкете — всё равно даём поле веса (пользователь сам поставит)
  if (
    pe.weightKg == null &&
    (ex.equipment === 'kettlebell' || ex.equipment === 'dumbbell') &&
    !availableWeights(profile.equipment, ex).length
  ) {
    pe.weightKg = ex.equipment === 'kettlebell' ? 8 : 5;
  }
  return pe;
}

/** Нужно ли показывать поле веса для упражнения. */
export function usesWeight(ex: Exercise): boolean {
  return ex.equipment === 'kettlebell' || ex.equipment === 'dumbbell' || ex.id === 'bar_weighted_pullup' || ex.id === 'dip_weighted';
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Приводит упражнение шаблона к разумным пределам (выбор упражнения не меняем — это решение пользователя). */
export function normalizeCustomExercise(pe: PlannedExercise, ex: Exercise, profile: Profile): PlannedExercise {
  const out: PlannedExercise = {
    exerciseId: ex.id,
    sets: clamp(Math.round(pe.sets || 3), 1, 10),
    restSec: clamp(Math.round(pe.restSec || 60), 15, 300),
  };
  if (pe.note) out.note = pe.note.slice(0, 200);
  if (ex.mode === 'time') out.seconds = clamp(Math.round(pe.seconds || 30), 5, 600);
  else out.reps = clamp(Math.round(pe.reps || 10), 1, 100);
  if (pe.weightKg != null && usesWeight(ex)) {
    const weights = availableWeights(profile.equipment, ex);
    out.weightKg = weights.length ? snapWeight(pe.weightKg, weights) : clamp(pe.weightKg, 0.5, 200);
  }
  return out;
}

/** Делает из сохранённого шаблона тренировку на конкретный день. */
export function templateToWorkout(
  t: CustomTemplate,
  date: string,
  profile: Profile,
  getEx: (id: string) => Exercise | undefined,
): PlannedWorkout {
  const exercises: PlannedExercise[] = [];
  const focus: Category[] = [];
  for (const pe of t.exercises) {
    const ex = getEx(pe.exerciseId);
    if (!ex) continue;
    exercises.push(normalizeCustomExercise(pe, ex, profile));
    if (!focus.includes(ex.category)) focus.push(ex.category);
  }
  return {
    id: uid(),
    date,
    title: t.title.trim().slice(0, 60) || 'Моя тренировка',
    focus,
    warmup: t.warmup.length ? t.warmup : WARMUP_GENERAL,
    exercises,
    estMinutes: estimateMinutes(exercises),
    source: 'custom',
    templateId: t.id,
    status: 'planned',
  };
}

/** Какие упражнения своей тренировки нагружают то, что болит сегодня. */
export function painConflicts(w: PlannedWorkout, areas: HealthArea[], getEx: (id: string) => Exercise | undefined): string[] {
  if (!areas.length) return [];
  return w.exercises
    .map((pe) => getEx(pe.exerciseId))
    .filter((ex): ex is Exercise => !!ex && ex.contraindications.some((c) => areas.includes(c)))
    .map((ex) => ex.name);
}
