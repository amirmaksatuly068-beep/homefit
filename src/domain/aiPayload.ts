/**
 * What the app sends to the AI coach and how it cleans the answers. Pure functions (no network),
 * shared by the app (src/lib/ai.ts) and the AI quality research (research/), so the research measures
 * exactly the pipeline real users get.
 */
import { getExercise } from './exercises';
import { abilityOk, estimateMinutes, fitToTime, lastWeightsMap } from './planner';
import { allowedExercises, sanitizeWorkout } from './safety';
import { TechniqueReason } from './coach';
import { CheckIn, HealthArea, PlannedWorkout, Profile, WorkoutLog } from './types';

/** Exercises the AI may use: allowed by equipment and health (minus today's pain areas) and not too hard. */
export function catalogFor(profile: Profile, blocked: CheckIn['painAreas'] = []) {
  return allowedExercises(profile, blocked)
    .filter((e) => abilityOk(e, profile))
    .map((e) => ({
      id: e.id,
      name: getExercise(e.id)?.name ?? e.name,
      equipment: e.equipment,
      category: e.category,
      muscles: e.muscles,
      level: e.level,
      mode: e.mode,
    }));
}

/** The questionnaire without the name. */
export function profileSummary(p: Profile) {
  return {
    level: p.level,
    goals: p.goals,
    age: p.age,
    weightKg: p.weightKg,
    heightCm: p.heightCm,
    daysPerWeek: p.daysPerWeek,
    minutesPerSession: p.minutesPerSession,
    equipment: p.equipment,
    healthAreas: p.healthAreas,
    healthNotes: p.healthNotes,
    test: p.test,
  };
}

export function historySummary(logs: WorkoutLog[], n = 5) {
  return logs.slice(-n).map((l) => ({
    date: l.date,
    title: l.title,
    rpe: l.rpe,
    difficulty: l.difficulty,
    comment: l.comment,
    failed: l.failedExerciseIds,
    exercises: l.exercises.map((e) => ({
      id: e.exerciseId,
      target: { sets: e.target.sets, reps: e.target.reps, seconds: e.target.seconds, weightKg: e.target.weightKg },
      done: e.sets.filter((s) => s.done).map((s) => s.reps ?? s.seconds),
    })),
  }));
}

export interface AiWorkout {
  date: string;
  title: string;
  warmup: string[];
  exercises: PlannedWorkout['exercises'];
  explanation?: string;
}

/** Request body for a weekly plan; the rule-based draft is the starting point the AI improves. */
export function planRequest(profile: Profile, logs: WorkoutLog[], draft: PlannedWorkout[]) {
  return {
    action: 'plan' as const,
    profile: profileSummary(profile),
    catalog: catalogFor(profile),
    history: historySummary(logs),
    draft: draft.map((d) => ({ date: d.date, title: d.title, focus: d.focus, exercises: d.exercises })),
  };
}

/** AI plan → safe plan: every workout passes sanitizeWorkout and the time limit; anything unusable falls back to the draft. */
export function planFromAi(
  draft: PlannedWorkout[],
  aiWorkouts: AiWorkout[] | undefined,
  profile: Profile,
  logs: WorkoutLog[],
  catalogIds: Iterable<string>,
): PlannedWorkout[] {
  const allowedIds = new Set(catalogIds);
  const lastW = lastWeightsMap(logs);
  return draft.map((d) => {
    const ai = aiWorkouts?.find((w) => w.date === d.date);
    if (!ai) return d;
    const clean = sanitizeWorkout({ ...d, ...ai, id: d.id, date: d.date, source: 'ai', status: 'planned' }, profile, allowedIds, lastW);
    if (clean.exercises.length < 2) return d;
    const exercises = fitToTime(clean.exercises, profile.minutesPerSession + 5);
    return { ...clean, exercises, estMinutes: estimateMinutes(exercises) };
  });
}

/** Request body for adapting today's workout to the check-in. */
export function adaptRequest(w: PlannedWorkout, draft: PlannedWorkout, checkIn: CheckIn, profile: Profile, logs: WorkoutLog[]) {
  return {
    action: 'adapt' as const,
    profile: profileSummary(profile),
    catalog: catalogFor(profile, checkIn.painAreas),
    history: historySummary(logs),
    checkIn,
    planned: { title: w.title, focus: w.focus, exercises: w.exercises },
    draft: { title: draft.title, exercises: draft.exercises, explanation: draft.explanation },
  };
}

/** AI adaptation → safe workout, or null when the answer is unusable (the caller keeps the rule-based draft). */
export function adaptFromAi(
  w: PlannedWorkout,
  aiWorkout: AiWorkout | undefined,
  checkIn: CheckIn,
  profile: Profile,
  logs: WorkoutLog[],
  catalogIds: Iterable<string>,
): PlannedWorkout | null {
  if (!aiWorkout) return null;
  const clean = sanitizeWorkout(
    { ...w, ...aiWorkout, id: w.id, date: w.date, source: 'ai', status: 'planned', adapted: true },
    profile,
    new Set(catalogIds),
    lastWeightsMap(logs),
  );
  if (clean.exercises.length < 2) return null;
  const exercises = fitToTime(clean.exercises, checkIn.minutesAvailable + 3);
  return { ...clean, exercises, estMinutes: estimateMinutes(exercises), focus: w.focus };
}

/** Request body for «Подстроить под меня» (a personal variant of one exercise). */
export function techniqueRequest(
  exerciseId: string,
  reasons: TechniqueReason[],
  note: string,
  painAreas: HealthArea[],
  profile: Profile,
  logs: WorkoutLog[],
) {
  return {
    action: 'technique' as const,
    exerciseId,
    reasons,
    note: note.trim().slice(0, 300),
    painAreas,
    profile: profileSummary(profile),
    // A swap may be any exercise allowed by equipment and health (minus today's pain areas)
    catalog: catalogFor(profile, painAreas),
    history: historySummary(logs),
  };
}
