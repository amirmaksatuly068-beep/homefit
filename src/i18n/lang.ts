/**
 * Current interface language. Kept outside React and the store so that domain code
 * (planner, offline coach, exercise catalog) can use it without import cycles.
 * Default is Russian; the app sets the real language at startup (app/_layout.tsx).
 */
export type Lang = 'ru' | 'en';
export const LANGS: Lang[] = ['ru', 'en'];

let current: Lang = 'ru';
const listeners = new Set<() => void>();

/** Russian for Russian-speaking locales (and neighbours where Russian is widely used), English otherwise. */
export function detectLang(locale?: string): Lang {
  let l = locale;
  try {
    if (!l && typeof navigator !== 'undefined' && typeof navigator.language === 'string') l = navigator.language;
    if (!l) l = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    /* no Intl */
  }
  return /^(ru|be|uk|kk|ky|uz|tg|hy|az|ka)\b/i.test(l ?? '') ? 'ru' : 'en';
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = lang;
  if (lang === current) return;
  current = lang;
  listeners.forEach((fn) => fn());
}

export function subscribeLang(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Picks the value for the current language: pick({ ru: 'Привет', en: 'Hi' }). */
export function pick<T>(v: Record<Lang, T>): T {
  return v[current];
}
