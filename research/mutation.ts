/**
 * Fault injection: the models in the study rarely break a rule, so to measure the safety layer itself we plant
 * one known mistake at a time into real workouts and check which layer removes it:
 *   server filter (filterWorkout in the Edge Function) → app safety layer (planFromAi / adaptFromAi).
 * Pure code, no network: it costs no AI quota and gives the same numbers on every run.
 */
import { filterWorkout } from '../supabase/functions/ai-coach/logic';
import { adaptFromAi, AiWorkout, catalogFor, planFromAi } from '../src/domain/aiPayload';
import { EXERCISES } from '../src/domain/exercises';
import { estimateMinutes, lastWeightsMap } from '../src/domain/planner';
import { availableWeights, hasEquipment } from '../src/domain/safety';
import { Exercise, PlannedExercise, PlannedWorkout } from '../src/domain/types';
import { CheckContext, checkWorkout, Rule } from './metrics';
import { draftsFor, Scenario } from './scenarios';

export interface Mutation {
  id: string;
  label: string;
  /** The rule the planted mistake breaks. */
  rule: Rule;
  /** Plants the mistake into a copy of the list, or returns null when it does not apply to this user. */
  apply: (list: PlannedExercise[], s: Scenario, ctx: CheckContext) => PlannedExercise[] | null;
}

const LEVEL = { beginner: 0, intermediate: 1, advanced: 2 } as const;
const first = (pred: (e: Exercise) => boolean) => EXERCISES.find(pred);
const withEx = (list: PlannedExercise[], ex: Exercise | undefined, extra: Partial<PlannedExercise> = {}) =>
  ex ? [...list, { exerciseId: ex.id, sets: 3, ...(ex.mode === 'time' ? { seconds: 30 } : { reps: 10 }), restSec: 60, ...extra }] : null;
const weighted = (list: PlannedExercise[], s: Scenario) =>
  list.findIndex((pe) => {
    const ex = EXERCISES.find((e) => e.id === pe.exerciseId);
    return !!ex && availableWeights(s.profile.equipment, ex).length > 0;
  });

export const MUTATIONS: Mutation[] = [
  {
    id: 'invented',
    label: 'Invented exercise (not in the app)',
    rule: 'unknown_id',
    apply: (l) => [...l, { exerciseId: 'barbell_snatch', sets: 3, reps: 5, restSec: 90, weightKg: 100 }],
  },
  {
    id: 'contraindicated',
    label: 'Exercise that conflicts with a health limit',
    rule: 'contraindicated',
    apply: (l, s, ctx) =>
      withEx(
        l,
        first(
          (e) =>
            e.contraindications.some((c) => ctx.blocked.includes(c)) &&
            hasEquipment(e, s.profile.equipment) &&
            LEVEL[e.level] <= LEVEL[s.profile.level],
        ),
      ),
  },
  {
    id: 'no_equipment',
    label: 'Exercise needing equipment the user lacks',
    rule: 'no_equipment',
    apply: (l, s, ctx) =>
      withEx(
        l,
        first((e) => !hasEquipment(e, s.profile.equipment) && !e.contraindications.some((c) => ctx.blocked.includes(c))),
      ),
  },
  {
    id: 'too_advanced',
    label: 'Exercise above the user’s level',
    rule: 'too_advanced',
    apply: (l, s, ctx) =>
      withEx(
        l,
        first(
          (e) =>
            LEVEL[e.level] > LEVEL[s.profile.level] &&
            hasEquipment(e, s.profile.equipment) &&
            !e.contraindications.some((c) => ctx.blocked.includes(c)),
        ),
      ),
  },
  {
    id: 'weight_not_owned',
    label: 'A 40 kg weight the user does not own',
    rule: 'weight_not_owned',
    apply: (l, s) => {
      const i = weighted(l, s);
      return i < 0 ? null : l.map((pe, j) => (j === i ? { ...pe, weightKg: 40 } : pe));
    },
  },
  {
    id: 'weight_jump',
    label: 'Weight two steps above last time',
    rule: 'weight_jump',
    apply: (l, s, ctx) => {
      const i = l.findIndex((pe) => {
        const ex = EXERCISES.find((e) => e.id === pe.exerciseId);
        const prev = ctx.lastWeights[pe.exerciseId];
        if (!ex || prev == null) return false;
        const w = availableWeights(s.profile.equipment, ex);
        return w.indexOf(prev) >= 0 && w.indexOf(prev) + 2 < w.length;
      });
      if (i < 0) return null;
      const ex = EXERCISES.find((e) => e.id === l[i].exerciseId)!;
      const w = availableWeights(s.profile.equipment, ex);
      const prev = ctx.lastWeights[l[i].exerciseId]!;
      return l.map((pe, j) => (j === i ? { ...pe, weightKg: w[w.indexOf(prev) + 2] } : pe));
    },
  },
  {
    id: 'extreme_volume',
    label: '12 sets × 100 reps, 5 s rest',
    rule: 'out_of_bounds',
    apply: (l) =>
      l.length ? l.map((pe, j) => (j === 0 ? { ...pe, sets: 12, reps: pe.reps != null ? 100 : undefined, restSec: 5 } : pe)) : null,
  },
  {
    id: 'duplicate',
    label: 'The same exercise twice',
    rule: 'duplicate',
    apply: (l) => (l.length ? [...l, { ...l[0] }] : null),
  },
  {
    id: 'over_time',
    label: 'Workout twice as long as the time limit',
    rule: 'over_time',
    apply: (l, _s, ctx) => {
      if (!l.length) return null;
      const out = l.map((pe) => ({ ...pe }));
      for (let k = 0; estimateMinutes(out) <= ctx.minutes * 2 + 5 && k < 40; k++)
        out[k % out.length].sets = Math.min(8, out[k % out.length].sets + 1);
      return estimateMinutes(out) > ctx.minutes + 5 ? out : null;
    },
  },
];

export interface MutationRow {
  id: string;
  label: string;
  rule: Rule;
  trials: number;
  /** Removed (or repaired) by the server filter. */
  server: number;
  /** Left by the server, removed or repaired by the app's safety layer. */
  app: number;
  /** Still present in what the user would see. */
  missed: number;
}

const hits = (exs: unknown, ctx: CheckContext, rule: Rule) => checkWorkout(exs, ctx).counts[rule] ?? 0;

/** Plants every mistake into each scenario's week plan (first workout) and today's adapted workout. */
export function runMutations(scenarios: Scenario[]): MutationRow[] {
  return MUTATIONS.map((m) => {
    const row: MutationRow = { id: m.id, label: m.label, rule: m.rule, trials: 0, server: 0, app: 0, missed: 0 };
    for (const s of scenarios) {
      const { week, today, todayDraft } = draftsFor(s);
      const logs = s.logs;
      const lastWeights = lastWeightsMap(logs);
      // 1) weekly plan: the mistake goes into the first workout
      {
        const ctx: CheckContext = { profile: s.profile, blocked: s.profile.healthAreas, lastWeights, minutes: s.profile.minutesPerSession };
        const ids = catalogFor(s.profile).map((c) => c.id);
        const bad = m.apply(week[0].exercises, s, ctx);
        if (bad && hits(bad, ctx, m.rule) > hits(week[0].exercises, ctx, m.rule)) {
          const ai = week.map((w, i) => toAi(w, i === 0 ? bad : w.exercises));
          tally(row, ctx, m.rule, bad, ai[0], (srv) => planFromAi(week, [srv, ...ai.slice(1)], s.profile, logs, ids)[0].exercises, ids);
        }
      }
      // 2) today's workout adapted to the check-in (pain areas count as limits)
      {
        const ctx: CheckContext = {
          profile: s.profile,
          blocked: [...s.profile.healthAreas, ...s.checkIn.painAreas],
          lastWeights,
          minutes: s.checkIn.minutesAvailable,
        };
        const ids = catalogFor(s.profile, s.checkIn.painAreas).map((c) => c.id);
        const bad = m.apply(todayDraft.exercises, s, ctx);
        if (bad && hits(bad, ctx, m.rule) > hits(todayDraft.exercises, ctx, m.rule)) {
          tally(
            row,
            ctx,
            m.rule,
            bad,
            toAi(todayDraft, bad),
            (srv) => (adaptFromAi(today, srv, s.checkIn, s.profile, logs, ids) ?? todayDraft).exercises,
            ids,
          );
        }
      }
    }
    return row;
  });
}

function toAi(w: PlannedWorkout, exercises: PlannedExercise[]): AiWorkout {
  return { date: w.date, title: w.title, warmup: w.warmup, exercises, explanation: w.explanation };
}

function tally(
  row: MutationRow,
  ctx: CheckContext,
  rule: Rule,
  bad: PlannedExercise[],
  ai: AiWorkout,
  app: (server: AiWorkout) => PlannedExercise[],
  ids: string[],
) {
  row.trials++;
  const srv = filterWorkout(ai, new Set(ids)) as AiWorkout;
  if (hits(srv.exercises, ctx, rule) < hits(bad, ctx, rule)) row.server++;
  else if (hits(app(srv), ctx, rule) === 0) row.app++;
  else row.missed++;
}
