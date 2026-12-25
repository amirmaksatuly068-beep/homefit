// Supabase Edge Function: ИИ-тренер HomeFit на Google Gemini.
// Секреты: GEMINI_API_KEY (обязательно), GEMINI_MODEL (необязательно).
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY задаются платформой автоматически.
import { createClient } from 'npm:@supabase/supabase-js@2';
// Список упражнений сервера (id → название). Названия берём отсюда, а не из запроса.
import EXERCISES from './exercises.json' with { type: 'json' };

const EX = EXERCISES as Record<string, { name: string; equipment?: string; easier?: string; harder?: string }>;

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
// gemini-2.5-flash закрыт для новых ключей (декабрь 2026), Google рекомендует gemini-3.5-flash-lite
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
const DAILY_LIMIT = Number(Deno.env.get('AI_DAILY_LIMIT') ?? '40');
// Общий дневной предел поисков YouTube на весь проект (бесплатная квота ~100) и на одного человека
const YOUTUBE_DAILY_LIMIT = Number(Deno.env.get('YOUTUBE_DAILY_LIMIT') ?? '80');
const YOUTUBE_USER_DAILY_LIMIT = Number(Deno.env.get('YOUTUBE_USER_DAILY_LIMIT') ?? '15');
// Какие действия считаются запросами к ИИ (видео — отдельно)
const AI_ACTIONS = ['plan', 'adapt', 'chat', 'review', 'technique'];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

// ───────────── Схемы ответа (structured output) ─────────────

const EXERCISE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    exerciseId: { type: 'STRING' },
    sets: { type: 'INTEGER' },
    reps: { type: 'INTEGER', nullable: true },
    seconds: { type: 'INTEGER', nullable: true },
    weightKg: { type: 'NUMBER', nullable: true },
    restSec: { type: 'INTEGER' },
    note: { type: 'STRING', nullable: true },
  },
  required: ['exerciseId', 'sets', 'restSec'],
};

const WORKOUT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    date: { type: 'STRING' },
    title: { type: 'STRING' },
    warmup: { type: 'ARRAY', items: { type: 'STRING' } },
    exercises: { type: 'ARRAY', items: EXERCISE_SCHEMA },
    explanation: { type: 'STRING' },
  },
  required: ['date', 'title', 'warmup', 'exercises', 'explanation'],
};

const PLAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    coachNote: { type: 'STRING' },
    workouts: { type: 'ARRAY', items: WORKOUT_SCHEMA },
  },
  required: ['coachNote', 'workouts'],
};

const ADAPT_SCHEMA = {
  type: 'OBJECT',
  properties: { workout: WORKOUT_SCHEMA },
  required: ['workout'],
};

// Изменение одной будущей тренировки (дата из upcoming + новый список упражнений)
const CHANGE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    date: { type: 'STRING' },
    reason: { type: 'STRING' },
    exercises: { type: 'ARRAY', items: EXERCISE_SCHEMA },
  },
  required: ['date', 'reason', 'exercises'],
};

const CHAT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    videoExerciseIds: { type: 'ARRAY', items: { type: 'STRING' } },
    changeSummary: { type: 'STRING', nullable: true },
    changes: { type: 'ARRAY', items: CHANGE_SCHEMA },
  },
  required: ['reply', 'videoExerciseIds', 'changes'],
};

const REVIEW_SCHEMA = {
  type: 'OBJECT',
  properties: {
    message: { type: 'STRING' },
    changeSummary: { type: 'STRING', nullable: true },
    changes: { type: 'ARRAY', items: CHANGE_SCHEMA },
  },
  required: ['message', 'changes'],
};

// ───────────── Промпты ─────────────

const SYSTEM_BASE = `Ты — опытный тренер по силовой подготовке, гиревому спорту и street workout.
Аудитория — молодые люди, тренирующиеся дома (гиря, гантели) и на турнике/брусьях.
Пиши по-русски, коротко, дружелюбно и мотивирующе, на «ты».

ЖЁСТКИЕ ПРАВИЛА БЕЗОПАСНОСТИ:
- Используй ТОЛЬКО упражнения из списка catalog (по их id). Никаких других id.
- Вес (weightKg) — только из реально имеющегося инвентаря (profile.equipment). Для упражнений без веса weightKg = null.
- Для упражнений с mode="time" указывай seconds и reps = null; для mode="reps" — reps и seconds = null.
- Учитывай healthAreas и healthNotes: при сомнении выбирай более щадящий вариант.
- Не повышай рабочий вес более чем на один шаг инвентаря относительно истории.
- Разумные пределы: 2–6 подходов, 1–30 повторов, отдых 30–180 с, 4–7 упражнений в тренировке.
- Не ставь диагнозы и не давай медицинских советов; при жалобах рекомендуй обратиться к врачу.
- draft — черновик от алгоритма, он уже безопасен. Улучшай его (подбор, вариативность, прогрессия), а не переписывай без причины.`;

const SYSTEM_PLAN = `${SYSTEM_BASE}

ЗАДАЧА: составь план тренировок на неделю. Даты и количество тренировок возьми из draft (поле date — без изменений).
Длительность каждой тренировки (с разминкой ~5 мин) не должна превышать profile.minutesPerSession.
Учитывай историю (history): RPE 9–10 или проваленные упражнения → снизить нагрузку; RPE ≤ 6 и всё выполнено → прибавить.
Разминка: 3–5 коротких пунктов под конкретную тренировку.
explanation: 1–2 предложения — зачем эта тренировка.
coachNote: 2–3 предложения — общий фокус недели и почему план именно такой.`;

const SYSTEM_ADAPT = `${SYSTEM_BASE}

ЗАДАЧА: адаптируй сегодняшнюю тренировку (planned) под самочувствие (checkIn) и историю (history).
checkIn: sleep/energy 1–5 (5 — отлично), stress 1–5 (5 — сильный), soreness 0–10, painAreas — что болит, painLevel 0–10, minutesAvailable — сколько минут есть сегодня, note — комментарий.
- Плохой сон/низкая энергия/стресс/крепатура → снизь объём и интенсивность.
- Отличное состояние и лёгкие прошлые тренировки → можно чуть прибавить.
- Уложись в minutesAvailable (включая ~5 мин разминки).
- Упражнения, нагружающие больные зоны, уже исключены из catalog — подбери замены из него.
explanation: 1–3 предложения — что и почему изменено сегодня (обращайся к пользователю).
Поле date верни как в запросе.`;

const CHANGE_RULES = `ИЗМЕНЕНИЯ ПЛАНА (поле changes):
- Менять можно только тренировки из upcoming, поле date — строго одна из дат upcoming.
- В exercises верни ПОЛНЫЙ новый список упражнений этой тренировки (не только изменённые).
- reason — 1 короткое предложение для пользователя: что и почему (например «RPE 9 и провал подтягиваний → 3×5 вместо 4×6»).
- changeSummary — 1–2 предложения: общий смысл изменений.
- Изменения не применяются сразу: пользователь сам нажмёт «Применить». Поэтому в тексте говори «предлагаю», а не «я изменил».
- Если менять ничего не нужно — changes = [] и changeSummary = null.`;

const SYSTEM_CHAT = `${SYSTEM_BASE}

ТЫ — ЛИЧНЫЙ ТРЕНЕР В ЧАТЕ. Отвечаешь на вопросы о тренировках, технике, восстановлении, разминке, питании для тренировок, мотивации.
Данные пользователя: profile (анкета), history (последние тренировки с RPE и комментариями), upcoming (ближайшие тренировки), catalog (доступные ему упражнения), messages (переписка, последнее сообщение — текущий вопрос), today — сегодняшняя дата.
- reply: ответ по-русски, понятно и по делу, обычно 2–8 предложений. Можно короткий список через «•». Без markdown-заголовков и звёздочек.
- Вопросы не про спорт/здоровье/питание вежливо возвращай к тренировкам.
- Про технику: опиши 3–5 ключевых пунктов и типичные ошибки, и добавь id упражнения в videoExerciseIds (до 2 id из catalog). Если focusExerciseId не null — пользователь спрашивает именно про него, его id добавь обязательно. Ссылки сам НЕ пиши — видео подберёт приложение.
- Если пользователь просит легче/тяжелее, жалуется на усталость или нехватку времени, или из истории видно, что нагрузка не подходит — предложи изменения (changes).
- Острая боль, боль в груди, головокружение, онемение, травма — посоветуй прекратить тренировки и обратиться к врачу, изменений не предлагай, кроме облегчения.
- Питание: только общие рекомендации (белок, вода, режим), без диет при болезнях и без БАДов/препаратов.

${CHANGE_RULES}`;

const SYSTEM_REVIEW = `${SYSTEM_BASE}

ЗАДАЧА: пользователь только что закончил тренировку (workout: план, что выполнено, RPE 1–10, difficulty: easy/ok/hard/too_hard, failed — проваленные упражнения, comment — комментарий).
Сравни с history и реши, как изменить ближайшие тренировки (upcoming):
- RPE 9–10, too_hard или провалы → снизь нагрузку (меньше повторов/подходов, вес на ступень ниже, более лёгкая вариация).
- RPE ≤ 6 и easy, всё выполнено → прибавь (повтор, подход или вес на одну ступень, более сложная вариация).
- RPE 7–8 и ok → обычно ничего не менять (changes = []).
- Учитывай comment: жалобы на конкретное упражнение → замени его похожим из catalog.
message: 1–3 предложения пользователю — оценка тренировки и что предлагаешь.

${CHANGE_RULES}`;

const TECHNIQUE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    variantName: { type: 'STRING' },
    why: { type: 'STRING' },
    setup: { type: 'STRING' },
    amplitude: { type: 'STRING' },
    steps: { type: 'ARRAY', items: { type: 'STRING' } },
    cues: { type: 'ARRAY', items: { type: 'STRING' } },
    safety: { type: 'STRING' },
    swapExerciseId: { type: 'STRING', nullable: true },
    prescription: {
      type: 'OBJECT',
      properties: {
        sets: { type: 'INTEGER' },
        reps: { type: 'INTEGER', nullable: true },
        seconds: { type: 'INTEGER', nullable: true },
        weightKg: { type: 'NUMBER', nullable: true },
        restSec: { type: 'INTEGER' },
      },
      required: ['sets', 'restSec'],
    },
    videoQuery: { type: 'STRING' },
  },
  required: ['variantName', 'why', 'setup', 'amplitude', 'steps', 'cues', 'safety', 'prescription', 'videoQuery'],
};

const SYSTEM_TECHNIQUE = `${SYSTEM_BASE}

ЗАДАЧА: подстрой технику упражнения exercise под конкретного человека.
reasons — что мешает: heavy (тяжёлый вес), range (не хватает сил на полную амплитуду), pain (больно/неудобно; painAreas — где),
no_equipment (нет нужного инвентаря), space (мало места), harder (хочет сложнее). note — его комментарий.
Предложи ОДИН конкретный домашний вариант, который он сможет сделать сегодня:
- Упрощения: меньше амплитуда (неполная, до середины), опора на диван/стул/стол/стену, колени на полу, медленный темп, изометрия (удержание), частичные повторы, вес легче или без веса, подручный вес (рюкзак с книгами, бутылки воды).
- Пример: тяжело с махами гирей → ягодичный мост с плечами на диване или наклоны без веса с палкой вдоль спины.
- При harder — более сложная вариация или медленный темп/пауза.
- Если подходит упражнение из catalog — укажи его id в swapExerciseId (иначе null). Не указывай упражнения, которых нет в catalog.
- variantName — короткое название варианта («Отжимания с упором в диван»).
- why — 1–2 предложения: почему этот вариант ему подходит.
- setup — что подготовить (диван, стул, стена, полотенце…). amplitude — какая амплитуда и как её постепенно увеличивать.
- steps — 3–6 коротких шагов техники. cues — 2–4 подсказки и типичные ошибки.
- prescription — подходы/повторы (или секунды)/вес/отдых для этого варианта; weightKg — только из profile.equipment или null.
- safety — 1 предложение. При боли — двигаться только без боли, при острой боли прекратить и обратиться к врачу. Без диагнозов.
- videoQuery — запрос для поиска видео на YouTube по-русски (3–6 слов).`;

// ───────────── YouTube ─────────────

const YOUTUBE_API_KEY = Deno.env.get('YOUTUBE_API_KEY') ?? '';
const VIDEO_CACHE_DAYS = 30;

interface Video {
  title: string;
  url: string;
  channel?: string;
}

function decodeEntities(s: string) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Ищет видео с техникой на YouTube. Результат кэшируется в таблице video_cache на 30 дней,
 * чтобы не тратить бесплатный лимит YouTube API (~100 поисков в сутки).
 * Без ключа или при ошибке возвращает [] — приложение покажет ссылку на поиск YouTube.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findVideos(admin: any, userId: string, key: string, query: string): Promise<Video[]> {
  const cacheKey = key.slice(0, 100);
  const { data: cached } = await admin.from('video_cache').select('videos, updated_at').eq('key', cacheKey).maybeSingle();
  if (cached && Date.now() - new Date(cached.updated_at).getTime() < VIDEO_CACHE_DAYS * 86400000) return cached.videos as Video[];
  if (!YOUTUBE_API_KEY) return [];
  // Квота YouTube общая на весь проект: ограничиваем поиски в сутки (всего и на человека)
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ count: total }, { count: mine }] = await Promise.all([
    admin.from('ai_logs').select('id', { count: 'exact', head: true }).eq('action', 'yt_search').gte('created_at', since),
    admin
      .from('ai_logs')
      .select('id', { count: 'exact', head: true })
      .eq('action', 'yt_search')
      .eq('user_id', userId)
      .gte('created_at', since),
  ]);
  if ((total ?? 0) >= YOUTUBE_DAILY_LIMIT || (mine ?? 0) >= YOUTUBE_USER_DAILY_LIMIT) return [];
  await admin.from('ai_logs').insert({ user_id: userId, action: 'yt_search', ok: true, request: { key: cacheKey } });
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: '3',
    videoEmbeddable: 'true',
    safeSearch: 'strict',
    relevanceLanguage: 'ru',
    q: query.slice(0, 120),
    key: YOUTUBE_API_KEY,
  });
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
    if (!res.ok) {
      console.warn('YouTube', res.status, (await res.text()).slice(0, 300));
      return [];
    }
    const data = await res.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const videos: Video[] = (data.items ?? [])
      .filter((it: any) => it?.id?.videoId)
      .map((it: any) => ({
        title: decodeEntities(String(it.snippet?.title ?? 'Видео')).slice(0, 120),
        url: `https://www.youtube.com/watch?v=${it.id.videoId}`,
        channel: decodeEntities(String(it.snippet?.channelTitle ?? '')).slice(0, 60),
      }));
    if (videos.length) await admin.from('video_cache').upsert({ key: cacheKey, videos, updated_at: new Date().toISOString() });
    return videos;
  } catch (e) {
    console.warn('YouTube failed', e);
    return [];
  }
}

// Если Google отключит модель или она перегружена, пробуем следующую из списка.
const MODEL_CHAIN = [...new Set([GEMINI_MODEL, ...FALLBACK_MODELS])];

async function callGemini(system: string, payload: unknown, schema: unknown, temperature = 0.4) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
    generationConfig: {
      temperature,
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  });
  // 404 — модель отключена; 429/500/503/504 — модель перегружена или кончилась её квота.
  // В обоих случаях пробуем следующую модель, а если заняты все — ещё один круг через 2 секунды.
  const RETRYABLE = new Set([404, 429, 500, 503, 504]);
  let res: Response | null = null;
  outer: for (let round = 0; round < 2; round++) {
    if (round) await new Promise((r) => setTimeout(r, 2000));
    for (const model of MODEL_CHAIN) {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
        body,
      });
      if (!RETRYABLE.has(res.status)) break outer;
      console.warn(`Gemini model ${model} answered ${res.status}, trying next`);
      await res.body?.cancel();
    }
  }
  if (!res || !res.ok) throw new Error(`Gemini ${res?.status}: ${(await res?.text())?.slice(0, 500)}`);
  const data = await res.json();
  const text: string | undefined = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('');
  if (!text) throw new Error('Empty Gemini response');
  return JSON.parse(text);
}

// Серверная проверка: оставляем только упражнения из присланного каталога.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function filterWorkout(w: any, allowed: Set<string>) {
  if (!w || !Array.isArray(w.exercises)) return w;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { ...w, exercises: w.exercises.filter((e: any) => allowed.has(e?.exerciseId)) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set' }, 500);

  // Авторизация пользователя по JWT
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json({ error: 'unauthorized' }, 401);
  const userId = userData.user.id;

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Лимит запросов в сутки
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin
    .from('ai_logs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .in('action', AI_ACTIONS)
    .gte('created_at', since);

  let body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const action = body?.action;
  if (![...AI_ACTIONS, 'videos'].includes(action)) return json({ error: 'unknown action' }, 400);

  // Видео ищем только для упражнений из списка сервера (название — тоже из списка).
  // Лимит ИИ не тратится; поиски YouTube ограничены отдельно (внутри findVideos).
  if (action === 'videos') {
    const id = String(body.exerciseId ?? '');
    const ex = Object.hasOwn(EX, id) ? EX[id] : null;
    if (!ex) return json({ videos: [] });
    return json({ videos: await findVideos(admin, userId, id, `${ex.name} техника выполнения`) });
  }

  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: 'rate_limited' }, 429);

  if (!Array.isArray(body.catalog) || body.catalog.length === 0) return json({ error: 'empty catalog' }, 400);

  const allowed = new Set<string>(body.catalog.map((c: { id: string }) => c.id));
  const payload = { ...body };
  delete payload.action;
  if (Array.isArray(payload.messages)) {
    payload.messages = payload.messages.slice(-20).map((m: { role?: string; text?: string }) => ({
      role: m.role === 'coach' ? 'coach' : 'user',
      text: String(m.text ?? '').slice(0, 2000),
    }));
  }

  // Проверка изменений плана: только упражнения из каталога (окончательная проверка — в приложении)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cleanChanges = (changes: any) =>
    (Array.isArray(changes) ? changes : []).slice(0, 7).map((c) => ({ ...c, exercises: filterWorkout(c, allowed)?.exercises ?? [] }));

  try {
    let result;
    if (action === 'plan') {
      const out = await callGemini(SYSTEM_PLAN, payload, PLAN_SCHEMA);
      result = { coachNote: out.coachNote, workouts: (out.workouts ?? []).map((w: unknown) => filterWorkout(w, allowed)) };
    } else if (action === 'adapt') {
      const out = await callGemini(SYSTEM_ADAPT, payload, ADAPT_SCHEMA);
      result = { workout: filterWorkout(out.workout, allowed) };
    } else if (action === 'chat') {
      const out = await callGemini(SYSTEM_CHAT, payload, CHAT_SCHEMA, 0.6);
      const ids: string[] = [...(body.focusExerciseId ? [String(body.focusExerciseId)] : []), ...(out.videoExerciseIds ?? [])];
      const uniq = [...new Set(ids)].filter((id) => Object.hasOwn(EX, id)).slice(0, 2);
      const videos = await Promise.all(
        uniq.map(async (id) => {
          const name = EX[id].name;
          return { exerciseId: id, name, items: await findVideos(admin, userId, id, `${name} техника выполнения`) };
        }),
      );
      result = {
        reply: String(out.reply ?? '').slice(0, 4000),
        videos,
        changeSummary: out.changeSummary ?? null,
        changes: cleanChanges(out.changes),
      };
    } else if (action === 'technique') {
      const id = String(body.exerciseId ?? '');
      if (!Object.hasOwn(EX, id)) return json({ error: 'unknown exercise' }, 400);
      const out = await callGemini(SYSTEM_TECHNIQUE, { ...payload, exercise: { id, ...EX[id] } }, TECHNIQUE_SCHEMA, 0.5);
      const swap =
        out.swapExerciseId && allowed.has(out.swapExerciseId) && Object.hasOwn(EX, out.swapExerciseId) && out.swapExerciseId !== id
          ? String(out.swapExerciseId)
          : null;
      // Видео по варианту. Ключ кэша — нормализованный запрос, его составил ИИ, а не пользователь.
      const query = String(out.videoQuery || out.variantName || EX[id].name)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      const videos = swap
        ? await findVideos(admin, userId, swap, `${EX[swap].name} техника выполнения`)
        : await findVideos(admin, userId, 'q:' + query.toLowerCase(), query);
      result = { technique: { ...out, swapExerciseId: swap }, videos };
    } else {
      const out = await callGemini(SYSTEM_REVIEW, payload, REVIEW_SCHEMA);
      result = {
        message: String(out.message ?? '').slice(0, 1000),
        changeSummary: out.changeSummary ?? null,
        changes: cleanChanges(out.changes),
      };
    }
    await admin.from('ai_logs').insert({ user_id: userId, action, ok: true, request: payload, response: result });
    return json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await admin.from('ai_logs').insert({ user_id: userId, action, ok: false, request: payload, response: { error: message } });
    return json({ error: 'ai_failed', message }, 502);
  }
});
