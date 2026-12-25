import { t } from '../i18n/core';
import { getLang } from '../i18n/lang';

export function todayStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseDay(a).getTime() - parseDay(b).getTime()) / 86400000);
}

export function formatDay(s: string): string {
  const d = parseDay(s);
  const today = todayStr();
  if (s === today) return t('common.today');
  if (s === addDays(today, 1)) return t('common.tomorrow');
  if (s === addDays(today, -1)) return t('common.yesterday');
  const wd = t('common.weekdays').split(',')[d.getDay()];
  const mon = t('common.months').split(',')[d.getMonth()];
  return getLang() === 'en' ? `${wd}, ${mon} ${d.getDate()}` : `${wd}, ${d.getDate()} ${mon}`;
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
