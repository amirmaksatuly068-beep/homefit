import { buildProposal, offlineTechnique, swapInExercises } from '../coach';
import { defaultPrescription, exerciseWarnings, normalizeCustomExercise, painConflicts, templateToWorkout } from '../custom';
import { getExercise, WARMUP_GENERAL } from '../exercises';
import { CustomTemplate, PlannedWorkout, Profile, WorkoutLog } from '../types';

const profile: Profile = {
  name: 'Test',
  level: 'intermediate',
  goals: ['muscle'],
  age: 20,
  weightKg: 70,
  heightCm: 178,
  daysPerWeek: 3,
  minutesPerSession: 45,
  equipment: { kettlebells: [12, 16, 24], dumbbells: [], pullupBar: true, dipBars: false },
  healthAreas: [],
  healthNotes: '',
  test: { pullups: 8, pushups: 30, squats: 40 },
  createdAt: '2026-01-01',
};

const noBar: Profile = { ...profile, equipment: { kettlebells: [], dumbbells: [], pullupBar: false, dipBars: false } };

const ex = (id: string) => getExercise(id)!;

const logWith = (exerciseId: string, weightKg: number): WorkoutLog => ({
  id: 'l1',
  planId: 'x',
  date: '2026-12-18',
  title: 't',
  startedAt: '',
  finishedAt: '',
  durationMin: 30,
  exercises: [{ exerciseId, target: { exerciseId, sets: 5, reps: 7, weightKg, restSec: 75 }, sets: [{ reps: 7, weightKg, done: true }] }],
  rpe: 7,
  difficulty: 'ok',
  failedExerciseIds: [],
  comment: '',
  volumeKg: 0,
  totalReps: 0,
});

const template: CustomTemplate = {
  id: 't1',
  title: '  ',
  exercises: [
    { exerciseId: 'kb_swing', sets: 50, reps: 15, weightKg: 15, restSec: 5 },
    { exerciseId: 'no_such_exercise', sets: 3, reps: 10, restSec: 60 },
    { exerciseId: 'bw_squat', sets: 3, reps: 20, restSec: 60 },
  ],
  warmup: [],
  createdAt: '',
  updatedAt: '',
};

describe('конструктор: предупреждения', () => {
  it('подходящее упражнение — без предупреждений', () => {
    expect(exerciseWarnings(ex('kb_swing'), profile)).toEqual([]);
  });

  it('нет инвентаря', () => {
    expect(exerciseWarnings(ex('bar_pullup'), noBar).join(' ')).toContain('турника');
  });

  it('ограничения по здоровью из анкеты и из сегодняшнего чек-ина', () => {
    expect(exerciseWarnings(ex('bw_squat'), { ...profile, healthAreas: ['knee'] }).join(' ')).toContain('колени');
    expect(exerciseWarnings(ex('bw_squat'), profile, ['knee']).join(' ')).toContain('колени');
  });

  it('упражнение сложнее уровня', () => {
    expect(exerciseWarnings(ex('bar_pullup'), { ...profile, level: 'beginner' })).toContain('Упражнение сложнее твоего уровня.');
  });
});

describe('конструктор: дозировка', () => {
  it('по умолчанию вес из инвентаря пользователя', () => {
    const pe = defaultPrescription(ex('kb_swing'), profile, []);
    expect([12, 16, 24]).toContain(pe.weightKg);
    expect(pe.sets).toBeGreaterThan(0);
  });

  it('если гири нет — всё равно даёт поле веса', () => {
    expect(defaultPrescription(ex('kb_swing'), noBar, []).weightKg).toBe(8);
  });

  it('берёт то, что было в прошлый раз', () => {
    const pe = defaultPrescription(ex('kb_swing'), profile, [logWith('kb_swing', 24)]);
    expect(pe).toMatchObject({ sets: 5, reps: 7, weightKg: 24, restSec: 75 });
  });

  it('ограничивает нереальные числа и приводит вес к своим гирям', () => {
    const pe = normalizeCustomExercise({ exerciseId: 'kb_swing', sets: 50, reps: 500, weightKg: 15, restSec: 5 }, ex('kb_swing'), profile);
    expect(pe).toMatchObject({ sets: 10, reps: 100, weightKg: 16, restSec: 15 });
  });
});

describe('конструктор: шаблон → тренировка', () => {
  const w = templateToWorkout(template, '2026-12-23', profile, getExercise);

  it('помечается как своя и ссылается на шаблон', () => {
    expect(w.source).toBe('custom');
    expect(w.templateId).toBe('t1');
    expect(w.status).toBe('planned');
    expect(w.date).toBe('2026-12-23');
  });

  it('пустое название и разминка заполняются, неизвестные упражнения отбрасываются', () => {
    expect(w.title).toBe('Моя тренировка');
    expect(w.warmup).toEqual(WARMUP_GENERAL);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['kb_swing', 'bw_squat']);
    expect(w.estMinutes).toBeGreaterThan(0);
  });

  it('тренер (ИИ) не меняет свою тренировку', () => {
    const plan: PlannedWorkout[] = [w];
    const p = buildProposal(
      [
        {
          date: '2026-12-23',
          reason: 'легче',
          exercises: [
            { exerciseId: 'bw_pushup', sets: 2, reps: 5, restSec: 60 },
            { exerciseId: 'bw_squat', sets: 2, reps: 5, restSec: 60 },
          ],
        },
      ],
      '',
      plan,
      profile,
      [],
      '2026-12-22',
      'p1',
    );
    expect(p).toBeNull();
  });

  it('предупреждает, если сегодня болит то, что нагружает упражнение', () => {
    expect(painConflicts(w, ['knee'], getExercise)).toEqual(['Приседания']);
    expect(painConflicts(w, [], getExercise)).toEqual([]);
  });
});

describe('подстроить технику без ИИ', () => {
  it('«тяжело» на махах → становая с гирей на ступень легче', () => {
    const v = offlineTechnique('kb_swing', ['heavy'], profile, [logWith('kb_deadlift', 16)])!;
    expect(v.source).toBe('offline');
    expect(v.swapExerciseId).toBe('kb_deadlift');
    expect(v.prescription.exerciseId).toBe('kb_deadlift');
    expect(v.prescription.weightKg).toBe(12);
    expect(v.prescription.note).toContain('Мой вариант');
    expect(v.steps.length).toBeGreaterThan(0);
    expect(v.videos?.[0].isSearch).toBe(true);
  });

  it('без инвентаря не предлагает упражнение, для которого его тоже нет', () => {
    const v = offlineTechnique('bar_pullup', ['no_equipment'], noBar, [])!;
    if (v.swapExerciseId) expect(getExercise(v.swapExerciseId)!.equipment).not.toBe('pullup_bar');
  });

  it('«хочу сложнее» → следующий шаг прогрессии', () => {
    expect(offlineTechnique('bw_pushup', ['harder'], profile, [])!.swapExerciseId).toBe('bw_diamond_pushup');
  });

  it('при боли — совет обратиться к врачу', () => {
    expect(offlineTechnique('bw_squat', ['pain'], profile, [])!.safety).toContain('врач');
  });

  it('замена в тренировке не создаёт дублей', () => {
    const v = offlineTechnique('kb_swing', ['heavy'], profile, [])!;
    const list = [
      { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 16, restSec: 60 },
      { exerciseId: 'bw_pushup', sets: 3, reps: 12, restSec: 60 },
    ];
    expect(swapInExercises(list, 'kb_swing', v).map((e) => e.exerciseId)).toEqual(['kb_deadlift', 'bw_pushup']);
    expect(swapInExercises(list, 'bar_pullup', v)).toBe(list);
    const withDup = [...list, { exerciseId: 'kb_deadlift', sets: 3, reps: 10, weightKg: 16, restSec: 60 }];
    expect(swapInExercises(withDup, 'kb_swing', v).filter((e) => e.exerciseId === 'kb_deadlift')).toHaveLength(1);
  });
});
