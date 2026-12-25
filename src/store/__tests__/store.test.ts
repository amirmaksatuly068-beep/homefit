import { PlanProposal, TechniqueVariant } from '../../domain/coach';
import { CustomTemplate, PlannedWorkout, Profile, WorkoutLog } from '../../domain/types';
import { addDays, todayStr } from '../../lib/utils';
import { useAppStore } from '../useAppStore';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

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

const today = todayStr();
const tomorrow = addDays(today, 1);
const inTwoDays = addDays(today, 2);

const workout = (id: string, date: string, source: PlannedWorkout['source'] = 'rules'): PlannedWorkout => ({
  id,
  date,
  title: 'W ' + id,
  focus: ['full'],
  warmup: [],
  exercises: [
    { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 12, restSec: 60 },
    { exerciseId: 'bw_pushup', sets: 3, reps: 12, restSec: 60 },
  ],
  estMinutes: 30,
  source,
  status: 'planned',
});

const template: CustomTemplate = {
  id: 't1',
  title: 'Mine',
  exercises: [{ exerciseId: 'bw_squat', sets: 3, reps: 20, restSec: 60 }],
  warmup: [],
  createdAt: '',
  updatedAt: '',
};

const proposal = (id: string, workoutId: string, before = workout(workoutId, tomorrow).exercises): PlanProposal => ({
  id,
  summary: 's',
  status: 'pending',
  createdAt: '',
  changes: [{ workoutId, date: tomorrow, title: 't', reason: 'r', before, after: [{ ...before[0], sets: 2 }, before[1]] }],
});

/** A finished, easy kettlebell workout that should trigger progression. */
const easyLog = (planId: string): WorkoutLog => ({
  id: 'log-' + planId,
  planId,
  date: today,
  title: 't',
  startedAt: '',
  finishedAt: '',
  durationMin: 30,
  exercises: [
    {
      exerciseId: 'kb_swing',
      target: { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 12, restSec: 60 },
      sets: Array.from({ length: 4 }, () => ({ reps: 15, weightKg: 12, done: true })),
    },
  ],
  rpe: 5,
  difficulty: 'easy',
  failedExerciseIds: [],
  comment: '',
  volumeKg: 0,
  totalReps: 0,
});

const s = () => useAppStore.getState();

beforeEach(() => {
  s().resetAll();
  s().setProfile(profile);
});

describe('custom workouts', () => {
  it('startTemplateToday adds a custom workout for today and returns its id', () => {
    s().saveTemplate(template);
    const id = s().startTemplateToday('t1');
    const w = s().plan.find((x) => x.id === id)!;
    expect(w).toMatchObject({ source: 'custom', templateId: 't1', date: today, status: 'planned' });
    expect(s().startTemplateToday('missing')).toBeNull();
  });

  it('scheduleTemplate replaces the planned workout on that day and stales its proposals', () => {
    s().setPlan([workout('a', tomorrow), workout('b', inTwoDays)]);
    s().addProposal(proposal('p1', 'a'));
    s().saveTemplate(template);
    s().scheduleTemplate('t1', tomorrow);
    const onDay = s().plan.filter((w) => w.date === tomorrow);
    expect(onDay).toHaveLength(1);
    expect(onDay[0].source).toBe('custom');
    expect(s().plan.some((w) => w.id === 'b')).toBe(true);
    expect(s().proposals[0].status).toBe('stale');
  });

  it('a new coach plan keeps the custom workouts the user scheduled', () => {
    s().saveTemplate(template);
    s().scheduleTemplate('t1', tomorrow);
    s().setPlan([workout('n1', tomorrow), workout('n2', inTwoDays)], 'note');
    expect(
      s()
        .plan.filter((w) => w.date === tomorrow)
        .map((w) => w.source),
    ).toEqual(['custom']);
    expect(s().plan.some((w) => w.id === 'n2')).toBe(true);
    expect(s().coachNote).toBe('note');
  });

  it('finishing a workout marks it done and never auto-progresses custom workouts', () => {
    s().setPlan([workout('done', today), workout('coach', tomorrow), workout('mine', inTwoDays, 'custom')]);
    const before = JSON.stringify(s().plan.find((w) => w.id === 'mine')!.exercises);
    s().finishWorkout(easyLog('done'));
    expect(s().plan.find((w) => w.id === 'done')!.status).toBe('done');
    expect(JSON.stringify(s().plan.find((w) => w.id === 'mine')!.exercises)).toBe(before);
    expect(s().logs).toHaveLength(1);
    expect(s().session).toBeNull();
  });
});

describe('coach proposals', () => {
  it('a new proposal dismisses the previous pending one', () => {
    s().setPlan([workout('a', tomorrow)]);
    s().addProposal(proposal('p1', 'a'));
    s().addProposal(proposal('p2', 'a'));
    expect(s().proposals.map((p) => p.status)).toEqual(['dismissed', 'pending']);
  });

  it('applies a fresh proposal', () => {
    s().setPlan([workout('a', tomorrow)]);
    s().addProposal(proposal('p1', 'a'));
    s().applyProposal('p1');
    expect(s().proposals[0].status).toBe('applied');
    expect(s().plan[0].exercises[0].sets).toBe(2);
    expect(s().plan[0].source).toBe('ai');
  });

  it('marks a proposal stale instead of overwriting a workout the user changed', () => {
    s().setPlan([workout('a', tomorrow)]);
    s().addProposal(proposal('p1', 'a'));
    // the user swapped an exercise in the meantime (without going through replaceWorkout)
    useAppStore.setState({ plan: s().plan.map((w) => ({ ...w, exercises: [w.exercises[1]] })) });
    s().applyProposal('p1');
    expect(s().proposals[0].status).toBe('stale');
    expect(s().plan[0].exercises).toHaveLength(1);
  });

  it('replaceWorkout stales proposals for that workout', () => {
    s().setPlan([workout('a', tomorrow)]);
    s().addProposal(proposal('p1', 'a'));
    s().replaceWorkout({ ...workout('a', tomorrow), adapted: true });
    expect(s().proposals[0].status).toBe('stale');
  });

  it('dismissProposal only affects pending proposals', () => {
    s().setPlan([workout('a', tomorrow)]);
    s().addProposal(proposal('p1', 'a'));
    s().applyProposal('p1');
    s().dismissProposal('p1');
    expect(s().proposals[0].status).toBe('applied');
  });
});

describe('technique variants', () => {
  const variant: TechniqueVariant = {
    exerciseId: 'kb_swing',
    variantName: 'Deadlift',
    why: '',
    setup: '',
    amplitude: '',
    steps: [],
    cues: [],
    safety: '',
    swapExerciseId: 'kb_deadlift',
    prescription: { exerciseId: 'kb_deadlift', sets: 3, reps: 10, weightKg: 12, restSec: 60, note: 'Мой вариант: Deadlift' },
    source: 'offline',
    createdAt: '',
  };

  it('saves and removes a personal variant', () => {
    s().setTechniqueNote('kb_swing', variant);
    expect(s().techniqueNotes.kb_swing.variantName).toBe('Deadlift');
    s().setTechniqueNote('kb_swing', null);
    expect(s().techniqueNotes.kb_swing).toBeUndefined();
  });

  it('applyVariantToWorkout swaps the exercise in the plan and in the running session', () => {
    s().setPlan([workout('a', today)]);
    s().startSession(s().plan[0]);
    expect(s().applyVariantToWorkout('a', variant)).toBe(true);
    expect(s().plan[0].exercises.map((e) => e.exerciseId)).toEqual(['kb_deadlift', 'bw_pushup']);
    expect(s().session!.exercises[0].exerciseId).toBe('kb_deadlift');
    expect(s().session!.exercises[0].sets).toHaveLength(3);
  });

  it('does not touch an exercise in the session that already has completed sets', () => {
    s().setPlan([workout('a', today)]);
    s().startSession(s().plan[0]);
    const ex = s().session!.exercises;
    s().updateSession(ex.map((e, i) => (i === 0 ? { ...e, sets: e.sets.map((x, j) => (j === 0 ? { ...x, done: true } : x)) } : e)));
    s().applyVariantToWorkout('a', variant);
    expect(s().session!.exercises[0].exerciseId).toBe('kb_swing');
  });

  it('returns false when the workout does not contain the exercise', () => {
    s().setPlan([{ ...workout('a', today), exercises: [{ exerciseId: 'bw_pushup', sets: 3, reps: 10, restSec: 60 }] }]);
    expect(s().applyVariantToWorkout('a', variant)).toBe(false);
    expect(s().applyVariantToWorkout('missing', variant)).toBe(false);
  });
});

describe('misc', () => {
  it('check-ins: one per day, newest wins', () => {
    const c = { date: today, sleep: 3, energy: 3, stress: 3, soreness: 0, painAreas: [], painLevel: 0, minutesAvailable: 45, note: '' };
    s().addCheckIn(c as never);
    s().addCheckIn({ ...c, sleep: 5 } as never);
    expect(s().checkIns).toHaveLength(1);
    expect((s().checkIns[0] as { sleep: number }).sleep).toBe(5);
  });

  it('chat keeps at most 100 messages', () => {
    for (let i = 0; i < 120; i++) s().addChat({ id: String(i), role: 'user', text: 't', at: '' });
    expect(s().chat).toHaveLength(100);
    expect(s().chat[0].id).toBe('20');
  });

  it('resetAll clears everything', () => {
    s().saveTemplate(template);
    s().resetAll();
    expect(s().profile).toBeNull();
    expect(s().templates).toEqual([]);
  });
});
