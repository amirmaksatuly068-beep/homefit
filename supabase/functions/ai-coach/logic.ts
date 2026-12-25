// Pure server-side logic of the ai-coach Edge Function.
// No Deno, network or database here, so it can be unit-tested with Jest on Node
// (see supabase/tests/ai-coach-logic.test.ts). index.ts wires it to Gemini, YouTube and Postgres.

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Actions that count against the daily AI limit (video search is limited separately). */
export const AI_ACTIONS = ['plan', 'adapt', 'chat', 'review', 'technique'] as const;
export const ALL_ACTIONS = [...AI_ACTIONS, 'videos'] as const;
export type Action = (typeof ALL_ACTIONS)[number];

/** Gemini answers that mean "this model is gone or busy, try the next one". */
export const RETRYABLE_STATUSES = new Set([404, 429, 500, 503, 504]);

export function isKnownAction(a: unknown): a is Action {
  return typeof a === 'string' && (ALL_ACTIONS as readonly string[]).includes(a);
}

/** Primary model first, then fallbacks, without duplicates. */
export function buildModelChain(primary: string, fallbacks: string[]): string[] {
  return [...new Set([primary, ...fallbacks].filter(Boolean))];
}

/** Keeps only exercises whose id is in the catalog the client sent. */
export function filterWorkout(w: any, allowed: Set<string>) {
  if (!w || !Array.isArray(w.exercises)) return w;
  return { ...w, exercises: w.exercises.filter((e: any) => allowed.has(e?.exerciseId)) };
}

/** Plan changes proposed by the AI: at most 7, only catalog exercises. Final validation happens in the app. */
export function cleanChanges(changes: unknown, allowed: Set<string>) {
  return (Array.isArray(changes) ? changes : []).slice(0, 7).map((c: any) => {
    const exercises = filterWorkout(c, allowed)?.exercises;
    return { ...c, exercises: Array.isArray(exercises) ? exercises : [] };
  });
}

/** Chat history sent to the model: last 20 messages, two roles only, 2000 chars each. */
export function sanitizeMessages(messages: unknown): { role: 'user' | 'coach'; text: string }[] | undefined {
  if (!Array.isArray(messages)) return undefined;
  return messages.slice(-20).map((m: any) => ({
    role: m?.role === 'coach' ? 'coach' : 'user',
    text: String(m?.text ?? '').slice(0, 2000),
  }));
}

/** Request body without the action field, with sanitized messages. */
export function buildPayload(body: Record<string, any>) {
  const payload: Record<string, any> = { ...body };
  delete payload.action;
  const msgs = sanitizeMessages(payload.messages);
  if (msgs) payload.messages = msgs;
  return payload;
}

/** Up to 2 exercise ids for chat videos: the focused exercise first, only ids the server knows. */
export function pickVideoIds(focusId: unknown, aiIds: unknown, isKnown: (id: string) => boolean): string[] {
  const ids = [...(focusId ? [String(focusId)] : []), ...(Array.isArray(aiIds) ? aiIds.map(String) : [])];
  return [...new Set(ids)].filter(isKnown).slice(0, 2);
}

/** A swap suggested by the AI is accepted only if it is in the client catalog, known to the server and different. */
export function pickSwap(swapId: unknown, exerciseId: string, allowed: Set<string>, isKnown: (id: string) => boolean): string | null {
  if (!swapId) return null;
  const id = String(swapId);
  return allowed.has(id) && isKnown(id) && id !== exerciseId ? id : null;
}

/** Normalized YouTube query for a technique variant (also used as a cache key). */
export function techniqueVideoQuery(out: { videoQuery?: string; variantName?: string }, fallbackName: string): string {
  return String(out.videoQuery || out.variantName || fallbackName)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function decodeEntities(s: string) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export interface Video {
  title: string;
  url: string;
  channel?: string;
}

/** YouTube Data API search response → our video list (only real video ids, trimmed titles). */
export function parseYoutubeItems(data: any): Video[] {
  return (data?.items ?? [])
    .filter((it: any) => typeof it?.id?.videoId === 'string' && /^[\w-]{6,20}$/.test(it.id.videoId))
    .map((it: any) => ({
      title: decodeEntities(String(it.snippet?.title ?? 'Видео')).slice(0, 120),
      url: `https://www.youtube.com/watch?v=${it.id.videoId}`,
      channel: decodeEntities(String(it.snippet?.channelTitle ?? '')).slice(0, 60),
    }));
}

/** Is a cached video list still fresh? */
export function isCacheFresh(updatedAt: string | undefined, now: number, days: number): boolean {
  if (!updatedAt) return false;
  const t = new Date(updatedAt).getTime();
  return Number.isFinite(t) && now - t < days * 86400000;
}

/** Text of the first Gemini candidate (structured output is JSON text). */
export function extractGeminiText(data: any): string | undefined {
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p?.text ?? '').join('');
  return text || undefined;
}
