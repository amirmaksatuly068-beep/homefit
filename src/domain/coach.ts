/**
 * ИИ-тренер: чистая логика без сети (легко тестировать).
 * - типы сообщений чата, видео и предложений по изменению плана;
 * - проверка предложений ИИ (через sanitizeWorkout) и их применение к плану;
 * - запасные ответы, когда ИИ не подключён.
 */
import { t } from '../i18n/core';
import { EXERCISES, getExercise } from './exercises';
import { abilityOk, basePrescription, estimateMinutes, fitToTime, lastWeightsMap } from './planner';
import { allowedExercises, availableWeights, sanitizeExercises, sanitizeWorkout, snapWeight } from './safety';
import { Exercise, HealthArea, PlannedExercise, PlannedWorkout, Profile, WorkoutLog } from './types';

export interface VideoLink {
  title: string;
  url: string;
  channel?: string;
  /** true — ссылка на поиск YouTube (запасной вариант), а не конкретное видео. */
  isSearch?: boolean;
}

export interface ProposalChange {
  workoutId: string;
  date: string;
  title: string;
  reason: string;
  before: PlannedExercise[];
  after: PlannedExercise[];
}

/** stale — план успел измениться, предложение устарело и применить его нельзя. */
export type ProposalStatus = 'pending' | 'applied' | 'dismissed' | 'stale';

export interface PlanProposal {
  id: string;
  summary: string;
  changes: ProposalChange[];
  status: ProposalStatus;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'coach';
  text: string;
  at: string;
  videos?: VideoLink[];
  /** id предложения из store.proposals */
  proposalId?: string;
}

/** Изменение плана в том виде, как его возвращает ИИ (ещё не проверено). */
export interface RawPlanChange {
  date?: string;
  title?: string;
  reason?: string;
  exercises?: Partial<PlannedExercise>[];
}

// ───────────── Видео ─────────────

export function youtubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export function techniqueQuery(exerciseName: string): string {
  return t('video.query', { name: exerciseName });
}

/** Ссылка на поиск YouTube — работает всегда, даже без ключей. */
export function fallbackVideo(exerciseName: string): VideoLink {
  return { title: t('video.find', { name: exerciseName }), url: youtubeSearchUrl(techniqueQuery(exerciseName)), isSearch: true };
}

/** Добавляет к найденным видео ссылку на поиск (или делает её единственной, если видео нет). */
export function withFallback(videos: VideoLink[] | undefined, exerciseName: string): VideoLink[] {
  const list = (videos ?? []).filter((v) => v && typeof v.url === 'string' && /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(v.url));
  return [...list.slice(0, 3), fallbackVideo(exerciseName)];
}

// ───────────── Поиск упражнения по тексту ─────────────

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Частые слова вопросов, которые не относятся к названию упражнения (по началу слова). */
const STOP_PREFIXES = [
  'как',
  'что',
  'для',
  'при',
  'это',
  'мне',
  'мой',
  'моя',
  'мое',
  'план',
  'трен',
  'дела',
  'стои',
  'меня',
  'мож',
  'нужн',
  'посл',
  'поче',
  'когд',
  'скол',
  'очен',
  'боли',
  'боль',
  'хоч',
  'помо',
  'расс',
  'пока',
  'прав',
  'техн',
  'упраж',
  'выпол',
  'сдел',
  'сегод',
  'завт',
  'вчер',
  'неде',
  'тяжел',
  'легк',
  'побал',
  // английские
  'what',
  'when',
  'with',
  'should',
  'could',
  'would',
  'make',
  'show',
  'please',
  'plan',
  'train',
  'workout',
  'exerc',
  'techn',
  'form',
  'prop',
  'correct',
  'today',
  'tomorrow',
  'week',
  'hard',
  'easy',
  'hurt',
  'pain',
  'help',
];

const isStop = (w: string) => STOP_PREFIXES.some((p) => w.startsWith(p));

/** Слова совпадают, если у них общее начало (окончания разные: «гирей» и «гиря»). */
function wordsMatch(a: string, b: string): boolean {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n >= Math.max(3, Math.min(a.length, b.length) - 2);
}

/** Находит упражнение из каталога, о котором спрашивает пользователь. */
export function matchExercise(text: string): Exercise | undefined {
  const words = normalize(text)
    .split(' ')
    .filter((w) => w.length >= 4 && !isStop(w));
  if (!words.length) return undefined;
  let best: { id: string; score: number } | undefined;
  // ищем по названиям на обоих языках: вопрос может быть на любом
  for (const ex of [...EXERCISES, ...EXERCISES.map((e) => getExercise(e.id, 'en')!)]) {
    const nameWords = normalize(ex.name)
      .split(' ')
      .filter((w) => w.length >= 3);
    if (!nameWords.length) continue;
    const hits = nameWords.filter((nw) => words.some((w) => wordsMatch(w, nw))).length;
    // доля совпавших слов названия; при равенстве — более длинное название (точнее)
    const score = hits / nameWords.length + hits * 0.01;
    if (hits && (!best || score > best.score)) best = { id: ex.id, score };
  }
  return best && best.score >= 0.5 ? getExercise(best.id) : undefined;
}

// ───────────── Описание изменений ─────────────

export function prescriptionShort(pe: Partial<PlannedExercise>): string {
  const body = pe.seconds != null ? `${pe.sets}×${pe.seconds} ${t('common.sec')}` : `${pe.sets}×${pe.reps ?? '?'}`;
  return pe.weightKg != null ? `${body}, ${pe.weightKg} ${t('common.kg')}` : body;
}

/** Человеческое описание разницы «было → стало» по одной тренировке. */
export function describeChange(before: PlannedExercise[], after: PlannedExercise[]): string[] {
  const lines: string[] = [];
  const name = (id: string) => getExercise(id)?.name ?? id;
  for (const a of after) {
    const b = before.find((x) => x.exerciseId === a.exerciseId);
    if (!b) lines.push(`+ ${name(a.exerciseId)}: ${prescriptionShort(a)}`);
    else if (prescriptionShort(a) !== prescriptionShort(b))
      lines.push(`${name(a.exerciseId)}: ${prescriptionShort(b)} → ${prescriptionShort(a)}`);
  }
  for (const b of before) if (!after.some((a) => a.exerciseId === b.exerciseId)) lines.push(`− ${name(b.exerciseId)}`);
  return lines;
}

const sameExercises = (a: PlannedExercise[], b: PlannedExercise[]) =>
  a.length === b.length && a.every((x, i) => x.exerciseId === b[i].exerciseId && prescriptionShort(x) === prescriptionShort(b[i]));

// ───────────── Проверка предложения ИИ ─────────────

/**
 * Превращает «сырые» изменения от ИИ в безопасное предложение:
 * - только будущие запланированные тренировки (не сегодняшнюю начатую и не прошедшие);
 * - упражнения/веса/пределы проверяет sanitizeWorkout (как для плана от ИИ);
 * - тренировка не длиннее, чем пользователь указал в анкете;
 * - изменения, которые ничего не меняют, отбрасываются.
 * Возвращает null, если менять нечего.
 */
export interface ProposalOptions {
  /** Что болит сегодня (из чек-ина) — такие упражнения не предлагаем. */
  painAreas?: HealthArea[];
  /** Менять только тренировки ПОСЛЕ этой даты (например, после только что завершённой). */
  afterDate?: string;
}

export function buildProposal(
  raw: RawPlanChange[] | undefined,
  summary: string | undefined,
  plan: PlannedWorkout[],
  profile: Profile,
  logs: WorkoutLog[],
  today: string,
  id: string,
  opts: ProposalOptions = {},
): PlanProposal | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const allowedIds = new Set(
    allowedExercises(profile, opts.painAreas ?? [])
      .filter((e) => abilityOk(e, profile))
      .map((e) => e.id),
  );
  const lastW = lastWeightsMap(logs);
  const changes: ProposalChange[] = [];
  for (const r of raw.slice(0, 7)) {
    const w = plan.find((p) => p.date === r?.date && p.status === 'planned');
    if (!w || w.date < today || changes.some((c) => c.workoutId === w.id)) continue;
    if (opts.afterDate && w.date <= opts.afterDate) continue;
    // Свою тренировку пользователь собрал сам — тренер её не меняет
    if (w.source === 'custom') continue;
    // Сегодняшняя тренировка уже подстроена под самочувствие — не трогаем
    if (w.date === today && w.adapted) continue;
    const exercises = (Array.isArray(r.exercises) ? r.exercises : []) as PlannedExercise[];
    const clean = sanitizeWorkout({ ...w, exercises }, profile, allowedIds, lastW);
    let after = clean.exercises;
    if (after.length < 2) continue;
    const limit = profile.minutesPerSession + 5;
    if (estimateMinutes(after) > limit) after = fitToTime(after, limit);
    if (sameExercises(after, w.exercises)) continue;
    changes.push({
      workoutId: w.id,
      date: w.date,
      title: w.title,
      reason: String(r.reason ?? '').slice(0, 300),
      before: w.exercises,
      after,
    });
  }
  if (!changes.length) return null;
  return {
    id,
    summary: String(summary ?? '').slice(0, 400) || t('proposal.defaultSummary'),
    changes,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
}

/** Предложение ещё можно применить: каждая тренировка в плане такая же, как в «было». */
export function isProposalFresh(plan: PlannedWorkout[], proposal: PlanProposal): boolean {
  return proposal.changes.every((c) => {
    const w = plan.find((x) => x.id === c.workoutId);
    return !!w && w.status === 'planned' && sameExercises(w.exercises, c.before);
  });
}

/**
 * Применяет одобренное предложение к плану. Тренировку, которая изменилась после
 * создания предложения (или уже выполнена), не трогает — чтобы не затереть новые изменения.
 */
export function applyProposalToPlan(plan: PlannedWorkout[], proposal: PlanProposal): PlannedWorkout[] {
  return plan.map((w) => {
    const ch = proposal.changes.find((c) => c.workoutId === w.id);
    if (!ch || w.status !== 'planned' || !sameExercises(w.exercises, ch.before)) return w;
    return {
      ...w,
      exercises: ch.after,
      estMinutes: estimateMinutes(ch.after),
      source: 'ai' as const,
      adapted: true,
      explanation: ch.reason || w.explanation,
    };
  });
}

// ───────────── Без ИИ ─────────────

/** Ответ, когда ИИ не подключён: техника из каталога + ссылка на видео. */
export function offlineReply(text: string, focusExerciseId?: string): { text: string; videos?: VideoLink[] } {
  const ex = (focusExerciseId && getExercise(focusExerciseId)) || matchExercise(text);
  if (ex) {
    const steps = ex.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
    const tips = ex.tips?.length ? `\n\n${t('offline.tips')}\n${ex.tips.map((tip) => `• ${tip}`).join('\n')}` : '';
    return {
      text: `${ex.name}\n\n${ex.description}\n\n${t('offline.technique')}\n${steps}${tips}`,
      videos: [fallbackVideo(ex.name)],
    };
  }
  return {
    text: t('offline.noAi'),
  };
}

// ───────────── Техника «под меня» ─────────────

export type TechniqueReason = 'heavy' | 'range' | 'pain' | 'no_equipment' | 'space' | 'harder';

/** Причины для «Подстроить под меня»; подпись — t(`tech.reason.${id}`). */
export const TECHNIQUE_REASONS: TechniqueReason[] = ['heavy', 'range', 'pain', 'no_equipment', 'space', 'harder'];

/** Заметка «Мой вариант: …» у упражнения в тренировке. */
export function variantNote(name: string): string {
  return t('tech.myVariantNote', { name }).slice(0, 200);
}

/** Заметка — это личный вариант (на любом языке, в том числе сохранённая до смены языка). */
export function isVariantNote(note: string | undefined): boolean {
  return (
    !!note && (note.startsWith(t('tech.myVariantNote', { name: '' }, 'ru')) || note.startsWith(t('tech.myVariantNote', { name: '' }, 'en')))
  );
}

/** Личный вариант упражнения, подобранный под пользователя. */
export interface TechniqueVariant {
  /** Упражнение, для которого подбирали вариант. */
  exerciseId: string;
  variantName: string;
  why: string;
  setup: string;
  amplitude: string;
  steps: string[];
  cues: string[];
  safety: string;
  /** Если вариант — другое упражнение из каталога. */
  swapExerciseId?: string;
  /** Подходы/повторы/вес для варианта (exerciseId = swapExerciseId или исходное). */
  prescription: PlannedExercise;
  videos?: VideoLink[];
  source: 'ai' | 'offline';
  createdAt: string;
}

/** Ответ ИИ до проверки. */
export interface RawTechnique {
  variantName?: string;
  why?: string;
  setup?: string;
  amplitude?: string;
  steps?: string[];
  cues?: string[];
  safety?: string;
  swapExerciseId?: string | null;
  prescription?: Partial<PlannedExercise> | null;
}

const str = (v: unknown, max: number) =>
  String(v ?? '')
    .trim()
    .slice(0, max);
const strList = (v: unknown, n: number, max: number) =>
  (Array.isArray(v) ? v : [])
    .map((s) => str(s, max))
    .filter(Boolean)
    .slice(0, n);

export function variantVideoSearch(name: string): VideoLink {
  return { title: t('video.find', { name }), url: youtubeSearchUrl(t('video.queryShort', { name })), isSearch: true };
}

/**
 * Проверяет ответ ИИ: замена — только на упражнение из разрешённых, дозировка — через
 * sanitizeExercises (веса из инвентаря, разумные пределы, вес не прыгает больше чем на ступень).
 */
export function sanitizeTechnique(
  raw: RawTechnique,
  exerciseId: string,
  profile: Profile,
  logs: WorkoutLog[],
  allowedSwapIds: Set<string>,
  videos?: VideoLink[],
): TechniqueVariant | null {
  const ex = getExercise(exerciseId);
  if (!ex || !raw) return null;
  const swapId =
    raw.swapExerciseId && raw.swapExerciseId !== exerciseId && allowedSwapIds.has(raw.swapExerciseId) && getExercise(raw.swapExerciseId)
      ? raw.swapExerciseId
      : undefined;
  const target = getExercise(swapId ?? exerciseId)!;
  const p = raw.prescription ?? {};
  const [clean] = sanitizeExercises(
    [{ ...basePrescription(target, profile), ...stripNulls(p), exerciseId: target.id } as PlannedExercise],
    profile,
    new Set([target.id]),
    lastWeightsMap(logs),
  );
  const variantName = str(raw.variantName, 80) || (swapId ? target.name : t('tech.myVariantName', { name: ex.name }));
  const steps = strList(raw.steps, 8, 220);
  return {
    exerciseId,
    variantName,
    why: str(raw.why, 400),
    setup: str(raw.setup, 300),
    amplitude: str(raw.amplitude, 300),
    steps: steps.length ? steps : target.steps,
    cues: strList(raw.cues, 6, 160),
    safety: str(raw.safety, 300) || t('tech.safety'),
    swapExerciseId: swapId,
    prescription: { ...(clean ?? basePrescription(target, profile)), note: variantNote(variantName) },
    videos: withFallbackFor(videos, variantName),
    source: 'ai',
    createdAt: new Date().toISOString(),
  };
}

function stripNulls<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as Partial<T>;
}

function withFallbackFor(videos: VideoLink[] | undefined, name: string): VideoLink[] {
  const list = (videos ?? []).filter((v) => v && typeof v.url === 'string' && /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(v.url));
  return [...list.slice(0, 3), variantVideoSearch(name)];
}

/**
 * Вариант по правилам — когда ИИ не подключён или недоступен.
 * Замена берётся только из разрешённых упражнений: есть инвентарь, нет противопоказаний (с учётом сегодняшней боли),
 * подходит по уровню и тесту. Иначе остаётся то же упражнение, но легче.
 */
export function offlineTechnique(
  exerciseId: string,
  reasons: TechniqueReason[],
  profile: Profile,
  logs: WorkoutLog[],
  painAreas: HealthArea[] = [],
): TechniqueVariant | null {
  const ex = getExercise(exerciseId);
  if (!ex) return null;
  const rs: TechniqueReason[] = reasons.length ? reasons : ['range'];
  const allowed = new Set(
    allowedExercises(profile, painAreas)
      .filter((e) => abilityOk(e, profile))
      .map((e) => e.id),
  );
  const step = (e: Exercise | undefined) => {
    const next = rs.includes('harder') ? e?.harder : e?.easier;
    return next ? getExercise(next) : undefined;
  };
  // Идём по цепочке упрощений (или усложнений), пока не найдём разрешённое упражнение
  let swap = step(ex);
  for (let i = 0; swap && !allowed.has(swap.id) && i < 5; i++) swap = step(swap);
  if (swap && (!allowed.has(swap.id) || swap.id === ex.id)) swap = undefined;
  const target = swap ?? ex;
  const base = basePrescription(target, profile);
  const pe: PlannedExercise = { ...base };
  const weights = availableWeights(profile.equipment, target);
  const lastW = lastWeightsMap(logs)[target.id];
  if (rs.includes('heavy') && weights.length) {
    const cur = snapWeight(lastW ?? base.weightKg, weights)!;
    const idx = weights.indexOf(cur);
    pe.weightKg = weights[Math.max(0, idx - 1)];
  }
  if (!rs.includes('harder')) pe.sets = Math.max(2, base.sets - 1);
  const variantName = rs.includes('harder')
    ? swap
      ? swap.name
      : t('tech.slowTempo', { name: ex.name })
    : swap
      ? t('tech.easierThan', { swap: swap.name, name: ex.name })
      : t('tech.lighter', { name: ex.name });
  const [clean] = sanitizeExercises([pe], profile, new Set([target.id]), lastWeightsMap(logs));
  return {
    exerciseId,
    variantName,
    why: rs.includes('harder') ? t('tech.whyHarder') : t('tech.whyEasier'),
    setup: rs.includes('harder') ? '' : t(`tech.setup.${target.category}`),
    amplitude: rs.includes('range') || rs.includes('pain') ? t('tech.tip.range') : '',
    steps: [...rs.map((r) => t(`tech.tip.${r}`)), ...target.steps.slice(0, 4)],
    cues: target.tips?.slice(0, 3) ?? [],
    safety: rs.includes('pain') ? t('tech.safetyPain') : t('tech.safety'),
    swapExerciseId: swap?.id,
    prescription: { ...(clean ?? pe), note: variantNote(variantName) },
    videos: [variantVideoSearch(swap ? swap.name : t('tech.lighterQuery', { name: ex.name }))],
    source: 'offline',
    createdAt: new Date().toISOString(),
  };
}

/** Заменяет упражнение в тренировке на личный вариант (если упражнение там есть). */
export function swapInExercises(list: PlannedExercise[], fromId: string, v: TechniqueVariant): PlannedExercise[] {
  if (!list.some((pe) => pe.exerciseId === fromId)) return list;
  const toId = v.prescription.exerciseId;
  return list
    .map((pe) => (pe.exerciseId === fromId ? { ...v.prescription } : pe))
    .filter((pe, i, arr) => arr.findIndex((x) => x.exerciseId === pe.exerciseId) === i || pe.exerciseId !== toId);
}
