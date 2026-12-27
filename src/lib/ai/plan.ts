/** Weekly plan and today's adaptation. Any failure → the rule-based plan, so the user always gets a workout. */
import { adaptWorkoutRules, generateWeekRules } from '../../domain/planner';
import { checkRedFlags } from '../../domain/safety';
import { CheckIn, PlannedWorkout, Profile, WorkoutLog } from '../../domain/types';
import { adaptFromAi, adaptRequest, AiWorkout, planFromAi, planRequest } from '../../domain/aiPayload';
import { supabase } from '../supabase';
import { callCoach } from './client';

export interface PlanResult {
  plan: PlannedWorkout[];
  note: string | null;
  source: 'ai' | 'rules';
}

export async function generatePlan(profile: Profile, logs: WorkoutLog[]): Promise<PlanResult> {
  const draft = generateWeekRules(profile, logs);
  const fallback: PlanResult = { plan: draft, note: null, source: 'rules' };
  if (!supabase) return fallback;
  try {
    const req = planRequest(profile, logs, draft);
    const res = await callCoach<{ workouts: AiWorkout[]; coachNote?: string }>(req);
    const plan = planFromAi(
      draft,
      res.workouts,
      profile,
      logs,
      req.catalog.map((c) => c.id),
    );
    return { plan, note: res.coachNote?.slice(0, 600) ?? null, source: 'ai' };
  } catch (e) {
    console.warn('AI plan failed, using rules', e);
    return fallback;
  }
}

export async function adaptWorkout(w: PlannedWorkout, checkIn: CheckIn, profile: Profile, logs: WorkoutLog[]): Promise<PlannedWorkout> {
  const draft = adaptWorkoutRules(w, checkIn, profile);
  if (!supabase || checkRedFlags(checkIn).stop) return draft;
  try {
    const req = adaptRequest(w, draft, checkIn, profile, logs);
    const res = await callCoach<{ workout: AiWorkout }>(req);
    return (
      adaptFromAi(
        w,
        res.workout,
        checkIn,
        profile,
        logs,
        req.catalog.map((c) => c.id),
      ) ?? draft
    );
  } catch (e) {
    console.warn('AI adapt failed, using rules', e);
    return draft;
  }
}
