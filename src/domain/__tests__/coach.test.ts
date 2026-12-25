import {
  applyProposalToPlan,
  buildProposal,
  describeChange,
  isProposalFresh,
  matchExercise,
  offlineReply,
  withFallback,
  youtubeSearchUrl,
} from '../coach';
import { PlannedWorkout, Profile } from '../types';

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

const workout = (id: string, date: string, status: PlannedWorkout['status'] = 'planned'): PlannedWorkout => ({
  id,
  date,
  title: 'Тренировка ' + id,
  focus: ['full'],
  warmup: [],
  exercises: [
    { exerciseId: 'bar_pullup', sets: 4, reps: 6, restSec: 90 },
    { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 16, restSec: 60 },
    { exerciseId: 'bw_pushup', sets: 3, reps: 12, restSec: 60 },
  ],
  estMinutes: 30,
  source: 'rules',
  status,
});

const plan = [workout('a', '2026-12-18', 'done'), workout('b', '2026-12-21'), workout('c', '2026-12-23')];
const TODAY = '2026-12-19';

describe('видео', () => {
  it('ссылка на поиск YouTube всегда добавляется и корректно кодируется', () => {
    const list = withFallback([], 'Махи гирей');
    expect(list).toHaveLength(1);
    expect(list[0].isSearch).toBe(true);
    expect(list[0].url).toBe(youtubeSearchUrl('Махи гирей техника выполнения'));
    expect(list[0].url).toContain('%D0%9C'); // «М» закодирована
  });

  it('отбрасывает не-YouTube ссылки и ограничивает до 3 видео + поиск', () => {
    const vids = [
      { title: 'evil', url: 'https://evil.example/x' },
      ...Array.from({ length: 5 }, (_, i) => ({ title: `v${i}`, url: `https://www.youtube.com/watch?v=${i}` })),
    ];
    const list = withFallback(vids, 'Подтягивания');
    expect(list.map((v) => v.title)).toEqual(['v0', 'v1', 'v2', expect.stringContaining('Подтягивания')]);
  });
});

describe('поиск упражнения по тексту', () => {
  it('находит упражнение по разговорной фразе', () => {
    expect(matchExercise('как правильно делать махи гирей?')?.id).toMatch(/^kb_swing/);
    expect(matchExercise('расскажи про турецкий подъём')?.id).toBe('kb_turkish_getup');
    expect(matchExercise('ягодичный мостик')?.id).toBe('bw_glute_bridge');
  });

  it('не находит ничего в вопросе не про упражнение', () => {
    expect(matchExercise('что поесть вечером')).toBeUndefined();
    expect(matchExercise('что делать при боли')).toBeUndefined();
    expect(matchExercise('После тренировок что-то побаливает. Что делать и стоит ли менять план?')).toBeUndefined();
  });
});

describe('предложения ИИ', () => {
  it('берёт только будущие запланированные тренировки и проверяет упражнения', () => {
    const p = buildProposal(
      [
        { date: '2026-12-18', reason: 'прошлая', exercises: [{ exerciseId: 'bw_squat', sets: 3, reps: 10, restSec: 60 }] },
        {
          date: '2026-12-21',
          reason: 'RPE 10 → легче',
          exercises: [
            { exerciseId: 'bar_pullup', sets: 3, reps: 4, restSec: 120 },
            { exerciseId: 'kb_swing', sets: 3, reps: 12, weightKg: 16, restSec: 60 },
            { exerciseId: 'fake_exercise', sets: 3, reps: 10, restSec: 60 },
          ],
        },
      ],
      'Снижаю нагрузку',
      plan,
      profile,
      [],
      TODAY,
      'p1',
    );
    expect(p).not.toBeNull();
    expect(p!.status).toBe('pending');
    expect(p!.changes).toHaveLength(1);
    expect(p!.changes[0].workoutId).toBe('b');
    expect(p!.changes[0].after.map((e) => e.exerciseId)).toEqual(['bar_pullup', 'kb_swing']);
  });

  it('вес приводится к реальному инвентарю и растёт максимум на ступень', () => {
    const logs = [
      {
        id: 'l1',
        planId: 'a',
        date: '2026-12-18',
        title: 't',
        startedAt: '',
        finishedAt: '',
        durationMin: 30,
        exercises: [{ exerciseId: 'kb_swing', target: { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 12, restSec: 60 }, sets: [] }],
        rpe: 5,
        difficulty: 'easy' as const,
        failedExerciseIds: [],
        comment: '',
        volumeKg: 0,
        totalReps: 0,
      },
    ];
    const p = buildProposal(
      [
        {
          date: '2026-12-21',
          reason: 'легко',
          exercises: [
            { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 32, restSec: 60 },
            { exerciseId: 'bw_pushup', sets: 4, reps: 12, restSec: 60 },
          ],
        },
      ],
      '',
      plan,
      profile,
      logs,
      TODAY,
      'p2',
    );
    expect(p!.changes[0].after.find((e) => e.exerciseId === 'kb_swing')?.weightKg).toBe(16);
  });

  it('возвращает null, если ничего не меняется', () => {
    const same = plan[1].exercises;
    expect(buildProposal([{ date: '2026-12-21', reason: '', exercises: same }], '', plan, profile, [], TODAY, 'p3')).toBeNull();
    expect(buildProposal([], '', plan, profile, [], TODAY, 'p4')).toBeNull();
    expect(buildProposal(undefined, '', plan, profile, [], TODAY, 'p5')).toBeNull();
  });

  it('применение меняет только нужную тренировку', () => {
    const p = buildProposal(
      [{ date: '2026-12-23', reason: 'короче', exercises: plan[2].exercises.slice(0, 2).map((e) => ({ ...e, sets: 2 })) }],
      '',
      plan,
      profile,
      [],
      TODAY,
      'p6',
    )!;
    const next = applyProposalToPlan(plan, p);
    expect(next[0]).toBe(plan[0]);
    expect(next[1]).toBe(plan[1]);
    expect(next[2].exercises).toHaveLength(2);
    expect(next[2].adapted).toBe(true);
    expect(next[2].source).toBe('ai');
    expect(describeChange(plan[2].exercises, next[2].exercises).length).toBeGreaterThan(0);
  });

  it('устаревшее предложение не применяется', () => {
    const p = buildProposal(
      [{ date: '2026-12-23', reason: 'короче', exercises: plan[2].exercises.slice(0, 2).map((e) => ({ ...e, sets: 2 })) }],
      '',
      plan,
      profile,
      [],
      TODAY,
      'p7',
    )!;
    expect(isProposalFresh(plan, p)).toBe(true);
    // пользователь успел поменять тренировку сам
    const changed = plan.map((w) => (w.id === 'c' ? { ...w, exercises: [w.exercises[2]] } : w));
    expect(isProposalFresh(changed, p)).toBe(false);
    expect(applyProposalToPlan(changed, p)).toEqual(changed);
  });

  it('не предлагает упражнения на то, что сегодня болит', () => {
    const p = buildProposal(
      [
        {
          date: '2026-12-21',
          reason: 'ноги',
          exercises: [
            { exerciseId: 'bw_squat', sets: 3, reps: 15, restSec: 60 },
            { exerciseId: 'bw_pushup', sets: 3, reps: 10, restSec: 60 },
            { exerciseId: 'kb_swing', sets: 3, reps: 12, weightKg: 16, restSec: 60 },
          ],
        },
      ],
      '',
      plan,
      profile,
      [],
      TODAY,
      'p8',
      { painAreas: ['knee'] },
    );
    expect(p!.changes[0].after.map((e) => e.exerciseId)).not.toContain('bw_squat');
  });

  it('разбор отзыва не трогает день тренировки и раньше', () => {
    const raw = [{ date: '2026-12-21', reason: 'x', exercises: plan[1].exercises.map((e) => ({ ...e, sets: 2 })) }];
    expect(buildProposal(raw, '', plan, profile, [], TODAY, 'p9', { afterDate: '2026-12-21' })).toBeNull();
    expect(buildProposal(raw, '', plan, profile, [], TODAY, 'p10', { afterDate: '2026-12-20' })).not.toBeNull();
  });

  it('сегодняшняя подстроенная под самочувствие тренировка не меняется', () => {
    const today = [{ ...workout('t', TODAY), adapted: true }];
    const raw = [{ date: TODAY, reason: 'x', exercises: today[0].exercises.map((e) => ({ ...e, sets: 2 })) }];
    expect(buildProposal(raw, '', today, profile, [], TODAY, 'p11')).toBeNull();
  });
});

describe('без ИИ', () => {
  it('отвечает техникой из каталога и ссылкой на видео', () => {
    const r = offlineReply('как делать подтягивания', 'bar_pullup');
    expect(r.text).toContain('Подтягивания');
    expect(r.videos?.[0].isSearch).toBe(true);
  });

  it('объясняет, что ИИ не подключён, если упражнение не найдено', () => {
    expect(offlineReply('сколько пить воды').text).toContain('не подключён');
  });
});
