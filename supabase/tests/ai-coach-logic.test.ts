import {
  ALL_ACTIONS,
  RETRYABLE_STATUSES,
  buildModelChain,
  buildPayload,
  cleanChanges,
  decodeEntities,
  extractGeminiText,
  filterWorkout,
  isCacheFresh,
  isKnownAction,
  parseYoutubeItems,
  pickSwap,
  pickVideoIds,
  sanitizeMessages,
  techniqueVideoQuery,
} from '../functions/ai-coach/logic';

const allowed = new Set(['kb_swing', 'bw_pushup', 'kb_deadlift']);
const known = (id: string) => ['kb_swing', 'bw_pushup', 'kb_deadlift', 'bar_pullup'].includes(id);

describe('actions and models', () => {
  it('accepts only known actions', () => {
    for (const a of ALL_ACTIONS) expect(isKnownAction(a)).toBe(true);
    expect(isKnownAction('drop_table')).toBe(false);
    expect(isKnownAction(undefined)).toBe(false);
    expect(isKnownAction(42)).toBe(false);
  });

  it('puts the primary model first and removes duplicates', () => {
    expect(buildModelChain('m1', ['m2', 'm1', 'm3'])).toEqual(['m1', 'm2', 'm3']);
    expect(buildModelChain('', ['m2'])).toEqual(['m2']);
  });

  it('retries on "model gone / busy" statuses, not on client errors', () => {
    for (const s of [404, 429, 500, 503, 504]) expect(RETRYABLE_STATUSES.has(s)).toBe(true);
    for (const s of [200, 400, 401, 403]) expect(RETRYABLE_STATUSES.has(s)).toBe(false);
  });
});

describe('filtering AI output', () => {
  it('drops exercises that are not in the catalog', () => {
    const w = { title: 'A', exercises: [{ exerciseId: 'kb_swing' }, { exerciseId: 'evil' }, null, { exerciseId: 'bw_pushup' }] };
    expect(filterWorkout(w, allowed).exercises.map((e: { exerciseId: string }) => e.exerciseId)).toEqual(['kb_swing', 'bw_pushup']);
    expect(filterWorkout(w, allowed).title).toBe('A');
  });

  it('passes through values without an exercise list', () => {
    expect(filterWorkout(null, allowed)).toBeNull();
    expect(filterWorkout({ title: 'x' }, allowed)).toEqual({ title: 'x' });
  });

  it('limits plan changes to 7 and filters each one', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ date: `d${i}`, exercises: [{ exerciseId: 'kb_swing' }, { exerciseId: 'nope' }] }));
    const out = cleanChanges(many, allowed);
    expect(out).toHaveLength(7);
    expect(out[0].exercises).toEqual([{ exerciseId: 'kb_swing' }]);
    expect(cleanChanges('not an array', allowed)).toEqual([]);
    expect(cleanChanges([{ date: 'd', exercises: 'bad' }], allowed)[0].exercises).toEqual([]);
  });
});

describe('chat payload', () => {
  it('keeps the last 20 messages, two roles and 2000 chars', () => {
    const msgs = Array.from({ length: 25 }, (_, i) => ({ role: i % 2 ? 'coach' : 'system', text: 'x'.repeat(3000) }));
    const out = sanitizeMessages(msgs)!;
    expect(out).toHaveLength(20);
    expect(new Set(out.map((m) => m.role))).toEqual(new Set(['user', 'coach']));
    expect(out[0].text).toHaveLength(2000);
    expect(sanitizeMessages('nope')).toBeUndefined();
  });

  it('removes the action field and leaves other fields', () => {
    const p = buildPayload({ action: 'chat', catalog: [1], messages: [{ role: 'admin', text: 5 }] });
    expect(p.action).toBeUndefined();
    expect(p.catalog).toEqual([1]);
    expect(p.messages).toEqual([{ role: 'user', text: '5' }]);
  });
});

describe('videos and swaps', () => {
  it('chat videos: focused exercise first, known ids only, at most 2', () => {
    expect(pickVideoIds('kb_swing', ['bw_pushup', 'kb_swing', 'hack', 'bar_pullup'], known)).toEqual(['kb_swing', 'bw_pushup']);
    expect(pickVideoIds(null, 'bad', known)).toEqual([]);
  });

  it('technique swap must be in the catalog, known and different', () => {
    expect(pickSwap('kb_deadlift', 'kb_swing', allowed, known)).toBe('kb_deadlift');
    expect(pickSwap('kb_swing', 'kb_swing', allowed, known)).toBeNull();
    expect(pickSwap('bar_pullup', 'kb_swing', allowed, known)).toBeNull(); // not in the client catalog
    expect(pickSwap('made_up', 'kb_swing', new Set(['made_up']), known)).toBeNull(); // unknown to the server
    expect(pickSwap(null, 'kb_swing', allowed, known)).toBeNull();
  });

  it('normalizes the technique video query', () => {
    expect(techniqueVideoQuery({ videoQuery: '  махи   гирей\nтехника ' }, 'x')).toBe('махи гирей техника');
    expect(techniqueVideoQuery({ variantName: 'Мост' }, 'x')).toBe('Мост');
    expect(techniqueVideoQuery({}, 'Махи')).toBe('Махи');
    expect(techniqueVideoQuery({ videoQuery: 'a'.repeat(200) }, 'x')).toHaveLength(80);
  });

  it('parses YouTube results and rejects bad video ids', () => {
    const data = {
      items: [
        { id: { videoId: 'abc123XYZ_-' }, snippet: { title: 'Rock &amp; Roll &quot;swing&quot;', channelTitle: 'Coach' } },
        { id: { videoId: 'bad id"><script>' }, snippet: { title: 'x' } },
        { id: { channelId: 'c' }, snippet: { title: 'channel, not video' } },
      ],
    };
    expect(parseYoutubeItems(data)).toEqual([
      { title: 'Rock & Roll "swing"', url: 'https://www.youtube.com/watch?v=abc123XYZ_-', channel: 'Coach' },
    ]);
    expect(parseYoutubeItems(null)).toEqual([]);
    expect(decodeEntities('&lt;b&gt; &#39;x&#39;')).toBe("<b> 'x'");
  });

  it('video cache is fresh for 30 days', () => {
    const now = Date.parse('2026-12-25T00:00:00Z');
    expect(isCacheFresh('2026-12-01T00:00:00Z', now, 30)).toBe(true);
    expect(isCacheFresh('2026-11-01T00:00:00Z', now, 30)).toBe(false);
    expect(isCacheFresh(undefined, now, 30)).toBe(false);
    expect(isCacheFresh('garbage', now, 30)).toBe(false);
  });
});

describe('Gemini response', () => {
  it('joins the parts of the first candidate', () => {
    expect(extractGeminiText({ candidates: [{ content: { parts: [{ text: '{"a":' }, { text: '1}' }] } }] })).toBe('{"a":1}');
    expect(extractGeminiText({ candidates: [] })).toBeUndefined();
    expect(extractGeminiText(undefined)).toBeUndefined();
  });
});
