// Список упражнений сервера (id → название). Названия берём отсюда, а не из запроса.
import EXERCISES from './exercises.json' with { type: 'json' };
import type { Lang } from './logic.ts';

export const EX = EXERCISES as Record<string, { name: string; nameEn?: string; equipment?: string; easier?: string; harder?: string }>;

/** Exercise name in the interface language (Russian if there is no English name). */
export const exName = (id: string, lang: Lang) => (lang === 'en' && EX[id].nameEn) || EX[id].name;
export const isKnownExercise = (id: string) => Object.hasOwn(EX, id);

/** Exercises that are both in the client's catalog and in the server's list. */
export function allowedFrom(catalog: unknown[]): Set<string> {
  return new Set<string>(catalog.map((c) => String((c as { id?: unknown })?.id ?? '')).filter((id: string) => isKnownExercise(id)));
}
