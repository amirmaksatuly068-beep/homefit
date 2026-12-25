import { pathOnly, scrubEvent } from '../monitoring';

describe('Sentry event scrubbing (web)', () => {
  const event = {
    message: 'TypeError: x is undefined',
    user: { id: 'anon-123', ip_address: '1.2.3.4', email: 'a@b.c', username: 'Amir' },
    request: { url: 'https://homefit.app/exercise/kb_swing?name=Amir#x', headers: { Cookie: 'c' }, cookies: { a: 1 }, data: '{"pain":7}' },
    extra: { profile: { name: 'Amir', healthNotes: 'back pain' }, step: 3, longText: 'z'.repeat(2000) },
    contexts: { state: { state: { profile: { name: 'Amir' } } }, browser: { name: 'Chrome' }, os: { name: 'Android' } },
    breadcrumbs: [
      { category: 'console', message: 'profile: Amir' },
      { category: 'ui.input', message: 'typed' },
      { category: 'navigation', data: { from: '/a', to: '/b' } },
      {
        category: 'fetch',
        data: { url: 'https://x.supabase.co/rest/v1/profiles?user_id=eq.1', method: 'GET', status_code: 403, body: 'secret' },
      },
    ],
  };
  const out = scrubEvent(event);
  const text = JSON.stringify(out);

  it('keeps only the anonymous user id: no IP, email or name', () => {
    expect(out.user).toEqual({ id: 'anon-123' });
  });

  it('drops request headers, cookies, body and query string', () => {
    expect(out.request).toEqual({ url: 'https://homefit.app/exercise/kb_swing' });
  });

  it('removes questionnaire and health fields and app state', () => {
    expect(text).not.toContain('Amir');
    expect(text).not.toContain('back pain');
    expect(out.contexts).not.toHaveProperty('state');
    expect(out.extra?.step).toBe(3);
    expect(String(out.extra?.longText).length).toBeLessThanOrEqual(501);
  });

  it('drops console and input breadcrumbs, strips URL queries and bodies from network ones', () => {
    expect(out.breadcrumbs?.map((b) => b.category)).toEqual(['navigation', 'fetch']);
    expect(out.breadcrumbs?.[1].data).toEqual({ url: 'https://x.supabase.co/rest/v1/profiles', method: 'GET', status_code: 403 });
    expect(text).not.toContain('secret');
  });

  it('keeps the error itself', () => {
    expect(out.message).toBe('TypeError: x is undefined');
  });

  it('pathOnly handles non-strings', () => {
    expect(pathOnly(undefined)).toBeUndefined();
    expect(pathOnly('/a?b=1')).toBe('/a');
  });
});
