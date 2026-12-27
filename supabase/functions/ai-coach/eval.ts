// ───────────── Research mode ─────────────
// Only the owner's research script (research/run-eval.ts) knows EVAL_SECRET. It asks ONE chosen model, with no
// fallback, and gets back both the raw model answer and what the normal server filter keeps, plus latency and tokens.
// No user account, no ai_logs, no YouTube searches. Browsers cannot send this header (it is not in CORS).
import { EVAL_SECRET } from './env.ts';
import { EX, allowedFrom, exName, isKnownExercise } from './exercises.ts';
import { callGeminiMeta } from './gemini.ts';
import { json, readBody } from './http.ts';
import { EVAL_ACTIONS, buildPayload, filterWorkout, guardOutput, isEvalAuthorized, parseLang, pickEvalModel, pickSwap } from './logic.ts';
import { ADAPT_SCHEMA, PLAN_SCHEMA, SYSTEM_ADAPT, SYSTEM_PLAN, SYSTEM_TECHNIQUE, TECHNIQUE_SCHEMA, withLang } from './prompts.ts';

const EVAL_BUDGET_MS = 90_000;

export async function handleEval(req: Request): Promise<Response> {
  if (!isEvalAuthorized(req.headers.get('x-homefit-eval'), EVAL_SECRET)) return json({ error: 'unauthorized' }, 401);
  const read = await readBody(req);
  if ('error' in read) return read.error;
  const body = read.body;
  const action = body.action;
  if (!(EVAL_ACTIONS as readonly string[]).includes(action)) return json({ error: 'unknown action' }, 400);
  const model = pickEvalModel(body.evalModel);
  if (!model) return json({ error: 'unknown model' }, 400);
  const lang = parseLang(body.lang);
  const payload = buildPayload(body);
  if (!Array.isArray(payload.catalog) || payload.catalog.length === 0) return json({ error: 'empty catalog' }, 400);
  const allowed = allowedFrom(payload.catalog);
  const started = Date.now();
  try {
    let meta;
    let result;
    if (action === 'plan') {
      meta = await callGeminiMeta(withLang(SYSTEM_PLAN, lang), payload, PLAN_SCHEMA, 0.4, [model], EVAL_BUDGET_MS);
      result = { coachNote: meta.out.coachNote, workouts: (meta.out.workouts ?? []).map((w: unknown) => filterWorkout(w, allowed)) };
    } else if (action === 'adapt') {
      meta = await callGeminiMeta(withLang(SYSTEM_ADAPT, lang), payload, ADAPT_SCHEMA, 0.4, [model], EVAL_BUDGET_MS);
      result = { workout: filterWorkout(meta.out.workout, allowed) };
    } else {
      const id = String(body.exerciseId ?? '');
      if (!isKnownExercise(id)) return json({ error: 'unknown exercise' }, 400);
      meta = await callGeminiMeta(
        withLang(SYSTEM_TECHNIQUE, lang),
        { ...payload, exercise: { id, ...EX[id], name: exName(id, lang) } },
        TECHNIQUE_SCHEMA,
        0.5,
        [model],
        EVAL_BUDGET_MS,
      );
      result = { technique: { ...meta.out, swapExerciseId: pickSwap(meta.out.swapExerciseId, id, allowed, isKnownExercise) }, videos: [] };
    }
    const safe = guardOutput(result, lang);
    return json({ ...safe, eval: { model: meta.model, latencyMs: Date.now() - started, usage: meta.usage, raw: meta.out } });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // Status and model only: no request text is returned.
    return json({ error: 'ai_failed', eval: { model, latencyMs: Date.now() - started, detail: message.slice(0, 200) } }, 502);
  }
}
