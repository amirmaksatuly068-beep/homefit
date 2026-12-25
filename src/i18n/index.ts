/**
 * Всё для переводов в одном месте. В компонентах: const { t } = useT() — экран перерисуется при смене языка.
 */
import { useSyncExternalStore } from 'react';
import { Key, Params, t } from './core';
import { getLang, subscribeLang } from './lang';
import { getThemeVersion, subscribeTheme } from '../theme';

export * from './core';
export { detectLang, getLang, LANGS, pick, setLang, subscribeLang } from './lang';
export type { Lang } from './lang';

/**
 * Хук: t и текущий язык. Он же подписывает экран на смену темы: цвета читаются при отрисовке,
 * поэтому экран просто перерисовывается с новыми colors.
 */
export function useT() {
  const lang = useSyncExternalStore(subscribeLang, getLang, getLang);
  useSyncExternalStore(subscribeTheme, getThemeVersion, getThemeVersion);
  return { t: (key: Key, params?: Params) => t(key, params, lang), lang };
}
