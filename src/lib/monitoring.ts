/**
 * Error monitoring (Sentry), web only for now.
 * Enabled only when EXPO_PUBLIC_SENTRY_DSN is set. Privacy settings agreed with the project owner:
 * no name, questionnaire, chat or health data, no IP address, no cookies/headers/bodies,
 * only an anonymous user id. Every event additionally passes through scrubEvent().
 */
import { Platform } from 'react-native';

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
let enabled = false;
let pendingUser: string | null = null;

/** Keys whose values are never sent, wherever they appear in an event. */
const SENSITIVE_KEY =
  /name|email|profile|health|note|comment|message|text|chat|weight|height|age|checkin|pain|token|password|key|auth|cookie/i;
const MAX_STRING = 500;

type Json = unknown;

function scrubValue(v: Json, depth = 0): Json {
  if (depth > 6) return '[depth]';
  if (typeof v === 'string') return v.length > MAX_STRING ? v.slice(0, MAX_STRING) + '…' : v;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => scrubValue(x, depth + 1));
  if (v && typeof v === 'object') {
    const out: Record<string, Json> = {};
    for (const [k, x] of Object.entries(v as Record<string, Json>)) out[k] = SENSITIVE_KEY.test(k) ? '[removed]' : scrubValue(x, depth + 1);
    return out;
  }
  return v;
}

/** Keeps only the path of a URL (no query string or fragment, which may carry data). */
export function pathOnly(url: unknown): unknown {
  if (typeof url !== 'string') return url;
  return url.replace(/[?#].*$/, '');
}

interface EventLike {
  user?: Record<string, unknown> | null;
  request?: { url?: string; headers?: unknown; cookies?: unknown; data?: unknown; query_string?: unknown } | null;
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  breadcrumbs?: { category?: string; message?: string; data?: Record<string, unknown> }[];
  [k: string]: unknown;
}

/** Last line of defence before an event leaves the device. Pure, unit-tested. */
export function scrubEvent<T extends EventLike>(event: T): T {
  const e = { ...event };
  e.user = e.user?.id ? { id: String(e.user.id) } : undefined; // anonymous id only, never ip/email/username
  if (e.request) e.request = { url: pathOnly(e.request.url) as string };
  if (e.extra) e.extra = scrubValue(e.extra) as Record<string, unknown>;
  if (e.contexts) {
    const { state: _state, ...rest } = e.contexts; // react/zustand state may hold the questionnaire
    e.contexts = scrubValue(rest) as Record<string, unknown>;
  }
  if (e.breadcrumbs) {
    e.breadcrumbs = e.breadcrumbs
      .filter((b) => b.category !== 'console' && b.category !== 'ui.input')
      .map((b) => ({
        ...b,
        message: typeof b.message === 'string' ? b.message.slice(0, 200) : b.message,
        data: b.data ? { url: pathOnly(b.data.url), method: b.data.method, status_code: b.data.status_code } : undefined,
      }));
  }
  return e;
}

export async function initMonitoring(): Promise<void> {
  if (!DSN || Platform.OS !== 'web' || enabled) return;
  try {
    const Sentry = await import('@sentry/react');
    Sentry.init({
      dsn: DSN,
      environment: __DEV__ ? 'development' : 'production',
      dataCollection: {
        userInfo: false, // no IP address
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        genAI: { inputs: false, outputs: false },
        stackFrameVariables: false,
        databaseQueryData: false,
      },
      tracesSampleRate: 0, // errors only, no performance tracing
      maxBreadcrumbs: 30,
      beforeSend: (event) => scrubEvent(event as unknown as EventLike) as unknown as typeof event,
      beforeBreadcrumb: (b) => (b.category === 'console' || b.category === 'ui.input' ? null : b),
    });
    enabled = true;
    if (pendingUser) Sentry.setUser({ id: pendingUser });
  } catch {
    /* monitoring must never break the app */
  }
}

/** Links errors to the anonymous Supabase user id (no other user data). */
export async function setMonitoringUser(id: string | null): Promise<void> {
  pendingUser = id;
  if (!enabled) return;
  const Sentry = await import('@sentry/react');
  Sentry.setUser(id ? { id } : null);
}

export async function reportError(error: unknown, tags?: Record<string, string>): Promise<void> {
  if (!enabled) return;
  const Sentry = await import('@sentry/react');
  Sentry.captureException(error, { tags });
}
