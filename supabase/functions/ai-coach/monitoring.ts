// Мониторинг ошибок (Sentry). Включается секретом SENTRY_DSN.
// Уходят только текст ошибки, действие и анонимный id — без запросов и ответов ИИ.
import * as Sentry from 'npm:@sentry/deno@11.29.0';
import { SENTRY_DSN } from './env.ts';
import { scrubServerEvent } from './logic.ts';

if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: 'production',
    defaultIntegrations: false,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
      stackFrameVariables: false,
      databaseQueryData: false,
    },
    tracesSampleRate: 0,
    beforeSend: (event) => scrubServerEvent(event),
  });
}

export async function reportError(error: unknown, tags: Record<string, string>, userId?: string) {
  if (!SENTRY_DSN) return;
  try {
    Sentry.withScope((scope) => {
      scope.setTags(tags);
      if (userId) scope.setUser({ id: userId });
      Sentry.captureException(error);
    });
    await Sentry.flush(2000);
  } catch {
    /* мониторинг не должен ломать ответ */
  }
}
