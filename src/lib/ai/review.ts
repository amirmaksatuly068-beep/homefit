/** After a workout: the coach reviews the feedback and proposes changes (applied only after confirmation). */
import { buildProposal, PlanProposal } from '../../domain/coach';
import { catalogFor, historySummary, profileSummary } from '../../domain/aiPayload';
import { PlannedWorkout, Profile, WorkoutLog } from '../../domain/types';
import { supabase } from '../supabase';
import { todayStr, uid } from '../utils';
import type { CoachAnswer } from './chat';
import { callCoach } from './client';
import { todayPainAreas, upcomingSummary } from './shared';

/**
 * После тренировки: ИИ разбирает отзыв и предлагает изменения на следующие дни.
 * Предложение применяется только после подтверждения пользователем.
 */
export async function reviewWorkout(
  log: WorkoutLog,
  profile: Profile,
  logs: WorkoutLog[],
  plan: PlannedWorkout[],
): Promise<{ message: string; proposal: PlanProposal | null } | null> {
  if (!supabase) return null;
  const upcoming = upcomingSummary(plan).filter((w) => w.date > log.date);
  if (!upcoming.length) return null;
  try {
    const res = await callCoach<CoachAnswer>({
      action: 'review',
      today: todayStr(),
      profile: profileSummary(profile),
      catalog: catalogFor(profile),
      workout: historySummary([log], 1)[0],
      history: historySummary(logs.filter((l) => l.id !== log.id)),
      upcoming,
    });
    const proposal = buildProposal(res.changes, res.changeSummary, plan, profile, logs, todayStr(), uid(), {
      painAreas: todayPainAreas(),
      afterDate: log.date,
    });
    const message = (res.message ?? '').trim();
    return message || proposal ? { message, proposal } : null;
  } catch (e) {
    console.warn('AI review failed', e);
    return null;
  }
}
