/**
 * Всё для переводов в одном месте. В компонентах: const { t } = useT() — экран перерисуется при смене языка.
 */
import { useSyncExternalStore } from 'react';
import { Key, Params, t } from './core';
import { getLang, subscribeLang } from './lang';

export * from './core';
export { detectLang, getLang, LANGS, pick, setLang, subscribeLang } from './lang';
export type { Lang } from './lang';

/** Хук: t и текущий язык. */
export function useT() {
  const lang = useSyncExternalStore(subscribeLang, getLang, getLang);
  return { t: (key: Key, params?: Params) => t(key, params, lang), lang };
}
