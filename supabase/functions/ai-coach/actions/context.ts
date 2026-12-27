import type { Ask } from '../gemini.ts';
import type { Lang } from '../logic.ts';
import type { Admin } from '../store.ts';

/** Everything an AI action needs. Built once per request in index.ts. */
export interface ActionContext {
  admin: Admin;
  userId: string;
  // deno-lint-ignore no-explicit-any
  body: Record<string, any>;
  /** The request without `action`, every value bounded (buildPayload). */
  // deno-lint-ignore no-explicit-any
  payload: Record<string, any>;
  /** Exercises in both the client's catalog and the server's list. */
  allowed: Set<string>;
  lang: Lang;
  /** Real Gemini or the load-test mock. */
  ask: Ask;
  /** Load-test request: cache keys get their own prefix, YouTube is never searched. */
  load: boolean;
}

/** What an action returns before the last output guard; `cached` marks a technique answer from the cache. */
// deno-lint-ignore no-explicit-any
export type ActionResult = { result: Record<string, any>; cached?: boolean } | { error: Response };
