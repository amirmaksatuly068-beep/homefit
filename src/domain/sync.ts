/**
 * Merging this device's data with the account's data in the cloud (pure logic, see src/lib/sync.ts for the I/O).
 * - Workout history: union by id (a finished workout is never edited, so nothing can conflict).
 * - Profile and custom workouts: the newer copy wins as a whole ("last write wins"), so a workout deleted
 *   on one phone does not come back from the other.
 */
import { CustomTemplate, Profile, WorkoutLog } from './types';

export interface SyncSnapshot {
  profile: Profile | null;
  /** ISO time of the last profile change ('' or null — unknown, counts as oldest). */
  profileUpdatedAt: string | null;
  logs: WorkoutLog[];
  templates: CustomTemplate[];
  templatesUpdatedAt: string | null;
}

export interface SyncResult {
  /** What this device should keep. */
  merged: SyncSnapshot;
  /** What to write to the cloud. */
  push: { profile: boolean; templates: boolean; logs: WorkoutLog[] };
  /** The profile came from the cloud (the plan should be rebuilt for it). */
  profileFromCloud: boolean;
}

const newer = (a: string | null, b: string | null) => (a ?? '') > (b ?? '');

export function mergeLogs(local: WorkoutLog[], remote: WorkoutLog[]): WorkoutLog[] {
  const byId = new Map<string, WorkoutLog>();
  for (const l of remote) byId.set(l.id, l);
  for (const l of local) byId.set(l.id, l);
  return [...byId.values()].sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
}

export function resolveSync(local: SyncSnapshot, remote: SyncSnapshot): SyncResult {
  // Profile: the account's copy wins unless this device changed it later
  let profile = local.profile;
  let profileUpdatedAt = local.profileUpdatedAt;
  let pushProfile = false;
  let profileFromCloud = false;
  if (!remote.profile) pushProfile = !!local.profile;
  else if (!local.profile || !newer(local.profileUpdatedAt, remote.profileUpdatedAt)) {
    profileFromCloud = !local.profile || JSON.stringify(local.profile) !== JSON.stringify(remote.profile);
    profile = remote.profile;
    profileUpdatedAt = remote.profileUpdatedAt;
  } else pushProfile = true;

  // Custom workouts: the newer list wins as a whole
  let templates = local.templates;
  let templatesUpdatedAt = local.templatesUpdatedAt;
  let pushTemplates = false;
  if (remote.templatesUpdatedAt == null) pushTemplates = local.templates.length > 0 || local.templatesUpdatedAt != null;
  else if (newer(local.templatesUpdatedAt, remote.templatesUpdatedAt)) pushTemplates = true;
  else {
    templates = remote.templates;
    templatesUpdatedAt = remote.templatesUpdatedAt;
  }

  const remoteIds = new Set(remote.logs.map((l) => l.id));
  return {
    merged: { profile, profileUpdatedAt, logs: mergeLogs(local.logs, remote.logs), templates, templatesUpdatedAt },
    push: { profile: pushProfile, templates: pushTemplates, logs: local.logs.filter((l) => !remoteIds.has(l.id)) },
    profileFromCloud,
  };
}

/** Templates stored in the cloud: { updatedAt, items }. Anything malformed counts as "no templates yet". */
export function parseCloudTemplates(v: unknown): { items: CustomTemplate[]; updatedAt: string | null } {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { items: [], updatedAt: null };
  const o = v as { items?: unknown; updatedAt?: unknown };
  const items = Array.isArray(o.items)
    ? (o.items as CustomTemplate[]).filter((t) => t && typeof t.id === 'string' && Array.isArray(t.exercises)).slice(0, 30)
    : [];
  return { items, updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : null };
}
