/**
 * Переводы без React (их использует и логика в src/domain).
 * t('ключ', {подстановки}) берёт строку текущего языка (ru — эталон, en — перевод).
 */
import type { Category, Difficulty, EquipmentType, Goal, HealthArea, Level, Muscle } from '../domain/types';
import { en } from './en';
import { getLang, Lang } from './lang';
import { Dict, Key, ru } from './ru';

export type { Key } from './ru';

const DICTS: Record<Lang, Dict> = { ru, en };

export type Params = Record<string, string | number>;

/** Строка текущего языка. Нет перевода — русская, нет ключа — сам ключ. */
export function t(key: Key, params?: Params, lang: Lang = getLang()): string {
  const s = DICTS[lang][key] ?? ru[key] ?? key;
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, name: string) => (params[name] != null ? String(params[name]) : m));
}

/** Форма слова для числа: для ru 3 формы (1 | 2–4 | 5+), для en 2 (1 | many). */
export function plural(n: number, forms: string, lang: Lang = getLang()): string {
  const f = forms.split('|');
  if (lang === 'en' || f.length === 2) return Math.abs(n) === 1 ? f[0] : (f[1] ?? f[0]);
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return f[2];
  if (b > 1 && b < 5) return f[1];
  if (b === 1) return f[0];
  return f[2];
}

/** «3 тренировки» / «3 workouts». */
export function countOf(n: number, unit: 'unit.workouts' | 'unit.exercises' | 'unit.weeks'): string {
  return `${n} ${plural(n, t(unit))}`;
}

/** Таблица «значение → подпись», которая всегда отдаёт подпись текущего языка. */
function labels<K extends string>(prefix: string, keys: readonly K[]): Record<K, string> {
  return new Proxy({} as Record<K, string>, {
    get: (_o, k) => (typeof k === 'string' ? t(`${prefix}.${k}` as Key) : undefined),
    ownKeys: () => [...keys],
    getOwnPropertyDescriptor: (_o, k) =>
      typeof k === 'string' && (keys as readonly string[]).includes(k)
        ? { enumerable: true, configurable: true, value: t(`${prefix}.${k}` as Key) }
        : undefined,
  });
}

const LEVELS = ['beginner', 'intermediate', 'advanced'] as const satisfies readonly Level[];
const GOALS = ['strength', 'muscle', 'endurance', 'fatloss', 'skills'] as const satisfies readonly Goal[];
const EQUIPMENT = ['kettlebell', 'dumbbell', 'pullup_bar', 'dip_bars', 'bodyweight'] as const satisfies readonly EquipmentType[];
const CATEGORIES = ['push', 'pull', 'legs', 'core', 'full', 'skill'] as const satisfies readonly Category[];
const MUSCLES = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'core',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
  'full_body',
] as const satisfies readonly Muscle[];
const HEALTH = [
  'knee',
  'lower_back',
  'shoulder',
  'elbow',
  'wrist',
  'neck',
  'hip',
  'ankle',
  'heart',
  'hypertension',
] as const satisfies readonly HealthArea[];
const DIFFICULTIES = ['easy', 'ok', 'hard', 'too_hard'] as const satisfies readonly Difficulty[];

export const LEVEL_LABEL = labels<Level>('level', LEVELS);
export const LEVEL_HINT = labels<Level>('levelHint', LEVELS);
export const GOAL_LABEL = labels<Goal>('goal', GOALS);
export const EQUIPMENT_LABEL = labels<EquipmentType>('equipment', EQUIPMENT);
export const CATEGORY_LABEL = labels<Category>('category', CATEGORIES);
export const MUSCLE_LABEL = labels<Muscle>('muscle', MUSCLES);
export const HEALTH_LABEL = labels<HealthArea>('health', HEALTH);
export const DIFFICULTY_LABEL = labels<Difficulty>('difficulty', DIFFICULTIES);

export const PAIN_AREAS: HealthArea[] = ['knee', 'lower_back', 'shoulder', 'elbow', 'wrist', 'neck', 'hip', 'ankle'];
