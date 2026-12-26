/** In-app feedback: validation before it is sent (the database checks the same limits). */

export const FEEDBACK_MAX = 1000;

export interface FeedbackInput {
  rating: number;
  message: string;
  canQuote: boolean;
}

export interface FeedbackRow {
  rating: number;
  message: string;
  can_quote: boolean;
  lang: 'ru' | 'en';
  platform: 'web' | 'android' | 'ios';
  app_version: string;
}

/** Returns the row to store, or null if the input cannot be sent (no stars chosen). */
export function normalizeFeedback(
  input: FeedbackInput,
  meta: { lang: 'ru' | 'en'; platform: string; version: string },
): FeedbackRow | null {
  const rating = Math.round(Number(input.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return null;
  const message = String(input.message ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, FEEDBACK_MAX);
  const platform = meta.platform === 'android' || meta.platform === 'ios' ? meta.platform : 'web';
  return {
    rating,
    message,
    can_quote: !!input.canQuote && message.length > 0,
    lang: meta.lang === 'en' ? 'en' : 'ru',
    platform,
    app_version: String(meta.version).slice(0, 20),
  };
}
