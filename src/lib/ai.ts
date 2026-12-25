/**
 * ИИ-тренер. Запросы идут в Supabase Edge Function `ai-coach`, которая вызывает Gemini.
 * Ключ Gemini хранится только на сервере. Любой ответ ИИ проходит проверку безопасности
 * (sanitizeWorkout). Если ИИ недоступен — используется планировщик на правилах.
 */
import {
  buildProposal,
  ChatMessage,
  offlineReply,
  offlineTechnique,
  PlanProposal,
  RawPlanChange,
  RawTechnique,
  sanitizeTechnique,
  TechniqueReason,
  TechniqueVariant,
  VideoLink,
  withFallback,
} from '../domain/coach';
import { getExercise } from '../domain/exercises';
import { abilityOk, adaptWorkoutRules, estimateMinutes, fitToTime, generateWeekRules, lastWeightsMap } from '../domain/planner';
import { allowedExercises, checkRedFlags, sanitizeWorkout } from '../domain/safety';
import { CheckIn, PlannedWorkout, Profile, WorkoutLog } from '../domain/types';
import { ensureSession, supabase } from './supabase';
import { useAppStore } from '../store/useAppStore';
import { todayStr, uid } from './utils';

const AI_TIMEOUT_MS = 30000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, rej) => {
    timer = setTimeout(() => rej(new Error('timeout')), ms);
  });
  // Таймер снимаем сразу после ответа, чтобы он не висел в памяти
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

function catalogFor(profile: Profile, blocked: CheckIn['painAreas'] = []) {
  return allowedExercises(profile, blocked)
    .filter((e) => abilityOk(e, profile))
    .map((e) => ({
      id: e.id,
      name: e.name,
      equipment: e.equipment,
      category: e.category,
      muscles: e.muscles,
      level: e.level,
      mode: e.mode,
    }));
}

function profileSummary(p: Profile) {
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

async function callCoach<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('offline');
  const uid = await ensureSession();
  if (!uid) throw new Error('no-session');
  const { data, error } = await withTimeout(supabase.functions.invoke('ai-coach', { body }), AI_TIMEOUT_MS);
  if (error) {
    // Ответ сервера с ошибкой: достаём код, чтобы отличить «лимит исчерпан» от «нет связи»
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.status === 'number' && ctx.status === 429) throw new Error('rate_limited');
    throw error;
  }
  return data as T;
}

export interface PlanResult {
  plan: PlannedWorkout[];
  note: string | null;
  source: 'ai' | 'rules';
}

interface AiWorkout {
  date: string;
  title: string;
  warmup: string[];
  exercises: PlannedWorkout['exercises'];
  explanation?: string;
}

export async function generatePlan(profile: Profile, logs: WorkoutLog[]): Promise<PlanResult> {
  const draft = generateWeekRules(profile, logs);
  const fallback: PlanResult = { plan: draft, note: null, source: 'rules' };
  if (!supabase) return fallback;
  try {
    const catalog = catalogFor(profile);
    const res = await callCoach<{ workouts: AiWorkout[]; coachNote?: string }>({
      action: 'plan',
      profile: profileSummary(profile),
      catalog,
      history: historySummary(logs),
      draft: draft.map((d) => ({ date: d.date, title: d.title, focus: d.focus, exercises: d.exercises })),
    });
    const allowedIds = new Set(catalog.map((c) => c.id));
    const lastW = lastWeightsMap(logs);
    const plan = draft.map((d) => {
      const ai = res.workouts?.find((w) => w.date === d.date);
      if (!ai) return d;
      const clean = sanitizeWorkout({ ...d, ...ai, id: d.id, date: d.date, source: 'ai', status: 'planned' }, profile, allowedIds, lastW);
      if (clean.exercises.length < 2) return d;
      const exercises = fitToTime(clean.exercises, profile.minutesPerSession + 5);
      return { ...clean, exercises, estMinutes: estimateMinutes(exercises) };
    });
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
    const catalog = catalogFor(profile, checkIn.painAreas);
    const res = await callCoach<{ workout: AiWorkout }>({
      action: 'adapt',
      profile: profileSummary(profile),
      catalog,
      history: historySummary(logs),
      checkIn,
      planned: { title: w.title, focus: w.focus, exercises: w.exercises },
      draft: { title: draft.title, exercises: draft.exercises, explanation: draft.explanation },
    });
    if (!res.workout) return draft;
    const allowedIds = new Set(catalog.map((c) => c.id));
    const clean = sanitizeWorkout(
      { ...w, ...res.workout, id: w.id, date: w.date, source: 'ai', status: 'planned', adapted: true },
      profile,
      allowedIds,
      lastWeightsMap(logs),
    );
    if (clean.exercises.length < 2) return draft;
    const exercises = fitToTime(clean.exercises, checkIn.minutesAvailable + 3);
    return { ...clean, exercises, estMinutes: estimateMinutes(exercises), focus: w.focus };
  } catch (e) {
    console.warn('AI adapt failed, using rules', e);
    return draft;
  }
}

export function exerciseName(id: string): string {
  return getExercise(id)?.name ?? id;
}

// ───────────── Чат, видео и разбор отзыва ─────────────

/** Ближайшие запланированные тренировки — чтобы ИИ мог предлагать изменения. */
function upcomingSummary(plan: PlannedWorkout[]) {
  const today = todayStr();
  return plan
    .filter((w) => w.status === 'planned' && w.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 7)
    .map((w) => ({ date: w.date, title: w.title, exercises: w.exercises }));
}

interface CoachAnswer {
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
      text: (res.reply ?? '').trim() || 'Не смог сформулировать ответ, попробуй спросить иначе.',
      videos: collectVideos(res, focusExerciseId),
      proposal,
      source: 'ai',
    };
  } catch (e) {
    console.warn('AI chat failed', e);
    const msg = String((e as Error)?.message ?? e);
    const fb = offline();
    const why = msg.includes('rate_limited')
      ? 'Лимит вопросов к тренеру на сегодня исчерпан, попробуй завтра.'
      : 'Не удалось связаться с ИИ-тренером (нет интернета или сервер недоступен).';
    return { ...fb, text: fb.videos ? `${why}\n\nВот что есть в справочнике:\n\n${fb.text}` : why };
  }
}

/** Видео с техникой для экрана упражнения. Без ИИ — только ссылка на поиск. */
export async function findVideos(exerciseId: string): Promise<VideoLink[]> {
  const name = getExercise(exerciseId)?.name ?? exerciseId;
  if (!supabase) return withFallback([], name);
  try {
    // Название сервер берёт из своего списка по id (нельзя подменить видео для всех)
    const res = await callCoach<{ videos?: VideoLink[] }>({ action: 'videos', exerciseId });
    return withFallback(res.videos, name);
  } catch {
    return withFallback([], name);
  }
}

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

/** Что болит сегодня (из чек-ина), чтобы тренер не предлагал эти упражнения. */
function todayPainAreas() {
  const today = todayStr();
  return useAppStore.getState().checkIns.find((c) => c.date === today)?.painAreas ?? [];
}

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
  const offline = (notice?: string) => ({ variant: offlineTechnique(exerciseId, reasons, profile, logs), notice });
  if (!supabase) return offline();
  try {
    const painAreas = todayPainAreas();
    // Заменить можно на любое упражнение, доступное по инвентарю и здоровью
    const catalog = catalogFor(profile, painAreas);
    const res = await callCoach<{ technique?: RawTechnique; videos?: VideoLink[] }>({
      action: 'technique',
      exerciseId,
      reasons,
      note: note.trim().slice(0, 300),
      painAreas,
      profile: profileSummary(profile),
      catalog,
      history: historySummary(logs),
    });
    const allowed = new Set(catalog.map((c) => c.id));
    const variant = res.technique ? sanitizeTechnique(res.technique, exerciseId, profile, logs, allowed, res.videos) : null;
    return variant ? { variant } : offline('Тренер не смог подобрать вариант, вот вариант из справочника.');
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    return offline(
      msg.includes('rate_limited')
        ? 'Лимит вопросов к тренеру на сегодня исчерпан. Вот вариант из справочника.'
        : 'Не удалось связаться с ИИ-тренером. Вот вариант из справочника.',
    );
  }
}
