/** Coach chat. Proposed plan changes are applied only after the user presses «Применить». */
import { buildProposal, ChatMessage, offlineReply, PlanProposal, RawPlanChange, VideoLink, withFallback } from '../../domain/coach';
import { getExercise } from '../../domain/exercises';
import { catalogFor, historySummary, profileSummary } from '../../domain/aiPayload';
import { PlannedWorkout, Profile, WorkoutLog } from '../../domain/types';
import { t } from '../../i18n/core';
import { supabase } from '../supabase';
import { todayStr, uid } from '../utils';
import { callCoach, failureKind } from './client';
import { todayPainAreas, upcomingSummary } from './shared';

export interface CoachAnswer {
  reply?: string;
  message?: string;
  videos?: { exerciseId?: string; name?: string; items?: VideoLink[] }[];
  changes?: RawPlanChange[];
  changeSummary?: string;
}

export interface ChatResult {
  text: string;
  videos?: VideoLink[];
  proposal: PlanProposal | null;
  source: 'ai' | 'offline';
}

/** Видео к ответу: найденные ролики + ссылка на поиск YouTube для каждого упражнения. */
function collectVideos(res: CoachAnswer, focusExerciseId?: string): VideoLink[] | undefined {
  const groups = res.videos ?? [];
  if (focusExerciseId && !groups.some((g) => g.exerciseId === focusExerciseId)) {
    groups.unshift({ exerciseId: focusExerciseId, items: [] });
  }
  const out: VideoLink[] = [];
  for (const g of groups.slice(0, 2)) {
    const name = (g.exerciseId && getExercise(g.exerciseId)?.name) || g.name;
    if (name) out.push(...withFallback(g.items, name));
  }
  return out.length ? out : undefined;
}

const FAILURE_TEXT = { limit: 'ai.limit', busy: 'ai.busy', offline: 'ai.noConnection' } as const;

/**
 * Сообщение ИИ-тренеру. focusExerciseId — если пользователь выбрал упражнение кнопкой
 * «Как делать упражнение?»: тогда видео по нему придут обязательно.
 */
export async function sendChat(
  history: ChatMessage[],
  text: string,
  profile: Profile,
  logs: WorkoutLog[],
  plan: PlannedWorkout[],
  focusExerciseId?: string,
): Promise<ChatResult> {
  const offline = (): ChatResult => ({ ...offlineReply(text, focusExerciseId), proposal: null, source: 'offline' });
  if (!supabase) return offline();
  try {
    const messages = [...history.slice(-20), { role: 'user' as const, text }].map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
    const res = await callCoach<CoachAnswer>({
      action: 'chat',
      today: todayStr(),
      messages,
      focusExerciseId: focusExerciseId ?? null,
      profile: profileSummary(profile),
      catalog: catalogFor(profile),
      history: historySummary(logs),
      upcoming: upcomingSummary(plan),
    });
    const proposal = buildProposal(res.changes, res.changeSummary, plan, profile, logs, todayStr(), uid(), { painAreas: todayPainAreas() });
    return {
      text: (res.reply ?? '').trim() || t('ai.emptyReply'),
      videos: collectVideos(res, focusExerciseId),
      proposal,
      source: 'ai',
    };
  } catch (e) {
    console.warn('AI chat failed', e);
    const fb = offline();
    const why = t(FAILURE_TEXT[failureKind(e)]);
    return { ...fb, text: fb.videos ? `${why}\n\n${t('ai.fromReference')}\n\n${fb.text}` : why };
  }
}
