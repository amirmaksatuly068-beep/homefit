/** Transport to the `ai-coach` Edge Function: session, language, timeout and error codes. */
import { getLang } from '../../i18n/lang';
import { ensureSession, supabase } from '../supabase';

const AI_TIMEOUT_MS = 30000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, rej) => {
    timer = setTimeout(() => rej(new Error('timeout')), ms);
  });
  // Таймер снимаем сразу после ответа, чтобы он не висел в памяти
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * One request to the coach. Server answers become errors the screens understand:
 * 429 → 'rate_limited' (the user's daily limit), 503 → 'busy' (the coach is overloaded or the project budget is used up).
 */
export async function callCoach<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('offline');
  const uid = await ensureSession();
  if (!uid) throw new Error('no-session');
  const client = supabase;
  const invoke = () => withTimeout(client.functions.invoke('ai-coach', { body: { ...body, lang: getLang() } }), AI_TIMEOUT_MS);
  let { data, error } = await invoke();
  // The connection broke before any answer (flaky mobile internet: the load test lost ~7% this way): try once more.
  // A server answer, even an error, is never retried, so the daily limit is not spent twice on it.
  if (error && (error as Error).name === 'FunctionsFetchError') ({ data, error } = await invoke());
  if (error) {
    // Ответ сервера с ошибкой: достаём код, чтобы отличить «лимит исчерпан» и «тренер занят» от «нет связи»
    const ctx = (error as { context?: Response }).context;
    const status = ctx && typeof ctx.status === 'number' ? ctx.status : 0;
    if (status === 429) throw new Error('rate_limited');
    if (status === 503) throw new Error('busy');
    throw error;
  }
  return data as T;
}

/** Why a coach request failed, for the message shown to the user. */
export function failureKind(e: unknown): 'limit' | 'busy' | 'offline' {
  const msg = String((e as Error)?.message ?? e);
  if (msg.includes('rate_limited')) return 'limit';
  if (msg.includes('busy')) return 'busy';
  return 'offline';
}
