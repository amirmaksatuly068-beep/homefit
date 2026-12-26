import { EXPORT_FORMAT, buildExport, deleteCloudAccount, exportFileName, fetchCloudData } from '../privacy';

const mockInvoke = jest.fn();
const mockGetSession = jest.fn();
const mockSignOut = jest.fn(() => Promise.resolve({ error: null }));
const mockTables: Record<string, unknown> = {};

jest.mock('../supabase', () => {
  const query = (table: string) => {
    const result = { data: mockTables[table] ?? null, error: null };
    const chain: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order']) chain[m] = () => chain;
    chain.maybeSingle = () => Promise.resolve(result);
    chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
    return chain;
  };
  return {
    supabase: {
      functions: { invoke: (...a: unknown[]) => mockInvoke(...a) },
      auth: { getSession: () => mockGetSession(), signOut: () => mockSignOut() },
      from: query,
    },
    cloudEnabled: true,
    ensureSession: () => Promise.resolve('user-1'),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockTables)) delete mockTables[k];
});

describe('export', () => {
  it('contains every user field from the device and the cloud part, but no UI flags', () => {
    const state = { profile: { name: 'A' }, logs: [1], plan: [], chat: [{ text: 'hi' }], hydrated: true, setProfile: () => {} };
    const out = buildExport(state, { profile: null, workoutLogs: [], aiLogs: [] }, new Date('2026-12-25T10:00:00Z'));
    expect(out.format).toBe(EXPORT_FORMAT);
    expect(out.exportedAt).toBe('2026-12-25T10:00:00.000Z');
    expect(out.device.profile).toEqual({ name: 'A' });
    expect(out.device.chat).toEqual([{ text: 'hi' }]);
    expect(out.device.templates).toBeNull();
    expect(out.device).not.toHaveProperty('hydrated');
    expect(out.device).not.toHaveProperty('setProfile');
    expect(out.cloud).toEqual({ profile: null, workoutLogs: [], aiLogs: [] });
    expect(JSON.parse(JSON.stringify(out))).toEqual(out); // serializable
  });

  it('names the file by date', () => {
    expect(exportFileName(new Date('2026-12-25T23:00:00Z'))).toBe('homefit-data-2026-12-25.json');
  });

  it('downloads own cloud rows: profile, workouts, AI journal and feedback', async () => {
    mockTables.profiles = { data: { name: 'A' } };
    mockTables.workout_logs = [{ id: 'w1' }];
    mockTables.ai_logs = [{ action: 'chat' }];
    mockTables.app_feedback = [{ rating: 5 }];
    expect(await fetchCloudData()).toEqual({
      profile: { data: { name: 'A' } },
      workoutLogs: [{ id: 'w1' }],
      aiLogs: [{ action: 'chat' }],
      feedback: [{ rating: 5 }],
    });
  });
});

describe('account deletion', () => {
  it('nothing to delete on the server when the user never signed in', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    expect(await deleteCloudAccount()).toBe('local-only');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('asks the server with an explicit confirmation and signs out', async () => {
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u' } } } });
    mockInvoke.mockResolvedValue({ data: { deleted: true }, error: null });
    expect(await deleteCloudAccount()).toBe('deleted');
    expect(mockInvoke).toHaveBeenCalledWith('ai-coach', { body: { action: 'delete_account', confirm: 'DELETE' } });
    expect(mockSignOut).toHaveBeenCalled();
  });

  it('reports failure (and keeps the session) when the server is unreachable', async () => {
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u' } } } });
    mockInvoke.mockRejectedValue(new Error('network'));
    expect(await deleteCloudAccount()).toBe('failed');
    mockInvoke.mockResolvedValue({ data: null, error: new Error('500') });
    expect(await deleteCloudAccount()).toBe('failed');
    expect(mockSignOut).not.toHaveBeenCalled();
  });
});
