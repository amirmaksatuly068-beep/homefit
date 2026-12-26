/**
 * Stage 5: feedback validation and sending, anonymous statistics (Supabase mocked: no network).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FEEDBACK_MAX, normalizeFeedback } from '../../domain/feedback';
import { setLang } from '../../i18n/lang';
import { browserOptOut, randomId, resetAnalyticsId, setAnalyticsEnabled, track, trackDailyOpen } from '../analytics';
import { sendFeedback } from '../feedback';
import { useAppStore } from '../../store/useAppStore';

const mockInsert = jest.fn();
const mockFrom = jest.fn((table: string) => ({ insert: (rows: unknown) => mockInsert(table, rows) }));

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../supabase', () => ({
  supabase: { from: (t: string) => mockFrom(t) },
  cloudEnabled: true,
  ensureSession: jest.fn(async () => 'user-1'),
}));

const meta = { lang: 'ru' as const, platform: 'web', version: '1.0.0' };

describe('normalizeFeedback', () => {
  it('needs 1–5 stars', () => {
    expect(normalizeFeedback({ rating: 0, message: 'x', canQuote: false }, meta)).toBeNull();
    expect(normalizeFeedback({ rating: 6, message: 'x', canQuote: false }, meta)).toBeNull();
    expect(normalizeFeedback({ rating: NaN, message: 'x', canQuote: false }, meta)).toBeNull();
    expect(normalizeFeedback({ rating: 4.4, message: '', canQuote: false }, meta)?.rating).toBe(4);
  });

  it('trims, removes control characters and cuts long text', () => {
    const r = normalizeFeedback({ rating: 5, message: `  hi\u0000\u0007 there\n ${'a'.repeat(2000)}`, canQuote: true }, meta)!;
    expect(r.message.startsWith('hi there\n')).toBe(true);
    expect(r.message).toHaveLength(FEEDBACK_MAX);
  });

  it('quote permission only makes sense with text; unknown platform → web; language and version kept short', () => {
    expect(normalizeFeedback({ rating: 3, message: '   ', canQuote: true }, meta)!.can_quote).toBe(false);
    const r = normalizeFeedback(
      { rating: 3, message: 'ok', canQuote: true },
      { lang: 'en', platform: 'windows', version: '1'.repeat(40) },
    )!;
    expect(r).toMatchObject({ can_quote: true, lang: 'en', platform: 'web' });
    expect(r.app_version).toHaveLength(20);
    expect(normalizeFeedback({ rating: 3, message: 'ok', canQuote: false }, { ...meta, platform: 'android' })!.platform).toBe('android');
  });
});

describe('sendFeedback', () => {
  beforeEach(() => {
    mockInsert.mockReset();
    setLang('ru');
    setAnalyticsEnabled(false); // statistics are tested separately
  });

  it('stores the row for the signed-in (anonymous) user', async () => {
    mockInsert.mockResolvedValue({ error: null });
    expect(await sendFeedback({ rating: 5, message: 'Супер', canQuote: true })).toBe('sent');
    expect(mockInsert).toHaveBeenCalledWith(
      'app_feedback',
      expect.objectContaining({ user_id: 'user-1', rating: 5, message: 'Супер', can_quote: true, lang: 'ru' }),
    );
  });

  it('reports invalid input, the daily limit and failures', async () => {
    expect(await sendFeedback({ rating: 0, message: '', canQuote: false })).toBe('invalid');
    mockInsert.mockResolvedValueOnce({ error: { message: 'feedback_limit' } });
    expect(await sendFeedback({ rating: 2, message: '', canQuote: false })).toBe('limit');
    mockInsert.mockResolvedValueOnce({ error: { message: 'permission denied' } });
    expect(await sendFeedback({ rating: 2, message: '', canQuote: false })).toBe('failed');
    mockInsert.mockRejectedValueOnce(new Error('fetch failed'));
    expect(await sendFeedback({ rating: 2, message: '', canQuote: false })).toBe('offline');
  });
});

describe('analytics', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    mockInsert.mockReset().mockResolvedValue({ error: null });
    setAnalyticsEnabled(true);
    await resetAnalyticsId();
  });
  afterEach(() => jest.useRealTimers());

  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
    await jest.advanceTimersByTimeAsync(2100);
  };

  it('randomId looks like a UUID v4 and differs each time', () => {
    const a = randomId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(randomId()).not.toBe(a);
  });

  it('respects Do Not Track and Global Privacy Control', () => {
    expect(browserOptOut({ doNotTrack: '1' })).toBe(true);
    expect(browserOptOut({ globalPrivacyControl: true })).toBe(true);
    expect(browserOptOut({ doNotTrack: '0' })).toBe(false);
    expect(browserOptOut(undefined)).toBe(false);
  });

  it('sends events in one batch with only the device number, name and platform', async () => {
    track('onboarding_done');
    track('workout_started');
    await flush();
    expect(mockInsert).toHaveBeenCalledTimes(1);
    const [table, rows] = mockInsert.mock.calls[0];
    expect(table).toBe('events');
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(['anon_id', 'name', 'platform']);
    expect(rows[0].anon_id).toBe(rows[1].anon_id);
    expect(await AsyncStorage.getItem('homefit-anon-id')).toBe(rows[0].anon_id);
  });

  it('sends nothing when switched off', async () => {
    setAnalyticsEnabled(false);
    track('workout_finished');
    await flush();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('counts the app opening once per day; reset gives a new device number', async () => {
    await trackDailyOpen('2026-12-26');
    await trackDailyOpen('2026-12-26');
    await flush();
    expect(mockInsert.mock.calls.flatMap((c) => c[1])).toHaveLength(1);
    const first = mockInsert.mock.calls[0][1][0].anon_id;
    await resetAnalyticsId();
    await trackDailyOpen('2026-12-26');
    await flush();
    expect(mockInsert.mock.calls[1][1][0].anon_id).not.toBe(first);
  });

  it('the app reports its funnel steps: questionnaire done once, workout started and finished', async () => {
    const s = useAppStore.getState();
    const profile = { name: 'T' } as unknown as Parameters<typeof s.setProfile>[0];
    s.setProfile(profile);
    s.setProfile(profile); // editing the questionnaire later is not a new "done"
    const w = { id: 'w1', date: '2026-12-26', title: 'T', exercises: [], status: 'planned', estMinutes: 0 } as unknown as Parameters<
      typeof s.startSession
    >[0];
    s.startSession(w);
    s.finishWorkout({ id: 'l1', planId: 'w1', date: '2026-12-26' } as unknown as Parameters<typeof s.finishWorkout>[0]);
    await flush();
    expect(mockInsert.mock.calls.flatMap((c) => c[1]).map((r: { name: string }) => r.name)).toEqual([
      'onboarding_done',
      'workout_started',
      'workout_finished',
    ]);
    s.setAnalytics(false);
    expect(useAppStore.getState().analytics).toBe(false);
    s.startSession(w);
    await flush();
    expect(mockInsert.mock.calls.flatMap((c) => c[1])).toHaveLength(3);
    s.setAnalytics(true);
  });

  it('a failed send never throws', async () => {
    mockInsert.mockRejectedValue(new Error('offline'));
    track('ai_applied');
    await expect(flush()).resolves.toBeUndefined();
  });
});
