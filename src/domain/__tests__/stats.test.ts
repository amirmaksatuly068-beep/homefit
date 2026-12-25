import { computeTotals, personalRecords, weekStart, weekStreak, weeklySeries } from '../stats';
import { getExercise } from '../exercises';
import type { LoggedExercise, WorkoutLog } from '../types';

type Set = { done: boolean; reps?: number; weightKg?: number; seconds?: number };
const ex = (exerciseId: string, sets: Set[]) => ({ exerciseId, sets }) as unknown as LoggedExercise;
const log = (date: string, extra: Partial<WorkoutLog> = {}, exercises: LoggedExercise[] = []) =>
  ({ date, durationMin: 30, volumeKg: 100, exercises, ...extra }) as unknown as WorkoutLog;

beforeAll(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  jest.setSystemTime(new Date(2026, 11, 23, 12)); // Wednesday 23.12.2026
});
afterAll(() => jest.useRealTimers());

describe('weekStart', () => {
  it('returns Monday for any day of the week', () => {
    expect(weekStart('2026-12-23')).toBe('2026-12-21');
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21'); // Sunday
  });
});

describe('weekStreak', () => {
  it('is 0 without logs', () => expect(weekStreak([])).toBe(0));

  it('counts consecutive weeks including the current one', () => {
    expect(weekStreak([log('2026-12-22'), log('2026-12-15'), log('2026-12-08'), log('2026-11-24')])).toBe(3);
  });

  it('still counts when this week has no workout yet', () => {
    expect(weekStreak([log('2026-12-16'), log('2026-12-09')])).toBe(2);
  });

  it('is 0 when the last workout was two weeks ago', () => {
    expect(weekStreak([log('2026-12-02')])).toBe(0);
  });
});

describe('weeklySeries', () => {
  const logs = [
    log('2026-12-21', { durationMin: 40, volumeKg: 250.4 }),
    log('2026-12-22', { durationMin: 20, volumeKg: 100 }),
    log('2026-12-14'),
  ];

  it('counts workouts per week, oldest first', () => {
    const s = weeklySeries(logs, 3);
    expect(s.map((x) => x.label)).toEqual(['7.12', '14.12', '21.12']);
    expect(s.map((x) => x.value)).toEqual([0, 1, 2]);
  });

  it('sums minutes and rounded volume', () => {
    expect(weeklySeries(logs, 1, 'minutes')[0].value).toBe(60);
    expect(weeklySeries(logs, 1, 'volume')[0].value).toBe(350);
  });
});

describe('computeTotals', () => {
  it('counts only completed sets', () => {
    const t = computeTotals([
      ex('kb_swing', [
        { done: true, reps: 10, weightKg: 16 },
        { done: false, reps: 10, weightKg: 16 },
      ]),
      ex('bw_pushup', [{ done: true, reps: 12 }, { done: true }]),
    ]);
    expect(t).toEqual({ volumeKg: 160, totalReps: 22 });
  });
});

describe('personalRecords', () => {
  it('keeps the best set per exercise: weight beats reps, time for timed exercises', () => {
    const timed = 'bw_plank';
    expect(getExercise(timed)?.mode).toBe('time');
    const recs = personalRecords([
      log('2026-12-10', {}, [ex('kb_swing', [{ done: true, reps: 20, weightKg: 12 }]), ex(timed, [{ done: true, seconds: 45 }])]),
      log('2026-12-20', {}, [
        ex('kb_swing', [
          { done: true, reps: 8, weightKg: 16 },
          { done: false, reps: 30, weightKg: 24 },
        ]),
        ex('bw_pushup', [{ done: true, reps: 15 }]),
        ex(timed, [{ done: true, seconds: 30 }]),
        ex('unknown_exercise', [{ done: true, reps: 99 }]),
      ]),
    ]);
    const by = Object.fromEntries(recs.map((r) => [r.exerciseId, r]));
    expect(by.kb_swing.text).toBe('16 кг × 8');
    expect(by.bw_pushup.text).toBe('15 повт.');
    expect(by[timed]).toMatchObject({ text: '45 с', date: '2026-12-10' });
    expect(by.unknown_exercise).toBeUndefined();
    expect(recs[0].date >= recs[recs.length - 1].date).toBe(true);
  });
});
