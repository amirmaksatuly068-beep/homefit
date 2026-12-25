import { getExercise } from '../exercises';
import { adaptWorkoutRules, applyProgression, estimateMinutes, generateWeekRules } from '../planner';
import { allowedExercises, checkRedFlags, sanitizeExercises } from '../safety';
import { CheckIn, Profile, WorkoutLog } from '../types';

const base: Profile = {
  name: 'Test',
  level: 'beginner',
  goals: ['muscle'],
  age: 20,
  weightKg: 70,
  heightCm: 178,
  daysPerWeek: 3,
  minutesPerSession: 45,
  equipment: { kettlebells: [], dumbbells: [], pullupBar: false, dipBars: false },
  healthAreas: [],
  healthNotes: '',
  test: { pullups: 0, pushups: 0, squats: 20 },
  createdAt: '2026-01-01',
};

const checkIn: CheckIn = {
  date: '2026-12-17',
  sleep: 4,
  energy: 4,
  stress: 2,
  soreness: 2,
  painAreas: [],
  painLevel: 0,
  minutesAvailable: 45,
  note: '',
};

describe('safety', () => {
  it('новичок без инвентаря получает только упражнения со своим весом', () => {
    const list = allowedExercises(base);
    expect(list.length).toBeGreaterThan(5);
    expect(list.every((e) => e.equipment === 'bodyweight' && e.level === 'beginner')).toBe(true);
  });

  it('при травме колена исключаются упражнения с противопоказанием knee', () => {
    const p: Profile = {
      ...base,
      level: 'advanced',
      healthAreas: ['knee'],
      equipment: { kettlebells: [16, 24], dumbbells: [10], pullupBar: true, dipBars: true },
    };
    const ids = allowedExercises(p).map((e) => e.id);
    expect(ids).not.toContain('kb_goblet_squat');
    expect(ids).not.toContain('bw_squat');
    expect(ids).toContain('kb_swing');
  });

  it('сильная боль и опасные слова останавливают тренировку', () => {
    expect(checkRedFlags({ ...checkIn, painLevel: 8 }).stop).toBe(true);
    expect(checkRedFlags({ ...checkIn, note: 'Болит в груди' }).stop).toBe(true);
    expect(checkRedFlags(checkIn).stop).toBe(false);
  });

  it('санитизация убирает чужие упражнения и подгоняет вес под инвентарь', () => {
    const p: Profile = {
      ...base,
      level: 'intermediate',
      equipment: { kettlebells: [16, 24], dumbbells: [], pullupBar: false, dipBars: false },
    };
    const allowed = new Set(allowedExercises(p).map((e) => e.id));
    const out = sanitizeExercises(
      [
        { exerciseId: 'kb_swing', sets: 30, reps: 200, weightKg: 19, restSec: 1 },
        { exerciseId: 'made_up', sets: 3, reps: 10, restSec: 60 },
        { exerciseId: 'bar_pullup', sets: 3, reps: 5, restSec: 60 },
      ],
      p,
      allowed,
      { kb_swing: 16 },
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ exerciseId: 'kb_swing', sets: 8, reps: 50, weightKg: 16, restSec: 15 });
  });

  it('вес не растёт больше чем на одну ступень', () => {
    const p: Profile = {
      ...base,
      level: 'advanced',
      equipment: { kettlebells: [12, 16, 24, 32], dumbbells: [], pullupBar: false, dipBars: false },
    };
    const allowed = new Set(allowedExercises(p).map((e) => e.id));
    const out = sanitizeExercises([{ exerciseId: 'kb_swing', sets: 3, reps: 10, weightKg: 32, restSec: 60 }], p, allowed, { kb_swing: 12 });
    expect(out[0].weightKg).toBe(16);
  });
});

describe('planner', () => {
  const pro: Profile = {
    ...base,
    level: 'advanced',
    goals: ['strength', 'skills'],
    daysPerWeek: 4,
    minutesPerSession: 60,
    equipment: { kettlebells: [16, 24, 32], dumbbells: [10, 20], pullupBar: true, dipBars: true },
    test: { pullups: 15, pushups: 40, squats: 50 },
  };

  it('генерирует нужное число тренировок, укладывается во время', () => {
    const plan = generateWeekRules(pro, [], '2026-12-14');
    expect(plan).toHaveLength(4);
    for (const w of plan) {
      expect(w.exercises.length).toBeGreaterThanOrEqual(2);
      expect(w.estMinutes).toBeLessThanOrEqual(pro.minutesPerSession + 1);
      for (const pe of w.exercises) {
        const ex = getExercise(pe.exerciseId)!;
        if (pe.weightKg != null) expect([...pro.equipment.kettlebells, ...pro.equipment.dumbbells]).toContain(pe.weightKg);
        expect(ex).toBeDefined();
      }
    }
  });

  it('новичок, не умеющий подтягиваться, не получает подтягивания', () => {
    const p: Profile = { ...base, equipment: { ...base.equipment, pullupBar: true } };
    const plan = generateWeekRules(p, []);
    const ids = plan.flatMap((w) => w.exercises.map((e) => e.exerciseId));
    expect(ids).not.toContain('bar_pullup');
  });

  it('адаптация: короткое время и боль в плече', () => {
    const [w] = generateWeekRules(pro, [], '2026-12-14');
    const adapted = adaptWorkoutRules(w, { ...checkIn, minutesAvailable: 20, painAreas: ['shoulder'], painLevel: 3 }, pro);
    expect(adapted.estMinutes).toBeLessThanOrEqual(22);
    for (const pe of adapted.exercises) expect(getExercise(pe.exerciseId)!.contraindications).not.toContain('shoulder');
  });

  it('адаптация: сильная боль → восстановление', () => {
    const [w] = generateWeekRules(pro, []);
    const adapted = adaptWorkoutRules(w, { ...checkIn, painAreas: ['knee'], painLevel: 9 }, pro);
    expect(adapted.recovery).toBe(true);
    expect(adapted.exercises).toHaveLength(0);
  });

  it('прогрессия: лёгкая тренировка → +1 повтор, провал → меньше', () => {
    const target = { exerciseId: 'bw_pushup', sets: 3, reps: 10, restSec: 60 };
    const mkLog = (rpe: number, reps: number): WorkoutLog => ({
      id: 'l',
      planId: 'p',
      date: '2026-12-10',
      title: 't',
      startedAt: '',
      finishedAt: '',
      durationMin: 30,
      rpe,
      difficulty: 'ok',
      failedExerciseIds: [],
      comment: '',
      volumeKg: 0,
      totalReps: 0,
      exercises: [{ exerciseId: 'bw_pushup', target, sets: [1, 2, 3].map(() => ({ reps, done: true })) }],
    });
    const p = { ...base, test: { ...base.test, pushups: 20 } };
    expect(applyProgression(target, p, [mkLog(6, 10)]).reps).toBe(11);
    expect(applyProgression(target, p, [mkLog(9, 7)]).reps).toBe(8);
  });

  it('оценка длительности растёт с объёмом', () => {
    const a = estimateMinutes([{ exerciseId: 'bw_squat', sets: 2, reps: 10, restSec: 60 }]);
    const b = estimateMinutes([{ exerciseId: 'bw_squat', sets: 5, reps: 10, restSec: 60 }]);
    expect(b).toBeGreaterThan(a);
  });
});
