// Supabase Edge Function: ИИ-тренер HomeFit на Google Gemini.
// Секреты: GEMINI_API_KEY (обязательно), GEMINI_MODEL, AI_DAILY_LIMIT, AI_PROJECT_DAILY_LIMIT,
// YOUTUBE_API_KEY, YOUTUBE_DAILY_LIMIT, YOUTUBE_USER_DAILY_LIMIT, SENTRY_DSN, EVAL_SECRET (все необязательные).
//
// This file only routes a request. The parts:
//   actions/*.ts   one file per action (plan, adapt, chat, review, technique, videos, account)
//   prompts.ts     system prompts and response schemas      gemini.ts   model calls with fallbacks (+ load-test mock)
//   store.ts       daily limits and the technique cache     youtube.ts  technique videos
//   eval.ts        owner-only research mode                 logic.ts    pure, unit-tested logic (Jest)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { adapt } from './actions/adapt.ts';
import { deleteAccount } from './actions/account.ts';
import { chat } from './actions/chat.ts';
import type { ActionContext, ActionResult } from './actions/context.ts';
import { plan } from './actions/plan.ts';
import { review } from './actions/review.ts';
import { technique, techniqueFromCache } from './actions/technique.ts';
import { videos } from './actions/videos.ts';
import { EVAL_SECRET, GEMINI_API_KEY, LIMITS, SUPABASE_ANON_KEY, SUPABASE_URL } from './env.ts';
import { handleEval } from './eval.ts';
import { allowedFrom } from './exercises.ts';
import { askGemini, mockAsk } from './gemini.ts';
import { cors, json, readBody } from './http.ts';
import { buildPayload, guardOutput, isBusyError, isEvalAuthorized, isKnownAction, parseLang, quotaRefusal } from './logic.ts';
import { reportError } from './monitoring.ts';
import { adminClient, takeQuota } from './store.ts';

const AI_ACTIONS: Record<string, (ctx: ActionContext) => Promise<ActionResult>> = { plan, adapt, chat, review, technique };

// Load test (load/k6-ai.js): its own counters with a high limit, so it never uses up real users' budget.
const LOAD_LIMIT = 1_000_000;

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    console.error('unexpected', e);
    await reportError(e, { kind: 'unexpected' });
    return json({ error: 'internal' }, 500);
  }
});

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set' }, 500);
  if (req.headers.has('x-homefit-eval')) return handleEval(req);
  // Load-test mode: the owner's secret, like research mode. Browsers cannot send this header (not in CORS).
  const load = req.headers.has('x-homefit-load');
  if (load && !isEvalAuthorized(req.headers.get('x-homefit-load'), EVAL_SECRET)) return json({ error: 'unauthorized' }, 401);

  // Авторизация пользователя по JWT
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json({ error: 'unauthorized' }, 401);
  const userId = userData.user.id;
  const admin = adminClient();

  const read = await readBody(req);
  if ('error' in read) return read.error;
  const body = read.body;
  const action = body.action;
  if (!isKnownAction(action)) return json({ error: 'unknown action' }, 400);
  const lang = parseLang(body.lang);

  if (action === 'delete_account') return deleteAccount(admin, userId, body);
  if (action === 'videos') return videos(admin, userId, body, lang, load);

  const payload = buildPayload(body);
  if (!Array.isArray(payload.catalog) || payload.catalog.length === 0) return json({ error: 'empty catalog' }, 400);
  const ctx: ActionContext = {
    admin,
    userId,
    body,
    payload,
    // Разрешены только упражнения, которые есть и в каталоге клиента, и в списке сервера
    allowed: allowedFrom(payload.catalog),
    lang,
    ask: load ? mockAsk(action, String(body.exerciseId ?? '')) : askGemini,
    load,
  };
  // Load-test rows are marked, so the control panel can count and delete them after the test
  const logged = load ? { ...payload, load: true } : payload;

  try {
    // A technique question answered recently is served from the cache: no AI request, no limit used
    let res = action === 'technique' ? await techniqueFromCache(ctx) : null;
    if (!res) {
      // Лимит запросов в сутки: на человека (429) и на весь проект («тренер занят», 503)
      const taken = await takeQuota(
        admin,
        userId,
        load ? 'load' : 'ai',
        load ? LOAD_LIMIT : LIMITS.userAi,
        load ? LOAD_LIMIT : LIMITS.projectAi,
      );
      const refusal = quotaRefusal(taken);
      if (refusal) return json({ error: refusal.error }, refusal.status);
      res = await AI_ACTIONS[action](ctx);
    }
    if ('error' in res) return res.error;
    // Последний фильтр: секреты, утечка инструкций и посторонние ссылки не уходят пользователю
    const safe = guardOutput(res.result, lang);
    await admin
      .from('ai_logs')
      .insert({ user_id: userId, action, ok: true, request: logged, response: res.cached ? { ...safe, cached: true } : safe });
    return json(safe);
  } catch (e) {
    // Подробности — только в журнал сервера; пользователю — общий код ошибки
    const message = e instanceof Error ? e.message : String(e);
    const busy = isBusyError(message);
    await admin.from('ai_logs').insert({ user_id: userId, action, ok: false, request: logged, response: { error: message } });
    await reportError(e, { kind: busy ? 'ai_busy' : 'ai_failed', action }, userId);
    // Все модели перегружены или кончилась их квота — «тренер занят», а не ошибка
    return busy ? json({ error: 'busy' }, 503) : json({ error: 'ai_failed' }, 502);
  }
}
