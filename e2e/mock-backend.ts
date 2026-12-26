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

/** The same person after signing in by email (the guest account keeps its id when an email is added). */
export const EMAIL = 'e2e@example.com';
export const OTP = '123456';
const emailUser = { ...user, is_anonymous: false, email: EMAIL };

function session(u: typeof user | typeof emailUser = user) {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: u === user ? 'e2e-access-token' : 'e2e-email-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: u === user ? 'e2e-refresh' : 'e2e-email-refresh',
    user: u,
  };
}

/**
 * In-memory tables (profiles, workout_logs). Pass the same object to two pages to simulate
 * two devices of one person talking to one cloud.
 */
export type MockDb = Record<'profiles' | 'workout_logs' | 'app_feedback' | 'events', Record<string, unknown>[]>;
export const newDb = (): MockDb => ({ profiles: [], workout_logs: [], app_feedback: [], events: [] });
/** Primary key for upserts; null = the server makes the id, every insert is a new row. */
const KEY: Record<keyof MockDb, string | null> = { profiles: 'user_id', workout_logs: 'id', app_feedback: null, events: null };

/** Minimal PostgREST: eq filters, upsert by primary key, patch, select (all columns). */
function rest(db: MockDb, method: string, url: URL, body: unknown, accept: string): { status: number; body?: unknown } {
  const table = url.pathname.replace('/rest/v1/', '') as keyof MockDb;
  if (!db[table]) return { status: 404, body: { message: 'no table' } };
  const filters = [...url.searchParams.entries()].filter(([k, v]) => k !== 'select' && k !== 'order' && v.startsWith('eq.'));
  const match = (row: Record<string, unknown>) => filters.every(([k, v]) => String(row[k]) === v.slice(3));
  if (method === 'GET') {
    const rows = db[table].filter(match);
    if (accept.includes('vnd.pgrst.object'))
      return rows.length === 1 ? { status: 200, body: rows[0] } : { status: 406, body: { code: 'PGRST116' } };
    return { status: 200, body: rows };
  }
  if (method === 'POST') {
    for (const row of (Array.isArray(body) ? body : [body]) as Record<string, unknown>[]) {
      const key = KEY[table];
      const i = key ? db[table].findIndex((r) => r[key] === row[key]) : -1;
      if (i >= 0) db[table][i] = { ...db[table][i], ...row };
      else db[table].push({ ...row });
    }
    return { status: 201 };
  }
  if (method === 'PATCH') {
    db[table] = db[table].map((r) => (match(r) ? { ...r, ...(body as object) } : r));
    return { status: 204 };
  }
  if (method === 'DELETE') {
    db[table] = db[table].filter((r) => !match(r));
    return { status: 204 };
  }
  return { status: 405 };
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
export async function mockBackend(page: Page, db: MockDb = newDb()): Promise<MockLog> {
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
    const signedIn = (req.headers()['authorization'] ?? '').includes('e2e-email-token');
    if (url.pathname === '/auth/v1/signup') return reply(200, session());
    if (url.pathname === '/auth/v1/token') {
      return reply(200, session(url.searchParams.get('grant_type') === 'refresh_token' && signedIn ? emailUser : user));
    }
    // email sign-in: the code is always OTP; adding an email to the guest keeps the same user
    if (url.pathname === '/auth/v1/otp') return reply(200, {});
    if (url.pathname === '/auth/v1/verify') {
      const b = (req.postDataJSON() ?? {}) as Json;
      return b.token === OTP && b.email === EMAIL
        ? reply(200, session(emailUser))
        : reply(403, { code: 'otp_expired', msg: 'Token has expired or is invalid' });
    }
    if (url.pathname === '/auth/v1/user') return reply(200, signedIn ? emailUser : user);
    if (url.pathname === '/auth/v1/logout') return reply(204);
    if (url.pathname.startsWith('/rest/v1/')) {
      const r = rest(db, req.method(), url, req.postDataJSON(), req.headers()['accept'] ?? '');
      return reply(r.status, r.body);
    }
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
