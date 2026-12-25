/**
 * Translations: the English dictionary and catalog are complete, and the app logic
 * (dates, offline coach, plan texts, safety) really switches language.
 */
import { checkRedFlags, medicalDisclaimer } from '../../domain/safety';
import { isVariantNote, matchExercise, offlineReply, offlineTechnique, variantNote } from '../../domain/coach';
import { EXERCISES, getExercise, listExercises, warmupGeneral } from '../../domain/exercises';
import { EXERCISES_EN } from '../../domain/exercises.en';
import { generateWeekRules } from '../../domain/planner';
import { CheckIn, Profile } from '../../domain/types';
import { addDays, formatDay, todayStr } from '../../lib/utils';
import { countOf, DIFFICULTY_LABEL, HEALTH_LABEL, LEVEL_LABEL, plural, t } from '../core';
import { en } from '../en';
import { detectLang, getLang, setLang, subscribeLang } from '../lang';
import { ru } from '../ru';

afterEach(() => setLang('ru'));

const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  it('English has every key, nothing extra, and nothing empty', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ru).sort());
    for (const [k, v] of Object.entries(en)) expect([k, v.trim().length > 0]).toEqual([k, true]);
  });

  it('English uses the same {placeholders} as Russian', () => {
    for (const k of Object.keys(ru) as (keyof typeof ru)[]) expect([k, params(en[k])]).toEqual([k, params(ru[k])]);
  });

  it('English texts contain no Cyrillic (except the language name)', () => {
    for (const [k, v] of Object.entries(en)) if (k !== 'lang.ru') expect([k, /[а-яё]/i.test(v)]).toEqual([k, false]);
  });

  it('plural forms: 3 in Russian, 2 in English', () => {
    expect(ru['unit.workouts'].split('|')).toHaveLength(3);
    expect(en['unit.workouts'].split('|')).toHaveLength(2);
  });
});

describe('t() and plural()', () => {
  it('fills placeholders and keeps unknown ones', () => {
    expect(t('today.hello', { name: 'Аня' })).toBe('Привет, Аня!');
    expect(t('today.hello')).toBe('Привет, {name}!');
    expect(t('today.hello', { name: 'Ann' }, 'en')).toBe('Hi, Ann!');
  });

  it('follows the current language', () => {
    setLang('en');
    expect(t('tab.today')).toBe('Today');
    setLang('ru');
    expect(t('tab.today')).toBe('Сегодня');
  });

  it('Russian plural rules', () => {
    const f = 'тренировка|тренировки|тренировок';
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => plural(n, f, 'ru'))).toEqual([
      'тренировка',
      'тренировки',
      'тренировок',
      'тренировок',
      'тренировок',
      'тренировка',
      'тренировки',
      'тренировок',
      'тренировок',
    ]);
  });

  it('English plural rules', () => {
    expect(plural(1, 'workout|workouts', 'en')).toBe('workout');
    expect(plural(0, 'workout|workouts', 'en')).toBe('workouts');
    setLang('en');
    expect(countOf(3, 'unit.exercises')).toBe('3 exercises');
  });

  it('label tables switch language and can be listed', () => {
    expect(LEVEL_LABEL.beginner).toBe('Новичок');
    setLang('en');
    expect(LEVEL_LABEL.beginner).toBe('Beginner');
    expect(HEALTH_LABEL.lower_back).toBe('Lower back');
    expect(Object.keys(DIFFICULTY_LABEL)).toEqual(['easy', 'ok', 'hard', 'too_hard']);
  });
});

describe('language detection', () => {
  it('Russian for Russian-speaking locales, English otherwise', () => {
    expect(detectLang('ru-RU')).toBe('ru');
    expect(detectLang('kk-KZ')).toBe('ru');
    expect(detectLang('uk')).toBe('ru');
    expect(detectLang('en-US')).toBe('en');
    expect(detectLang('de-DE')).toBe('en');
  });

  it('notifies subscribers only on a real change', () => {
    const fn = jest.fn();
    const off = subscribeLang(fn);
    setLang('ru');
    expect(fn).not.toHaveBeenCalled();
    setLang('en');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(getLang()).toBe('en');
    off();
  });
});

describe('English exercise catalog', () => {
  it('covers every exercise with the same number of steps and tips', () => {
    for (const ex of EXERCISES) {
      const e = EXERCISES_EN[ex.id];
      expect([ex.id, !!e]).toEqual([ex.id, true]);
      expect([ex.id, e.steps.length]).toEqual([ex.id, ex.steps.length]);
      expect([ex.id, e.tips?.length ?? 0]).toEqual([ex.id, ex.tips?.length ?? 0]);
      expect([ex.id, /[а-яё]/i.test(JSON.stringify(e))]).toEqual([ex.id, false]);
    }
    expect(Object.keys(EXERCISES_EN).sort()).toEqual(EXERCISES.map((e) => e.id).sort());
  });

  it('getExercise and listExercises follow the language, numbers stay the same', () => {
    expect(getExercise('kb_swing')!.name).toBe('Махи гирей двумя руками');
    setLang('en');
    const ex = getExercise('kb_swing')!;
    expect(ex.name).toBe('Two-hand kettlebell swing');
    expect(ex.contraindications).toEqual(getExercise('kb_swing', 'ru')!.contraindications);
    expect(listExercises().every((e) => !/[а-яё]/i.test(e.name))).toBe(true);
    expect(warmupGeneral().join(' ')).not.toMatch(/[а-яё]/i);
  });
});

describe('logic texts follow the language', () => {
  const profile: Profile = {
    name: 'T',
    level: 'beginner',
    goals: ['strength'],
    age: null,
    weightKg: null,
    heightCm: null,
    daysPerWeek: 3,
    minutesPerSession: 45,
    equipment: { kettlebells: [12], dumbbells: [], pullupBar: true, dipBars: false },
    healthAreas: [],
    healthNotes: '',
    test: { pullups: 3, pushups: 10, squats: 20 },
    createdAt: '2026-01-01',
  };

  it('dates', () => {
    const today = todayStr();
    expect(formatDay(today)).toBe('Сегодня');
    setLang('en');
    expect(formatDay(today)).toBe('Today');
    expect(formatDay(addDays(today, 1))).toBe('Tomorrow');
    expect(formatDay(addDays(today, 5))).toMatch(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
  });

  it('rule-based plan titles, warm-up and explanation', () => {
    setLang('en');
    const week = generateWeekRules(profile, []);
    const text = JSON.stringify(week.map((w) => [w.title, w.warmup, w.explanation]));
    expect(text).not.toMatch(/[а-яё]/i);
  });

  it('offline coach answers and finds exercises by English or Russian name', () => {
    setLang('en');
    expect(matchExercise('how to do a kettlebell swing')?.id).toMatch(/^kb_swing/);
    expect(matchExercise('как делать махи гирей')?.id).toMatch(/^kb_swing/);
    const r = offlineReply('kettlebell swing');
    expect(r.text).toContain('Technique:');
    expect(r.text).not.toMatch(/[а-яё]/i);
    expect(offlineReply('hello').text).toContain('not connected');
  });

  it('offline technique variant in English', () => {
    setLang('en');
    const v = offlineTechnique('kb_swing', ['heavy', 'range'], profile, [])!;
    expect(JSON.stringify(v)).not.toMatch(/[а-яё]/i);
    expect(isVariantNote(v.prescription.note)).toBe(true);
  });

  it('variant notes are recognised in both languages', () => {
    expect(isVariantNote(variantNote('Отжимания от дивана'))).toBe(true);
    setLang('en');
    expect(isVariantNote(variantNote('Sofa push-ups'))).toBe(true);
    expect(isVariantNote('Мой вариант: старое')).toBe(true);
    expect(isVariantNote('+1 rep from last time')).toBe(false);
    expect(isVariantNote(undefined)).toBe(false);
  });

  it('red flags and disclaimer in English', () => {
    setLang('en');
    const c: CheckIn = {
      date: todayStr(),
      sleep: 4,
      energy: 4,
      stress: 2,
      soreness: 1,
      painAreas: [],
      painLevel: 0,
      minutesAvailable: 45,
      note: 'I feel dizzy today',
    };
    const flag = checkRedFlags(c);
    expect(flag.stop).toBe(true);
    expect(flag.reason).toContain('see a doctor');
    expect(checkRedFlags({ ...c, note: 'focus on chest day' }).stop).toBe(false);
    expect(medicalDisclaimer()).toContain('does not replace');
  });
});
