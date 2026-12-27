/** Public reviews: feedback whose authors agreed to show it. Read through the public_reviews view (no user id). */
import { supabase } from './supabase';

export type Review = { id: string; rating: number; message: string; lang: 'ru' | 'en' | null; createdAt: string };

/** Keeps only well-formed rows and clamps the rating, so a strange server answer cannot break the screen. */
export function normalizeReviews(rows: unknown): Review[] {
  if (!Array.isArray(rows)) return [];
  const out: Review[] = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const message = typeof o.message === 'string' ? o.message.trim() : '';
    const rating = Math.round(Number(o.rating));
    if (!message || !(rating >= 1 && rating <= 5) || typeof o.id !== 'string') continue;
    out.push({
      id: o.id,
      rating,
      message: message.slice(0, 1000),
      lang: o.lang === 'ru' || o.lang === 'en' ? o.lang : null,
      createdAt: typeof o.created_at === 'string' ? o.created_at : '',
    });
  }
  return out;
}

export function averageRating(list: Review[]): number {
  if (list.length === 0) return 0;
  return Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10;
}

/** Returns null when the list cannot be loaded (offline, no server). */
export async function fetchReviews(): Promise<Review[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('public_reviews')
      .select('id, rating, message, lang, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return null;
    return normalizeReviews(data);
  } catch {
    return null;
  }
}
