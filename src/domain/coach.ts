/**
 * ИИ-тренер: чистая логика без сети (легко тестировать).
 * - типы сообщений чата, видео и предложений по изменению плана;
 * - проверка предложений ИИ (через sanitizeWorkout) и их применение к плану;
 * - запасные ответы, когда ИИ не подключён.
 */
import { EXERCISES, getExercise } from './exercises';
import { abilityOk, basePrescription, estimateMinutes, fitToTime, lastWeightsMap } from './planner';
import { allowedExercises, availableWeights, hasEquipment, sanitizeExercises, sanitizeWorkout, snapWeight } from './safety';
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
  return `${exerciseName} техника выполнения`;
}

/** Ссылка на поиск YouTube — работает всегда, даже без ключей. */
export function fallbackVideo(exerciseName: string): VideoLink {
  return { title: `Найти видео на YouTube: «${exerciseName}»`, url: youtubeSearchUrl(techniqueQuery(exerciseName)), isSearch: true };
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
  let best: { ex: Exercise; score: number } | undefined;
  for (const ex of EXERCISES) {
    const nameWords = normalize(ex.name)
      .split(' ')
      .filter((w) => w.length >= 3);
    if (!nameWords.length) continue;
    const hits = nameWords.filter((nw) => words.some((w) => wordsMatch(w, nw))).length;
    // доля совпавших слов названия; при равенстве — более длинное название (точнее)
    const score = hits / nameWords.length + hits * 0.01;
    if (hits && (!best || score > best.score)) best = { ex, score };
  }
  return best && best.score >= 0.5 ? best.ex : undefined;
}

// ───────────── Описание изменений ─────────────

export function prescriptionShort(pe: Partial<PlannedExercise>): string {
  const body = pe.seconds != null ? `${pe.sets}×${pe.seconds} с` : `${pe.sets}×${pe.reps ?? '?'}`;
  return pe.weightKg != null ? `${body}, ${pe.weightKg} кг` : body;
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
    summary: String(summary ?? '').slice(0, 400) || 'Тренер предлагает скорректировать ближайшие тренировки.',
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
    const tips = ex.tips?.length ? `\n\nСоветы:\n${ex.tips.map((t) => `• ${t}`).join('\n')}` : '';
    return {
      text: `${ex.name}\n\n${ex.description}\n\nТехника:\n${steps}${tips}`,
      videos: [fallbackVideo(ex.name)],
    };
  }
  return {
    text:
      'Сейчас ИИ-тренер не подключён, поэтому я умею только показывать технику упражнений. ' +
      'Нажми «Как делать упражнение?» и выбери упражнение из списка. Чтобы тренер отвечал на любые вопросы, его нужно подключить через «Пульт HomeFit».',
  };
}

// ───────────── Техника «под меня» ─────────────

export type TechniqueReason = 'heavy' | 'range' | 'pain' | 'no_equipment' | 'space' | 'harder';

export const TECHNIQUE_REASONS: { id: TechniqueReason; label: string }[] = [
  { id: 'heavy', label: '🏋️ Тяжёлый вес' },
  { id: 'range', label: '📐 Не хватает сил на полную амплитуду' },
  { id: 'pain', label: '🤕 Больно или неудобно' },
  { id: 'no_equipment', label: '🧰 Нет нужного инвентаря' },
  { id: 'space', label: '🏠 Мало места' },
  { id: 'harder', label: '💪 Хочу сложнее' },
];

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
  return { title: `Найти видео на YouTube: «${name}»`, url: youtubeSearchUrl(`${name} техника`), isSearch: true };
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
  const variantName = str(raw.variantName, 80) || (swapId ? target.name : `${ex.name}: мой вариант`);
  const steps = strList(raw.steps, 8, 220);
  return {
    exerciseId,
    variantName,
    why: str(raw.why, 400),
    setup: str(raw.setup, 300),
    amplitude: str(raw.amplitude, 300),
    steps: steps.length ? steps : target.steps,
    cues: strList(raw.cues, 6, 160),
    safety: str(raw.safety, 300) || 'Если появляется острая боль — остановись.',
    swapExerciseId: swapId,
    prescription: { ...(clean ?? basePrescription(target, profile)), note: `Мой вариант: ${variantName}`.slice(0, 200) },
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

const HOME_SETUP: Record<Exercise['category'], string> = {
  push: 'Упор в диван или стол: руки на край, тело прямое. Чем выше опора, тем легче.',
  legs: 'Присед на диван или стул: медленно садись и вставай, не плюхаясь.',
  pull: 'Тяга под столом (австралийские подтягивания) или тяга полотенца, зацепленного за ручку закрытой двери.',
  core: 'Колени согнуты, стопы на полу, поясница прижата к полу.',
  full: 'Сначала отработай движение без веса: наклон с палкой вдоль спины, затем ягодичный мост с плечами на диване.',
  skill: 'Разбей элемент на части: висы, негативы и удержания вместо полного движения.',
};

const REASON_TIP: Record<TechniqueReason, string> = {
  heavy: 'Возьми вес на ступень легче (или без веса), пока техника не станет уверенной.',
  range:
    'Работай в неполной амплитуде: опускайся только до середины, где ещё контролируешь движение. Каждую неделю добавляй немного глубины.',
  pain: 'Двигайся только в безболезненной амплитуде и медленно (3 секунды вниз).',
  no_equipment: 'Замени снаряд подручным: рюкзак с книгами или бутылки с водой вместо гири и гантели, диван или стул — как опора.',
  space: 'Делай упражнение на месте, без шагов и прыжков.',
  harder: 'Двигайся медленнее (3–4 секунды вниз) и добавь паузу внизу.',
};

/** Вариант по правилам — когда ИИ не подключён или недоступен. */
export function offlineTechnique(
  exerciseId: string,
  reasons: TechniqueReason[],
  profile: Profile,
  logs: WorkoutLog[],
): TechniqueVariant | null {
  const ex = getExercise(exerciseId);
  if (!ex) return null;
  const rs: TechniqueReason[] = reasons.length ? reasons : ['range'];
  let swap: Exercise | undefined;
  if (rs.includes('harder')) swap = ex.harder ? getExercise(ex.harder) : undefined;
  else {
    swap = ex.easier ? getExercise(ex.easier) : undefined;
    // нет инвентаря — идём по цепочке упрощений, пока не найдём доступное
    for (let i = 0; rs.includes('no_equipment') && swap && !hasEquipment(swap, profile.equipment) && i < 5; i++) {
      swap = swap.easier ? getExercise(swap.easier) : undefined;
    }
    if (swap && rs.includes('no_equipment') && !hasEquipment(swap, profile.equipment)) swap = undefined;
  }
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
      : `${ex.name}: медленный темп`
    : swap
      ? `${swap.name} (легче, чем «${ex.name}»)`
      : `${ex.name}: облегчённый вариант`;
  const [clean] = sanitizeExercises([pe], profile, new Set([target.id]), lastWeightsMap(logs));
  return {
    exerciseId,
    variantName,
    why: rs.includes('harder')
      ? 'Следующий шаг прогрессии из каталога.'
      : 'Облегчённый вариант из справочника. Когда сделаешь все подходы легко — возвращайся к основному упражнению.',
    setup: rs.includes('harder') ? '' : HOME_SETUP[target.category],
    amplitude: rs.includes('range') || rs.includes('pain') ? REASON_TIP.range : '',
    steps: [...rs.map((r) => REASON_TIP[r]), ...target.steps.slice(0, 4)],
    cues: target.tips?.slice(0, 3) ?? [],
    safety: rs.includes('pain')
      ? 'Если боль острая или не проходит — прекрати упражнение и обратись к врачу.'
      : 'Если появляется острая боль — остановись.',
    swapExerciseId: swap?.id,
    prescription: { ...(clean ?? pe), note: `Мой вариант: ${variantName}`.slice(0, 200) },
    videos: [variantVideoSearch(swap ? swap.name : `${ex.name} облегчённый вариант`)],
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
