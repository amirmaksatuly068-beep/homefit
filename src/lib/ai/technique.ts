/** «Подстроить под меня»: a personal variant of one exercise. */
import { offlineTechnique, RawTechnique, sanitizeTechnique, TechniqueReason, TechniqueVariant, VideoLink } from '../../domain/coach';
import { techniqueRequest } from '../../domain/aiPayload';
import { Profile, WorkoutLog } from '../../domain/types';
import { t } from '../../i18n/core';
import { supabase } from '../supabase';
import { callCoach, failureKind } from './client';
import { todayPainAreas } from './shared';

const FAILURE_NOTICE = { limit: 'ai.techLimit', busy: 'ai.techBusy', offline: 'ai.techNoConnection' } as const;

/**
 * Подстроить технику под человека: облегчённый (или усложнённый) вариант упражнения.
 * Без ИИ — вариант по правилам из справочника.
 */
export async function adaptTechnique(
  exerciseId: string,
  reasons: TechniqueReason[],
  note: string,
  profile: Profile,
  logs: WorkoutLog[],
): Promise<{ variant: TechniqueVariant | null; notice?: string }> {
  const offline = (notice?: string) => ({ variant: offlineTechnique(exerciseId, reasons, profile, logs, todayPainAreas()), notice });
  if (!supabase) return offline();
  try {
    const req = techniqueRequest(exerciseId, reasons, note, todayPainAreas(), profile, logs);
    const res = await callCoach<{ technique?: RawTechnique; videos?: VideoLink[] }>(req);
    const allowed = new Set(req.catalog.map((c) => c.id));
    const variant = res.technique ? sanitizeTechnique(res.technique, exerciseId, profile, logs, allowed, res.videos) : null;
    return variant ? { variant } : offline(t('ai.techFailed'));
  } catch (e) {
    return offline(t(FAILURE_NOTICE[failureKind(e)]));
  }
}
