/**
 * AI client tests: the Supabase Edge Function is mocked, so no network and no AI quota is used.
 * They check that every AI answer goes through the safety layer and that every failure
 * falls back to the offline rule-based logic with a clear message.
 */
import { adaptTechnique, findVideos, generatePlan, reviewWorkout, sendChat } from '../ai';
import { PlannedWorkout, Profile, WorkoutLog } from '../../domain/types';
import { addDays, todayStr } from '../utils';
import { setLang } from '../../i18n/lang';

const mockInvoke = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } },
  cloudEnabled: true,
  ensureSession: jest.fn(async () => 'user-1'),
}));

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

const tomorrow = addDays(todayStr(), 1);
const plan: PlannedWorkout[] = [
  {
    id: 'w1',
    date: tomorrow,
    title: 'Full body',
    focus: ['full'],
    warmup: [],
    exercises: [
      { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 16, restSec: 60 },
      { exerciseId: 'bw_pushup', sets: 3, reps: 12, restSec: 60 },
      { exerciseId: 'bar_pullup', sets: 4, reps: 6, restSec: 90 },
    ],
    estMinutes: 30,
    source: 'rules',
    status: 'planned',
  },
];

const serverError = (status: number) => ({
  data: null,
  error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: { status } }),
});

beforeEach(() => {
  mockInvoke.mockReset();
  // The store picks the language from the machine's locale (English on CI): pin Russian
  setLang('ru');
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('chat', () => {
  it('returns the AI reply, video links and a validated plan proposal', async () => {
    mockInvoke.mockResolvedValue({
      data: {
        reply: '  Делай махи бёдрами.  ',
        videos: [{ exerciseId: 'kb_swing', items: [{ title: 'Swing', url: 'https://www.youtube.com/watch?v=abc' }] }],
        changeSummary: 'Легче',
        changes: [
          {
            date: tomorrow,
            reason: 'RPE 10',
            exercises: [
              { exerciseId: 'kb_swing', sets: 3, reps: 12, weightKg: 48, restSec: 60 }, // weight not in inventory
              { exerciseId: 'fake_exercise', sets: 3, reps: 10, restSec: 60 }, // not in the catalog
              { exerciseId: 'bw_pushup', sets: 3, reps: 10, restSec: 60 },
            ],
          },
        ],
      },
      error: null,
    });
    const r = await sendChat([], 'Как делать махи?', profile, [], plan, 'kb_swing');
    expect(r.source).toBe('ai');
    expect(r.text).toBe('Делай махи бёдрами.');
    expect(r.videos?.[0].url).toContain('youtube.com/watch');
    expect(r.videos?.some((v) => v.isSearch)).toBe(true); // a YouTube search link is always added
    const after = r.proposal!.changes[0].after;
    expect(after.map((e) => e.exerciseId)).toEqual(['kb_swing', 'bw_pushup']);
    expect([12, 16, 24]).toContain(after[0].weightKg);
    const body = mockInvoke.mock.calls[0][1].body;
    expect(body.action).toBe('chat');
    expect(body.focusExerciseId).toBe('kb_swing');
  });

  it('explains a daily limit (429) in plain words', async () => {
    mockInvoke.mockResolvedValue(serverError(429));
    const r = await sendChat([], 'привет', profile, [], plan);
    expect(r.source).toBe('offline');
    expect(r.text).toContain('Лимит');
    expect(r.proposal).toBeNull();
  });

  it('says the coach is busy (503: models overloaded or project budget used up), not "no connection"', async () => {
    mockInvoke.mockResolvedValue(serverError(503));
    const r = await sendChat([], 'привет', profile, [], plan);
    expect(r.source).toBe('offline');
    expect(r.text).toContain('Тренер сейчас занят');
    expect(r.text).not.toContain('Не удалось связаться');
  });

  it('retries once when the connection breaks before any answer, but never after a server answer', async () => {
    const lost = { data: null, error: Object.assign(new Error('Failed to send a request'), { name: 'FunctionsFetchError' }) };
    mockInvoke.mockReset();
    mockInvoke.mockResolvedValueOnce(lost).mockResolvedValueOnce({ data: { reply: 'Привет!', changes: [] }, error: null });
    const r = await sendChat([], 'привет', profile, [], plan);
    expect(r.source).toBe('ai');
    expect(mockInvoke).toHaveBeenCalledTimes(2);

    mockInvoke.mockReset();
    mockInvoke.mockResolvedValue(serverError(502));
    await sendChat([], 'привет', profile, [], plan);
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('falls back to the offline reference when the server is unreachable', async () => {
    mockInvoke.mockRejectedValue(new Error('Failed to fetch'));
    const r = await sendChat([], 'как делать подтягивания', profile, [], plan);
    expect(r.text).toContain('Не удалось связаться');
    expect(r.text).toContain('Подтягивания');
  });
});

describe('weekly plan', () => {
  it('sanitizes AI workouts: unknown exercises removed, weights from real inventory', async () => {
    mockInvoke.mockImplementation(
      async (_fn: string, { body }: { body: { draft: { date: string; exercises: { exerciseId: string }[] }[] } }) => ({
        data: {
          coachNote: 'Фокус недели',
          workouts: body.draft.map((d) => ({
            date: d.date,
            title: 'AI ' + d.date,
            warmup: ['Суставы'],
            exercises: [
              { exerciseId: 'kb_swing', sets: 4, reps: 12, weightKg: 32, restSec: 60 },
              { exerciseId: 'not_real', sets: 3, reps: 10, restSec: 60 },
              { exerciseId: 'bw_pushup', sets: 3, reps: 12, restSec: 60 },
              { exerciseId: 'bw_squat', sets: 3, reps: 15, restSec: 60 },
            ],
          })),
        },
        error: null,
      }),
    );
    const r = await generatePlan(profile, []);
    expect(r.source).toBe('ai');
    expect(r.note).toBe('Фокус недели');
    for (const w of r.plan) {
      expect(w.exercises.some((e) => e.exerciseId === 'not_real')).toBe(false);
      const swing = w.exercises.find((e) => e.exerciseId === 'kb_swing');
      if (swing) expect([12, 16, 24]).toContain(swing.weightKg);
      expect(w.estMinutes).toBeLessThanOrEqual(profile.minutesPerSession + 5);
    }
  });

  it('keeps the rule-based workout when the AI returns too few valid exercises', async () => {
    mockInvoke.mockImplementation(async (_fn: string, { body }: { body: { draft: { date: string }[] } }) => ({
      data: {
        workouts: body.draft.map((d) => ({
          date: d.date,
          title: 'bad',
          warmup: [],
          exercises: [{ exerciseId: 'nope', sets: 3, restSec: 60 }],
        })),
      },
      error: null,
    }));
    const r = await generatePlan(profile, []);
    expect(r.plan.every((w) => w.source === 'rules')).toBe(true);
  });

  it('uses the rule-based plan when the AI fails', async () => {
    mockInvoke.mockResolvedValue(serverError(502));
    const r = await generatePlan(profile, []);
    expect(r.source).toBe('rules');
    expect(r.plan.length).toBe(profile.daysPerWeek);
  });
});

describe('videos', () => {
  it('always gives at least a YouTube search link, even on errors', async () => {
    mockInvoke.mockRejectedValue(new Error('offline'));
    const v = await findVideos('kb_swing');
    expect(v).toHaveLength(1);
    expect(v[0].isSearch).toBe(true);
    // Язык интерфейса уходит на сервер, чтобы ИИ отвечал на нём
    expect(mockInvoke).toHaveBeenCalledWith('ai-coach', { body: { action: 'videos', exerciseId: 'kb_swing', lang: 'ru' } });
  });
});

describe('English interface', () => {
  afterEach(() => setLang('ru'));

  it('asks the AI to answer in English and sends English exercise names', async () => {
    setLang('en');
    mockInvoke.mockResolvedValue({ data: { reply: 'Keep your back straight.' }, error: null });
    const r = await sendChat([], 'How do I swing?', profile, [], plan);
    expect(r.text).toBe('Keep your back straight.');
    const body = mockInvoke.mock.calls[0][1].body;
    expect(body.lang).toBe('en');
    expect(body.catalog.find((c: { id: string }) => c.id === 'kb_swing').name).toBe('Two-hand kettlebell swing');
  });

  it('shows English fallback notices', async () => {
    setLang('en');
    mockInvoke.mockResolvedValue(serverError(429));
    const r = await sendChat([], 'hi', profile, [], plan);
    expect(r.text).toContain('used up');
    const t = await adaptTechnique('kb_swing', ['heavy'], '', profile, []);
    expect(t.notice).toContain('guide');
    expect(t.variant!.variantName).toMatch(/[a-z]/i);
    expect(t.variant!.variantName).not.toMatch(/[а-яё]/i);
  });
});

describe('technique adaptation', () => {
  it('accepts a catalog swap and validates the prescription', async () => {
    mockInvoke.mockResolvedValue({
      data: {
        technique: {
          variantName: 'Становая тяга с гирей',
          why: 'Легче',
          setup: 'Гиря на полу',
          amplitude: 'Полная',
          steps: ['Шаг 1', 'Шаг 2', 'Шаг 3'],
          cues: ['Спина прямая'],
          safety: 'Без боли',
          swapExerciseId: 'kb_deadlift',
          prescription: { sets: 40, reps: 500, weightKg: 100, restSec: 5 },
          videoQuery: 'становая с гирей',
        },
        videos: [],
      },
      error: null,
    });
    const { variant, notice } = await adaptTechnique('kb_swing', ['heavy'], 'тяжело', profile, []);
    expect(notice).toBeUndefined();
    expect(variant!.source).toBe('ai');
    expect(variant!.prescription.exerciseId).toBe('kb_deadlift');
    // safety limits from sanitizeExercises (src/domain/safety.ts): 1–8 sets, 1–50 reps, rest 15–300 s
    expect(variant!.prescription.sets).toBeLessThanOrEqual(8);
    expect(variant!.prescription.reps).toBeLessThanOrEqual(50);
    expect(variant!.prescription.restSec).toBeGreaterThanOrEqual(15);
    expect([12, 16, 24]).toContain(variant!.prescription.weightKg);
    expect(mockInvoke.mock.calls[0][1].body.note).toBe('тяжело');
  });

  it('falls back to the offline variant with a notice when the AI is unavailable', async () => {
    mockInvoke.mockRejectedValue(new Error('Failed to fetch'));
    const { variant, notice } = await adaptTechnique('kb_swing', ['heavy'], '', profile, []);
    expect(variant!.source).toBe('offline');
    expect(notice).toContain('Не удалось связаться');
  });

  it('tells the user about the daily limit', async () => {
    mockInvoke.mockResolvedValue(serverError(429));
    const { notice } = await adaptTechnique('kb_swing', ['range'], '', profile, []);
    expect(notice).toContain('Лимит');
  });

  it('gives the offline variant with a "busy" notice when the coach is overloaded', async () => {
    mockInvoke.mockResolvedValue(serverError(503));
    const { variant, notice } = await adaptTechnique('kb_swing', ['range'], '', profile, []);
    expect(variant!.source).toBe('offline');
    expect(notice).toContain('занят');
  });

  it('a busy coach still gives a plan: the rule-based one', async () => {
    mockInvoke.mockResolvedValue(serverError(503));
    const r = await generatePlan(profile, []);
    expect(r.source).toBe('rules');
    expect(r.plan.length).toBeGreaterThan(0);
  });
});

describe('workout review', () => {
  const log: WorkoutLog = {
    id: 'l1',
    planId: 'w0',
    date: todayStr(),
    title: 't',
    startedAt: '',
    finishedAt: '',
    durationMin: 30,
    exercises: [],
    rpe: 10,
    difficulty: 'too_hard',
    failedExerciseIds: [],
    comment: 'тяжело',
    volumeKg: 0,
    totalReps: 0,
  };

  it('does not call the AI when there is nothing to change', async () => {
    expect(await reviewWorkout(log, profile, [log], [])).toBeNull();
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('returns the message and a proposal for upcoming days only', async () => {
    mockInvoke.mockResolvedValue({
      data: {
        message: 'Снижаю нагрузку',
        changes: [{ date: tomorrow, reason: 'RPE 10', exercises: plan[0].exercises.map((e) => ({ ...e, sets: 2 })) }],
      },
      error: null,
    });
    const r = await reviewWorkout(log, profile, [log], plan);
    expect(r!.message).toBe('Снижаю нагрузку');
    expect(r!.proposal!.changes[0].workoutId).toBe('w1');
  });
});
