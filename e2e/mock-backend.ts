/**
 * Fake Supabase backend for e2e tests: anonymous auth, REST tables and the ai-coach Edge Function.
 * The AI answers are canned but realistic, and they deliberately include unsafe values
 * (unknown exercises, too-heavy weights) to prove the app's safety layer filters them out.
 */
import type { Page, Route } from '@playwright/test';

export const MOCK_HOST = 'https://mock-backend.homefit.test';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
};

const user = {
  id: '00000000-0000-4000-8000-000000000e2e',
  aud: 'authenticated',
  role: 'authenticated',
  is_anonymous: true,
  app_metadata: {},
  user_metadata: {},
};

function session() {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: 'e2e-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: 'e2e-refresh',
    user,
  };
}

/** What the AI "answered" — tests can assert on these exact strings. */
export const AI_TEXT = {
  coachNote: 'E2E: неделя на силу и технику.',
  chatReply: 'E2E: снижаю нагрузку на ближайшие дни.',
  variantName: 'E2E: ягодичный мост с плечами на диване',
};

type Json = Record<string, unknown>;

function aiCoach(body: Json): Json {
  switch (body.action) {
    case 'plan': {
      const draft = (body.draft as { date: string; exercises: Json[] }[]) ?? [];
      return {
        coachNote: AI_TEXT.coachNote,
        workouts: draft.map((d) => ({
          date: d.date,
          title: 'ИИ-тренировка',
          warmup: ['Вращения суставами', 'Лёгкие приседания'],
          explanation: 'E2E: акцент на технику.',
          // unsafe extras: an unknown exercise and a 99 kg weight — the app must drop/clamp them
          exercises: [...d.exercises, { exerciseId: 'hacked_exercise', sets: 9, reps: 99, weightKg: 99, restSec: 1 }],
        })),
      };
    }
    case 'chat': {
      const upcoming = (body.upcoming as { date: string; exercises: { sets: number }[] }[]) ?? [];
      const first = upcoming[0];
      return {
        reply: AI_TEXT.chatReply,
        videos: [],
        changeSummary: 'E2E: облегчённый вариант',
        changes: first
          ? [{ date: first.date, reason: 'E2E: тяжело', exercises: first.exercises.map((e) => ({ ...e, sets: Math.max(2, e.sets - 1) })) }]
          : [],
      };
    }
    case 'technique':
      return {
        technique: {
          variantName: AI_TEXT.variantName,
          why: 'E2E: меньше нагрузка на поясницу.',
          setup: 'Диван',
          amplitude: 'До середины',
          steps: ['Лопатки на диване', 'Подъём таза', 'Пауза наверху'],
          cues: ['Не прогибай поясницу'],
          safety: 'Только без боли.',
          swapExerciseId: null,
          prescription: { sets: 3, reps: 12, seconds: null, weightKg: null, restSec: 60 },
          videoQuery: 'ягодичный мост на диване',
        },
        videos: [],
      };
    case 'review':
      return { message: 'E2E: хорошая работа.', changes: [] };
    case 'videos':
      return { videos: [] };
    case 'delete_account':
      return body.confirm === 'DELETE' ? { deleted: true } : { error: 'confirm required' };
    default:
      return { workout: null };
  }
}

export interface MockLog {
  aiActions: string[];
  /** action and interface language of every ai-coach request */
  requests: { action: string; lang: unknown }[];
  unexpected: string[];
  /** raw bodies of error reports the app sent to (fake) Sentry */
  sentry: string[];
}

/** Routes every request to the fake backend. Returns a log the test can assert on. */
export async function mockBackend(page: Page): Promise<MockLog> {
  const log: MockLog = { aiActions: [], requests: [], unexpected: [], sentry: [] };
  await page.route('https://*.ingest.de.sentry.io/**', async (route) => {
    log.sentry.push(route.request().postData() ?? '');
    await route.fulfill({ status: 200, headers: CORS, body: '{}' });
  });
  await page.route(`${MOCK_HOST}/**`, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const reply = (status: number, body?: unknown) =>
      route.fulfill({
        status,
        headers: { ...CORS, 'content-type': 'application/json' },
        body: body === undefined ? '' : JSON.stringify(body),
      });

    if (req.method() === 'OPTIONS') return reply(204);
    if (url.pathname === '/auth/v1/signup' || url.pathname === '/auth/v1/token') return reply(200, session());
    if (url.pathname === '/auth/v1/user') return reply(200, user);
    if (url.pathname === '/auth/v1/logout') return reply(204);
    if (url.pathname.startsWith('/rest/v1/')) return reply(req.method() === 'GET' ? 200 : 201, []);
    if (url.pathname === '/functions/v1/ai-coach') {
      const body = (req.postDataJSON() ?? {}) as Json;
      log.aiActions.push(String(body.action));
      log.requests.push({ action: String(body.action), lang: body.lang });
      return reply(200, aiCoach(body));
    }
    log.unexpected.push(`${req.method()} ${url.pathname}`);
    return reply(404, { error: 'not mocked' });
  });
  return log;
}
