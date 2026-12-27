import { averageRating, normalizeReviews } from '../reviews';

jest.mock('../supabase', () => ({ supabase: null, cloudEnabled: false }));

describe('public reviews', () => {
  it('keeps good rows and drops broken ones', () => {
    const list = normalizeReviews([
      { id: 'a', rating: 5, message: ' Great app ', lang: 'en', created_at: '2026-12-28T10:00:00Z' },
      { id: 'b', rating: 9, message: 'bad rating' },
      { id: 'c', rating: 4, message: '   ' },
      { rating: 4, message: 'no id' },
      null,
      { id: 'd', rating: 3.4, message: 'ok', lang: 'de' },
    ]);
    expect(list.map((r) => r.id)).toEqual(['a', 'd']);
    expect(list[0]).toMatchObject({ rating: 5, message: 'Great app', lang: 'en' });
    expect(list[1]).toMatchObject({ rating: 3, lang: null });
  });

  it('never carries a user id and cuts long text', () => {
    const [r] = normalizeReviews([{ id: 'x', rating: 5, message: 'a'.repeat(5000), user_id: 'secret' }]);
    expect(r.message).toHaveLength(1000);
    expect(JSON.stringify(r)).not.toContain('secret');
  });

  it('survives a strange answer', () => {
    expect(normalizeReviews(null)).toEqual([]);
    expect(normalizeReviews({})).toEqual([]);
  });

  it('averages to one decimal', () => {
    expect(averageRating([])).toBe(0);
    const mk = (rating: number) => ({ id: String(rating), rating, message: 'x', lang: null, createdAt: '' });
    expect(averageRating([mk(5), mk(4), mk(4)])).toBe(4.3);
  });
});
