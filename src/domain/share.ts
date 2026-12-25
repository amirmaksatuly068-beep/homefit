/**
 * Sharing a custom workout as a link: https://…/import?w=<code>.
 * The code is compact JSON in base64url; nothing goes through a server. A link can come from anyone,
 * so decoding is strict: size limits, known exercise ids only, and numbers are clamped again on import
 * (normalizeCustomExercise). Unsuitable exercises are shown with warnings and added only with consent.
 */
import { exerciseWarnings, normalizeCustomExercise } from './custom';
import { CustomTemplate, Exercise, PlannedExercise, Profile } from './types';

const VERSION = 1;
export const MAX_CODE_LENGTH = 4000;
const MAX_EXERCISES = 30;

/* ---------- base64url over UTF-8 (no btoa/TextEncoder: works the same on web, phone and in tests) ---------- */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function utf8Encode(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function utf8Decode(bytes: number[]): string {
  let s = '';
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    const n = b < 0x80 ? 1 : b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 0;
    if (!n || i + n > bytes.length) throw new Error('bad utf-8');
    let c = n === 1 ? b : b & (0xff >> (n + 1));
    for (let k = 1; k < n; k++) {
      if ((bytes[i + k] & 0xc0) !== 0x80) throw new Error('bad utf-8');
      c = (c << 6) | (bytes[i + k] & 63);
    }
    s += String.fromCodePoint(c);
    i += n;
  }
  return s;
}

export function toBase64Url(s: string): string {
  const b = utf8Encode(s);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    if (i + 1 < b.length) out += ALPHABET[(n >> 6) & 63];
    if (i + 2 < b.length) out += ALPHABET[n & 63];
  }
  return out;
}

export function fromBase64Url(code: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(code) || code.length % 4 === 1) throw new Error('bad base64url');
  const bytes: number[] = [];
  for (let i = 0; i < code.length; i += 4) {
    const chunk = code.slice(i, i + 4);
    const n = [...chunk].reduce((acc, ch, k) => acc | (ALPHABET.indexOf(ch) << (18 - 6 * k)), 0);
    bytes.push((n >> 16) & 255);
    if (chunk.length > 2) bytes.push((n >> 8) & 255);
    if (chunk.length > 3) bytes.push(n & 255);
  }
  return utf8Decode(bytes);
}

/* ---------- workout ⇄ code ---------- */

/** [exerciseId, sets, reps or seconds, weightKg or 0, restSec] */
type Row = [string, number, number, number, number];

export function encodeTemplate(t: Pick<CustomTemplate, 'title' | 'exercises'>): string {
  const rows: Row[] = t.exercises
    .slice(0, MAX_EXERCISES)
    .map((pe) => [pe.exerciseId, pe.sets, pe.reps ?? pe.seconds ?? 0, pe.weightKg ?? 0, pe.restSec]);
  return toBase64Url(JSON.stringify({ v: VERSION, t: t.title.trim().slice(0, 60), e: rows }));
}

export function shareUrl(origin: string, t: Pick<CustomTemplate, 'title' | 'exercises'>): string {
  return `${origin.replace(/\/+$/, '')}/import?w=${encodeTemplate(t)}`;
}

export interface SharedWorkout {
  title: string;
  exercises: PlannedExercise[];
  /** Entries dropped because the exercise is unknown (another app version, or a forged link). */
  skipped: number;
}

const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

/** Removes control characters and markup brackets from a title that came from a link. */
function cleanTitle(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 60);
}

/** Decodes and validates a link code. null — the link is broken or not a HomeFit workout. */
export function decodeTemplate(code: string, getEx: (id: string) => Exercise | undefined): SharedWorkout | null {
  if (!code || code.length > MAX_CODE_LENGTH) return null;
  let data: unknown;
  try {
    data = JSON.parse(fromBase64Url(code));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as { v?: unknown; t?: unknown; e?: unknown };
  if (d.v !== VERSION || !Array.isArray(d.e) || d.e.length === 0 || d.e.length > MAX_EXERCISES) return null;
  const exercises: PlannedExercise[] = [];
  let skipped = 0;
  for (const row of d.e) {
    if (!Array.isArray(row) || typeof row[0] !== 'string') return null;
    const ex = getEx(row[0]);
    const sets = num(row[1], 1, 20);
    const amount = num(row[2], 0, 3600);
    const kg = num(row[3], 0, 500);
    const rest = num(row[4], 0, 3600);
    if (sets == null || amount == null || kg == null || rest == null) return null;
    if (!ex) {
      skipped++;
      continue;
    }
    const pe: PlannedExercise = { exerciseId: ex.id, sets, restSec: rest };
    if (ex.mode === 'time') pe.seconds = amount;
    else pe.reps = amount;
    if (kg > 0) pe.weightKg = kg;
    exercises.push(pe);
  }
  if (!exercises.length) return null;
  return { title: cleanTitle(d.t), exercises, skipped };
}

export interface ImportItem {
  exercise: PlannedExercise;
  name: string;
  /** Why it may not suit this person (empty — fine). */
  warnings: string[];
}

/** Prepares a shared workout for this person: limits applied, warnings listed per exercise. */
export function prepareImport(shared: SharedWorkout, profile: Profile, getEx: (id: string) => Exercise | undefined): ImportItem[] {
  return shared.exercises.flatMap((pe) => {
    const ex = getEx(pe.exerciseId);
    if (!ex) return [];
    return [{ exercise: normalizeCustomExercise(pe, ex, profile), name: ex.name, warnings: exerciseWarnings(ex, profile) }];
  });
}

/** Builds the template to save. withUnsuitable=false leaves out exercises that have warnings. */
export function toTemplate(
  title: string,
  items: ImportItem[],
  withUnsuitable: boolean,
  id: string,
  now = new Date().toISOString(),
): CustomTemplate | null {
  const exercises = items.filter((i) => withUnsuitable || !i.warnings.length).map((i) => i.exercise);
  if (!exercises.length) return null;
  return { id, title, exercises, warmup: [], createdAt: now, updatedAt: now };
}
