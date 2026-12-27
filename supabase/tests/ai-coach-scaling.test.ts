/** Stage 7: daily limits, "coach is busy", the technique cache key and the load-test mock. */
import {
  DEFAULT_LIMITS,
  envLimit,
  filterWorkout,
  isBusyError,
  mockLatencyMs,
  mockModelAnswer,
  quotaRefusal,
  stableStringify,
  techniqueCacheMaterial,
} from '../functions/ai-coach/logic';

describe('daily limits', () => {
  it('maps the database answer to the HTTP answer', () => {
    expect(quotaRefusal('ok')).toBeNull();
    expect(quotaRefusal('user_limit')).toEqual({ status: 429, error: 'rate_limited' });
    expect(quotaRefusal('project_limit')).toEqual({ status: 503, error: 'busy' });
    // Anything unexpected (a database problem) is refused, not let through
    expect(quotaRefusal(null)).toEqual({ status: 503, error: 'busy' });
    expect(quotaRefusal(undefined)).toEqual({ status: 503, error: 'busy' });
  });

  it('reads limits from secrets, ignoring junk', () => {
    expect(envLimit('25', DEFAULT_LIMITS.userAi)).toBe(25);
    expect(envLimit('0', 40)).toBe(0);
    expect(envLimit(undefined, 40)).toBe(40);
    expect(envLimit('', 40)).toBe(40);
    expect(envLimit('lots', 40)).toBe(40);
    expect(envLimit('-3', 40)).toBe(40);
    expect(envLimit('7.9', 40)).toBe(7);
  });
});

describe('coach is busy', () => {
  it('is only the "every model failed" case, not a broken answer', () => {
    expect(isBusyError('Gemini unavailable: gemini-3.5-flash-lite 503')).toBe(true);
    expect(isBusyError('Gemini unavailable: timeout gemini-flash-latest')).toBe(true);
    expect(isBusyError('Gemini 400: bad request')).toBe(false);
    expect(isBusyError('Empty Gemini response')).toBe(false);
  });
});

describe('technique cache key', () => {
  const allowed = new Set(['kb_swing', 'glute_bridge', 'db_rdl']);
  const base = {
    exerciseId: 'kb_swing',
    reasons: ['heavy', 'range'],
    note: '',
    painAreas: ['knee'],
    profile: { level: 'beginner', equipment: { kettlebells: [8, 16], pullupBar: true }, healthAreas: ['back'], healthNotes: '', age: 30 },
    history: [{ date: '2026-12-20', comment: '' }],
  };
  const key = (p: Record<string, unknown>, lang: 'ru' | 'en' = 'ru', a = allowed) => techniqueCacheMaterial(p, 'kb_swing', a, lang);

  it('is the same for the same question asked in another order', () => {
    const shuffled = {
      ...base,
      reasons: ['range', 'heavy'],
      profile: { ...base.profile, equipment: { pullupBar: true, kettlebells: [8, 16] } },
    };
    expect(key(shuffled)).toBe(key(base));
    expect(key(base, 'ru', new Set([...allowed].reverse()))).toBe(key(base));
  });

  it('ignores what the app corrects later: age and history numbers', () => {
    expect(key({ ...base, profile: { ...base.profile, age: 55 } })).toBe(key(base));
  });

  it('changes when the answer could differ', () => {
    const k = key(base);
    expect(key(base, 'en')).not.toBe(k);
    expect(key({ ...base, reasons: ['heavy'] })).not.toBe(k);
    expect(key({ ...base, painAreas: [] })).not.toBe(k);
    expect(key({ ...base, profile: { ...base.profile, level: 'advanced' } })).not.toBe(k);
    expect(key({ ...base, profile: { ...base.profile, equipment: { kettlebells: [24] } } })).not.toBe(k);
    expect(key({ ...base, profile: { ...base.profile, healthAreas: [] } })).not.toBe(k);
    expect(key(base, 'ru', new Set(['kb_swing']))).not.toBe(k);
  });

  it('never caches a request with anything the user wrote (it could be shown to someone else)', () => {
    expect(key(base)).not.toBeNull();
    expect(key({ ...base, note: 'после операции на колене' })).toBeNull();
    expect(key({ ...base, profile: { ...base.profile, healthNotes: 'астма' } })).toBeNull();
    expect(key({ ...base, history: [{ comment: 'болела спина' }] })).toBeNull();
    // Whitespace only is not text
    expect(key({ ...base, note: '   ' })).not.toBeNull();
  });

  it('stableStringify sorts keys and keeps array order', () => {
    expect(stableStringify({ b: 1, a: [2, 1], c: undefined })).toBe('{"a":[2,1],"b":1}');
    expect(stableStringify(null)).toBe('null');
  });
});

describe('load-test mock model', () => {
  const ex = (id: string) => ({ exerciseId: id, sets: 3, reps: 8, seconds: null, weightKg: null, restSec: 60 });
  const allowed = new Set(['kb_swing', 'pushup']);

  it('answers a plan with the request draft, which passes the normal server filter', () => {
    const payload = { draft: [{ date: '2027-01-04', title: 'A', exercises: [ex('kb_swing'), ex('pushup')] }] };
    const out = mockModelAnswer('plan', payload);
    expect(out.workouts).toHaveLength(1);
    const w = filterWorkout(out.workouts[0], allowed);
    expect(w.exercises.map((e: { exerciseId: string }) => e.exerciseId)).toEqual(['kb_swing', 'pushup']);
    expect(w.warmup).toEqual([]);
  });

  it('answers every action in its schema shape', () => {
    expect(mockModelAnswer('adapt', { draft: { title: 'T', exercises: [ex('pushup')] } }).workout.exercises).toHaveLength(1);
    expect(mockModelAnswer('adapt', {}).workout.exercises).toEqual([]);
    const tech = mockModelAnswer('technique', {}, 'kb_swing');
    expect(tech.prescription.sets).toBe(3);
    expect(tech.swapExerciseId).toBeNull();
    expect(mockModelAnswer('chat', {}).changes).toEqual([]);
    expect(mockModelAnswer('review', {}).message).toBeTruthy();
  });

  it('waits like the real small model (1.5–4.5 s)', () => {
    expect(mockLatencyMs(0)).toBe(1500);
    expect(mockLatencyMs(1)).toBe(4500);
    expect(mockLatencyMs(7)).toBe(4500);
    expect(mockLatencyMs(-1)).toBe(1500);
  });
});
