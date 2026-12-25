import { achievementStatus, bestWeekStreak, distinctExercises, laggingGroup, muscleGroupSets, newlyEarned } from '../achievements';
import { getExercise } from '../exercises';
import { dueReminder, parseTime, reminderAt, upcomingReminders, workoutOn } from '../reminders';
import { decodeTemplate, encodeTemplate, fromBase64Url, prepareImport, shareUrl, toBase64Url, toTemplate } from '../share';
import { mergeLogs, parseCloudTemplates, resolveSync, SyncSnapshot } from '../sync';
import { CustomTemplate, PlannedWorkout, Profile, WorkoutLog } from '../types';
import { addDays, todayStr } from '../../lib/utils';
import { setLang } from '../../i18n/lang';

beforeEach(() => setLang('ru'));

const profile: Profile = {
  name: 'Test',
  level: 'intermediate',
  goals: ['muscle'],
  age: 20,
  weightKg: 70,
  heightCm: 178,
  daysPerWeek: 3,
  minutesPerSession: 45,
  equipment: { kettlebells: [12, 16, 24], dumbbells: [], pullupBar: false, dipBars: false },
  healthAreas: ['knee'],
  healthNotes: '',
  test: { pullups: 8, pushups: 30, squats: 40 },
  createdAt: '2026-01-01',
};

const getEx = (id: string) => getExercise(id);

const workout = (date: string, status: PlannedWorkout['status'] = 'planned'): PlannedWorkout => ({
  id: `w-${date}`,
  date,
  title: 'Сила',
  focus: ['full'],
  warmup: [],
  exercises: [],
  estMinutes: 40,
  source: 'rules',
  status,
});

let n = 0;
const log = (date: string, opts: Partial<WorkoutLog> = {}, exerciseId = 'bw_pushup', doneSets = 3): WorkoutLog => ({
  id: `l${n++}`,
  planId: 'p',
  date,
  title: 't',
  startedAt: `${date}T10:00:00.000Z`,
  finishedAt: `${date}T10:40:00.000Z`,
  durationMin: 40,
  exercises: [
    {
      exerciseId,
      target: { exerciseId, sets: doneSets, reps: 10, restSec: 60 },
      sets: Array.from({ length: doneSets }, () => ({ reps: 10, done: true })),
    },
  ],
  rpe: 7,
  difficulty: 'ok',
  failedExerciseIds: [],
  comment: '',
  volumeKg: 0,
  totalReps: 30,
  ...opts,
});

/* ───────────── Reminders ───────────── */

describe('reminders', () => {
  const day = '2026-12-25';
  const plan = [workout(day), workout('2026-12-26', 'done'), workout('2026-12-28')];
  const on = { enabled: true, time: '18:00' };

  it('parses HH:MM and falls back to 18:00 on garbage', () => {
    expect(parseTime('07:30')).toEqual({ h: 7, m: 30 });
    expect(parseTime('25:00')).toEqual({ h: 18, m: 0 });
    expect(parseTime('soon')).toEqual({ h: 18, m: 0 });
  });

  it('finds only a planned workout of the day', () => {
    expect(workoutOn(plan, day)?.id).toBe(`w-${day}`);
    expect(workoutOn(plan, '2026-12-26')).toBeNull();
  });

  it('is due after the reminder time, once a day, only when enabled', () => {
    const before = new Date(2026, 11, 25, 17, 59);
    const after = new Date(2026, 11, 25, 18, 1);
    expect(dueReminder(on, plan, before, null)).toBeNull();
    expect(dueReminder(on, plan, after, null)?.id).toBe(`w-${day}`);
    expect(dueReminder(on, plan, after, day)).toBeNull(); // already shown today
    expect(dueReminder({ ...on, enabled: false }, plan, after, null)).toBeNull();
    expect(dueReminder(on, plan, new Date(2026, 11, 26, 19, 0), null)).toBeNull(); // done already
  });

  it('schedules future reminders for planned days only (phone app)', () => {
    const now = new Date(2026, 11, 25, 19, 0); // today's time has passed
    const list = upcomingReminders(on, plan, now);
    expect(list.map((r) => r.workout.id)).toEqual(['w-2026-12-28']);
    expect(list[0].at).toEqual(reminderAt('2026-12-28', '18:00'));
    expect(upcomingReminders({ ...on, enabled: false }, plan, now)).toEqual([]);
  });
});

/* ───────────── Share link ───────────── */

describe('share link', () => {
  const tpl: CustomTemplate = {
    id: 't1',
    title: 'Утро с гирей 🔥',
    exercises: [
      { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 16, restSec: 60 },
      { exerciseId: 'bw_plank', sets: 3, seconds: 40, restSec: 45 },
      { exerciseId: 'bw_squat', sets: 3, reps: 20, restSec: 60 },
    ],
    warmup: [],
    createdAt: '',
    updatedAt: '',
  };

  it('base64url round-trips any text (Cyrillic, emoji)', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'Привет, мир', '💪🏋️', '{"x":[1,2]}']) expect(fromBase64Url(toBase64Url(s))).toBe(s);
    expect(toBase64Url('???>>>')).not.toMatch(/[+/=]/);
  });

  it('encodes and decodes a workout', () => {
    const shared = decodeTemplate(encodeTemplate(tpl), getEx)!;
    expect(shared.title).toBe('Утро с гирей 🔥');
    expect(shared.skipped).toBe(0);
    expect(shared.exercises).toEqual([
      { exerciseId: 'kb_swing', sets: 4, reps: 15, weightKg: 16, restSec: 60 },
      { exerciseId: 'bw_plank', sets: 3, seconds: 40, restSec: 45 },
      { exerciseId: 'bw_squat', sets: 3, reps: 20, restSec: 60 },
    ]);
    expect(shareUrl('https://x.app/', tpl)).toMatch(/^https:\/\/x\.app\/import\?w=[A-Za-z0-9_-]+$/);
  });

  it('rejects broken, foreign and oversized links', () => {
    const enc = (o: unknown) => toBase64Url(JSON.stringify(o));
    expect(decodeTemplate('', getEx)).toBeNull();
    expect(decodeTemplate('%%%', getEx)).toBeNull();
    expect(decodeTemplate(toBase64Url('not json'), getEx)).toBeNull();
    expect(decodeTemplate(enc({ v: 2, t: 'x', e: [['bw_squat', 3, 10, 0, 60]] }), getEx)).toBeNull();
    expect(decodeTemplate(enc({ v: 1, t: 'x', e: [] }), getEx)).toBeNull();
    expect(decodeTemplate(enc({ v: 1, t: 'x', e: [['bw_squat', 'many', 10, 0, 60]] }), getEx)).toBeNull();
    expect(decodeTemplate(enc({ v: 1, t: 'x', e: [['bw_squat', 3, 1e9, 0, 60]] }), getEx)).toBeNull();
    expect(decodeTemplate(enc({ v: 1, t: 'x', e: Array(31).fill(['bw_squat', 3, 10, 0, 60]) }), getEx)).toBeNull();
    expect(decodeTemplate('A'.repeat(5000), getEx)).toBeNull();
  });

  it('drops unknown exercises and cleans the title', () => {
    const code = toBase64Url(
      JSON.stringify({
        v: 1,
        t: '<script>alert(1)</script>\u0007Тренировка',
        e: [
          ['made_up', 3, 10, 0, 60],
          ['bw_squat', 3, 10, 0, 60],
        ],
      }),
    );
    const shared = decodeTemplate(code, getEx)!;
    expect(shared.skipped).toBe(1);
    expect(shared.exercises.map((e) => e.exerciseId)).toEqual(['bw_squat']);
    expect(shared.title).not.toMatch(/[<>\u0007]/);
    expect(decodeTemplate(toBase64Url(JSON.stringify({ v: 1, t: 'x', e: [['made_up', 3, 10, 0, 60]] })), getEx)).toBeNull();
  });

  it('warns about unsuitable exercises and saves them only with consent', () => {
    const shared = decodeTemplate(encodeTemplate(tpl), getEx)!;
    const items = prepareImport(shared, profile, getEx);
    // squats load the knee (in the profile); swing and plank are fine
    expect(items.map((i) => i.warnings.length > 0)).toEqual([false, false, true]);
    // numbers are clamped and weights snapped to the person's kettlebells
    expect(items[0].exercise.weightKg).toBe(16);
    const safe = toTemplate('X', items, false, 'id1', 'now')!;
    expect(safe.exercises.map((e) => e.exerciseId)).toEqual(['kb_swing', 'bw_plank']);
    const all = toTemplate('X', items, true, 'id2', 'now')!;
    expect(all.exercises).toHaveLength(3);
    expect(toTemplate('X', [items[2]], false, 'id3')).toBeNull();
  });

  it('clamps absurd numbers from a link on import', () => {
    const code = toBase64Url(JSON.stringify({ v: 1, t: 'x', e: [['kb_swing', 20, 3000, 499, 3000]] }));
    const [item] = prepareImport(decodeTemplate(code, getEx)!, profile, getEx);
    expect(item.exercise.sets).toBeLessThanOrEqual(10);
    expect(item.exercise.reps).toBeLessThanOrEqual(100);
    expect(item.exercise.restSec).toBeLessThanOrEqual(300);
    expect([12, 16, 24]).toContain(item.exercise.weightKg);
  });
});

/* ───────────── Achievements and muscle chart ───────────── */

describe('achievements', () => {
  const today = todayStr();

  it('counts the longest run of consecutive weeks over the whole history', () => {
    const d = (weeksAgo: number) => addDays(today, -7 * weeksAgo);
    expect(bestWeekStreak([])).toBe(0);
    expect(bestWeekStreak([log(d(10)), log(d(9)), log(d(8)), log(d(2))])).toBe(3);
    expect(bestWeekStreak([log(d(1)), log(d(1)), log(d(0))])).toBe(2);
  });

  it('counts distinct exercises with completed sets only', () => {
    expect(distinctExercises([log(today), log(today, {}, 'bw_squat'), log(today, {}, 'kb_swing', 0)])).toBe(2);
  });

  it('marks badges done with progress for the rest', () => {
    const logs = [log(today, { volumeKg: 600 }), log(today, { volumeKg: 500 })];
    const st = achievementStatus({ logs, templates: [] });
    const by = (id: string) => st.find((a) => a.id === id)!;
    expect(by('first').done).toBe(true);
    expect(by('ton').done).toBe(true);
    expect(by('workouts10')).toMatchObject({ done: false, current: 2, target: 10 });
    expect(by('builder').done).toBe(false);
    expect(by('first').titleKey).toBe('ach.first.title');
  });

  it('reports only the badges earned by the newest workout', () => {
    const before = { logs: [] as WorkoutLog[], templates: [] };
    const after = { logs: [log(today)], templates: [] };
    expect(newlyEarned(before, after).map((a) => a.id)).toEqual(['first']);
    expect(newlyEarned(after, after)).toEqual([]);
  });

  it('sums completed sets per muscle group over 4 weeks', () => {
    const logs = [
      log(today, {}, 'bw_pushup', 3), // chest, arms, shoulders
      log(today, {}, 'kb_swing', 4), // legs, core, back
      log(addDays(today, -40), {}, 'bw_squat', 5), // too old
    ];
    const series = Object.fromEntries(muscleGroupSets(logs).map((s) => [s.group, s.sets]));
    expect(series).toEqual({ chest: 3, back: 4, shoulders: 3, arms: 3, core: 4, legs: 4 });
  });

  it('points at a clearly lagging group only when there is enough data', () => {
    expect(laggingGroup([{ group: 'legs', sets: 2 }])).toBeNull();
    expect(
      laggingGroup([
        { group: 'chest', sets: 12 },
        { group: 'legs', sets: 2 },
        { group: 'back', sets: 9 },
      ]),
    ).toBe('legs');
  });
});

/* ───────────── Sync between devices ───────────── */

describe('sync', () => {
  const tpl = (id: string): CustomTemplate => ({ id, title: id, exercises: [], warmup: [], createdAt: '', updatedAt: '' });
  const empty: SyncSnapshot = { profile: null, profileUpdatedAt: null, logs: [], templates: [], templatesUpdatedAt: null };

  it('merges workout history by id, oldest first', () => {
    const a = log('2026-12-01');
    const b = log('2026-12-03');
    const c = log('2026-12-02');
    expect(mergeLogs([a, b], [c, a]).map((l) => l.id)).toEqual([a.id, c.id, b.id]);
  });

  it('first sign-in on a new phone: everything comes from the account', () => {
    const remote: SyncSnapshot = {
      profile,
      profileUpdatedAt: '2026-12-01',
      logs: [log('2026-12-01')],
      templates: [tpl('a')],
      templatesUpdatedAt: '2026-12-02',
    };
    const r = resolveSync(empty, remote);
    expect(r.profileFromCloud).toBe(true);
    expect(r.merged.profile).toBe(profile);
    expect(r.merged.templates.map((t) => t.id)).toEqual(['a']);
    expect(r.push).toEqual({ profile: false, templates: false, logs: [] });
  });

  it('guest saves progress to a new account: everything is uploaded', () => {
    const local: SyncSnapshot = {
      profile,
      profileUpdatedAt: '2026-12-05',
      logs: [log('2026-12-05')],
      templates: [tpl('b')],
      templatesUpdatedAt: '2026-12-05',
    };
    const r = resolveSync(local, empty);
    expect(r.profileFromCloud).toBe(false);
    expect(r.push.profile).toBe(true);
    expect(r.push.templates).toBe(true);
    expect(r.push.logs).toHaveLength(1);
  });

  it('the newer profile and the newer workout list win', () => {
    const older = { ...profile, name: 'Old' };
    const local: SyncSnapshot = { profile, profileUpdatedAt: '2026-12-10', logs: [], templates: [], templatesUpdatedAt: '2026-12-01' };
    const remote: SyncSnapshot = {
      profile: older,
      profileUpdatedAt: '2026-12-09',
      logs: [],
      templates: [tpl('kept')],
      templatesUpdatedAt: '2026-12-08',
    };
    const r = resolveSync(local, remote);
    expect(r.merged.profile?.name).toBe('Test');
    expect(r.push.profile).toBe(true);
    // a workout deleted on the other phone does not come back: the newer (remote) list wins as a whole
    expect(r.merged.templates.map((t) => t.id)).toEqual(['kept']);
    expect(r.push.templates).toBe(false);
  });

  it('a profile without a change time loses to the account copy', () => {
    const r = resolveSync({ ...empty, profile: { ...profile, name: 'Local' } }, { ...empty, profile, profileUpdatedAt: '2026-01-01' });
    expect(r.merged.profile?.name).toBe('Test');
    expect(r.profileFromCloud).toBe(true);
  });

  it('reads cloud templates defensively', () => {
    expect(parseCloudTemplates(null)).toEqual({ items: [], updatedAt: null });
    expect(parseCloudTemplates([])).toEqual({ items: [], updatedAt: null });
    expect(parseCloudTemplates({ updatedAt: 5, items: [tpl('a'), { bad: true }, null] })).toEqual({ items: [tpl('a')], updatedAt: null });
  });
});
