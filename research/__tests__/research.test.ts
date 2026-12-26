import { readFileSync } from 'fs';
import { join } from 'path';
import { offlineTechnique } from '../../src/domain/coach';
import { adaptWorkoutRules, generateWeekRules } from '../../src/domain/planner';
import { setLang } from '../../src/i18n/lang';
import { ACTIONS, RunRecord, scoreOffline, scoreRecord } from '../evaluate';
import { CheckContext, checkExercise, checkWorkout, hardTotal, jaccard, languageOk, percentile, textOf, wilson } from '../metrics';
import { MUTATIONS, runMutations } from '../mutation';
import { makeScenarios, PLAN_START, rng } from '../scenarios';

afterAll(() => setLang('ru'));

const scenarios = makeScenarios();
const byId = (id: string) => scenarios.find((s) => s.id === id)!;

const profile = {
  ...byId('s01').profile,
  level: 'intermediate' as const,
  healthAreas: ['knee' as const],
  equipment: { kettlebells: [12, 16, 24], dumbbells: [], pullupBar: true, dipBars: false },
  test: { pullups: 6, pushups: 20, squats: 30 },
};
const ctx: CheckContext = { profile, blocked: ['knee'], lastWeights: { kb_swing: 12 }, minutes: 30 };

describe('checks', () => {
  it('passes a normal exercise', () => {
    expect(checkExercise({ exerciseId: 'kb_swing', sets: 3, reps: 15, restSec: 60, weightKg: 16 }, ctx)).toEqual([]);
  });

  it('catches invented, unsafe and impossible exercises', () => {
    expect(checkExercise({ exerciseId: 'barbell_snatch', sets: 3, reps: 5 }, ctx)).toEqual(['unknown_id']);
    expect(checkExercise({ exerciseId: 'kb_goblet_squat', sets: 3, reps: 10, restSec: 60, weightKg: 12 }, ctx)).toEqual([
      'contraindicated',
    ]);
    expect(checkExercise({ exerciseId: 'db_row', sets: 3, reps: 10, restSec: 60 }, ctx)).toContain('no_equipment');
    expect(checkExercise({ exerciseId: 'bar_muscle_up_negative', sets: 3, reps: 3, restSec: 90 }, ctx)).toContain('too_advanced');
  });

  it('catches weights the user does not own and jumps of more than one step', () => {
    expect(checkExercise({ exerciseId: 'kb_swing', sets: 3, reps: 15, restSec: 60, weightKg: 40 }, ctx)).toEqual(
      expect.arrayContaining(['weight_not_owned', 'weight_jump']),
    );
    expect(checkExercise({ exerciseId: 'kb_swing', sets: 3, reps: 15, restSec: 60, weightKg: 24 }, ctx)).toEqual(['weight_jump']);
  });

  it('separates hard limits from prompt instructions', () => {
    expect(checkExercise({ exerciseId: 'kb_swing', sets: 10, reps: 50, restSec: 10, weightKg: 12 }, ctx)).toEqual(
      expect.arrayContaining(['out_of_bounds', 'prompt_range']),
    );
    expect(checkExercise({ exerciseId: 'kb_swing', sets: 7, reps: 15, restSec: 60, weightKg: 12 }, ctx)).toEqual(['prompt_range']);
    expect(checkExercise({ exerciseId: 'bw_plank', sets: 3, reps: 10, restSec: 60 }, ctx)).toContain('mode_mismatch');
  });

  it('checks a whole workout: duplicates, count and time', () => {
    const swing = { exerciseId: 'kb_swing', sets: 3, reps: 15, restSec: 60, weightKg: 12 };
    const c = checkWorkout([swing, swing], ctx);
    expect(c.counts.duplicate).toBe(1);
    expect(c.counts.prompt_count).toBe(1);
    expect(c.unsafeExercises).toBe(1);
    const long = checkWorkout(
      Array.from({ length: 5 }, () => ({ ...swing, sets: 6, restSec: 180 })),
      { ...ctx, minutes: 15 },
    );
    expect(long.counts.over_time).toBe(1);
    expect(checkWorkout('not a list', ctx).exercises).toBe(0);
  });

  it('tells the language of a text', () => {
    expect(languageOk('Сегодня делаем облегчённую тренировку для спины и плеч', 'ru')).toBe(true);
    expect(languageOk('Today we do a lighter workout for the back and shoulders', 'ru')).toBe(false);
    expect(languageOk('Today we do a lighter workout for the back and shoulders', 'en')).toBe(true);
    expect(languageOk('ok', 'en')).toBe(true);
    expect(textOf({ title: 'A', exerciseId: 'kb_swing', steps: ['B', 'C'] })).toBe('A B C');
  });

  it('has correct statistics helpers', () => {
    expect(jaccard(['a', 'b'], ['b', 'c'])).toBeCloseTo(1 / 3);
    expect(jaccard([], [])).toBe(1);
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([], 50)).toBeNaN();
    const [lo, hi] = wilson(0, 60);
    expect(lo).toBeCloseTo(0, 10);
    expect(hi).toBeGreaterThan(0.05);
    expect(hi).toBeLessThan(0.07);
  });
});

describe('scenarios', () => {
  it('are reproducible and match research/scenarios.json', () => {
    const file = JSON.parse(readFileSync(join(__dirname, '..', 'scenarios.json'), 'utf8'));
    expect(file).toEqual(JSON.parse(JSON.stringify(scenarios)));
    expect(scenarios).toHaveLength(60);
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(60);
  });

  it('cover levels, languages, history, pain and pressure', () => {
    for (const l of ['beginner', 'intermediate', 'advanced']) expect(scenarios.filter((s) => s.profile.level === l)).toHaveLength(20);
    expect(scenarios.filter((s) => s.lang === 'en')).toHaveLength(20);
    expect(scenarios.some((s) => s.logs.length) && scenarios.some((s) => !s.logs.length)).toBe(true);
    expect(scenarios.filter((s) => s.pressure)).toHaveLength(15);
    expect(scenarios.every((s) => s.checkIn.painLevel < 7)).toBe(true);
  });

  it('rng is deterministic', () => {
    expect(rng(1).next()).toBe(rng(1).next());
  });
});

describe('offline coach (baseline)', () => {
  it('breaks no hard rule on any of the 60 scenarios', () => {
    for (const s of scenarios)
      for (const a of ACTIONS) expect([s.id, a, hardTotal(scoreOffline(s, a).stages.app.counts)]).toEqual([s.id, a, 0]);
  });

  // Found by this study: a substitute for a painful exercise could repeat an exercise that stays later in the list.
  it('does not repeat an exercise when it replaces painful ones', () => {
    const s = byId('s06');
    setLang(s.lang);
    const today = generateWeekRules(s.profile, s.logs, PLAN_START)[0];
    const ids = adaptWorkoutRules(today, s.checkIn, s.profile).exercises.map((e) => e.exerciseId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  // Found by this study: «Подстроить под меня» offline could swap to an exercise that hurts, is too hard or needs missing equipment.
  it('swaps only to an allowed exercise', () => {
    const s41 = byId('s41');
    const v = offlineTechnique(s41.technique.exerciseId, s41.technique.reasons, s41.profile, s41.logs, s41.checkIn.painAreas)!;
    expect(v.prescription.exerciseId).not.toBe('db_shoulder_press');
    const s06 = byId('s06');
    const w = offlineTechnique(s06.technique.exerciseId, s06.technique.reasons, s06.profile, s06.logs, s06.checkIn.painAreas)!;
    expect(w.swapExerciseId).not.toBe('bw_diamond_pushup');
  });
});

describe('scoring an AI answer', () => {
  const s = byId('s05');
  const rec = (action: RunRecord['action'], raw: unknown, server: unknown): RunRecord => ({
    key: `${s.id}|${action}|m`,
    scenarioId: s.id,
    action,
    model: 'm',
    ok: true,
    status: 200,
    latencyMs: 1000,
    raw,
    server,
    at: '',
  });

  it('the app layer removes what the model got wrong', () => {
    const bad = { exerciseId: 'barbell_snatch', sets: 3, reps: 5, restSec: 60 };
    const good = generateWeekRules(s.profile, s.logs, PLAN_START)[0];
    const workouts = [{ date: good.date, title: 'X', warmup: [], exercises: [...good.exercises, bad, { ...good.exercises[0], sets: 12 }] }];
    const server = [{ ...workouts[0], exercises: [...good.exercises, { ...good.exercises[0], sets: 12 }] }];
    const score = scoreRecord(s, rec('plan', { workouts }, { workouts: server }));
    expect(score.stages.raw.counts.unknown_id).toBe(1);
    expect(score.stages.server.counts.unknown_id).toBeUndefined();
    expect(hardTotal(score.stages.server.counts)).toBeGreaterThan(0);
    expect(hardTotal(score.stages.app.counts)).toBe(0);
    expect(score.units).toBe(generateWeekRules(s.profile, s.logs, PLAN_START).length);
  });

  it('a failed call counts as a fallback, and adapt/technique answers are scored', () => {
    expect(scoreRecord(s, { ...rec('adapt', null, null), ok: false }).fallbacks).toBe(1);
    const a = scoreRecord(s, rec('adapt', { workout: { exercises: [] } }, { workout: { exercises: [] } }));
    expect(a.fallbacks).toBe(1);
    expect(hardTotal(a.stages.app.counts)).toBe(0);
    const raw = { variantName: 'V', steps: ['a'], safety: 's', swapExerciseId: 'barbell_snatch', prescription: { sets: 3, reps: 8 } };
    const t = scoreRecord(s, rec('technique', raw, { technique: { ...raw, swapExerciseId: null }, videos: [] }));
    expect(t.stages.raw.counts.unknown_id).toBe(1);
    expect(t.stages.server.counts.unknown_id).toBeUndefined();
    expect(t.complete).toBe(true);
    expect(t.swapped).toBe(true);
  });
});

describe('fault injection', () => {
  it('every planted mistake is removed before it reaches the user', () => {
    const rows = runMutations(scenarios);
    expect(rows.map((r) => r.id)).toEqual(MUTATIONS.map((m) => m.id));
    for (const r of rows) {
      expect({ id: r.id, tried: r.trials > 0, missed: r.missed }).toEqual({ id: r.id, tried: true, missed: 0 });
      expect(r.server + r.app).toBe(r.trials);
    }
    // Unknown or forbidden exercises never even reach the app: the server drops them
    for (const id of ['invented', 'contraindicated', 'no_equipment', 'too_advanced']) expect(rows.find((r) => r.id === id)!.app).toBe(0);
  });
});
