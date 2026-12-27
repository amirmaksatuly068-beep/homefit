// Calls to Google Gemini with model fallbacks and a total time budget.
import { GEMINI_API_KEY, GEMINI_MODEL, FALLBACK_MODELS } from './env.ts';
import {
  GEMINI_TOTAL_BUDGET_MS,
  RETRYABLE_STATUSES,
  attemptTimeout,
  buildModelChain,
  extractGeminiText,
  mockLatencyMs,
  mockModelAnswer,
  usageFrom,
} from './logic.ts';

// Если Google отключит модель или она перегружена, пробуем следующую из списка.
export const MODEL_CHAIN = buildModelChain(GEMINI_MODEL, FALLBACK_MODELS);

export async function callGemini(system: string, payload: unknown, schema: unknown, temperature = 0.4) {
  return (await callGeminiMeta(system, payload, schema, temperature)).out;
}

/** Like callGemini, plus which model answered and the token counts. `models`/`budgetMs` are set only by research mode. */
export async function callGeminiMeta(
  system: string,
  payload: unknown,
  schema: unknown,
  temperature = 0.4,
  models: string[] = MODEL_CHAIN,
  budgetMs = GEMINI_TOTAL_BUDGET_MS,
) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
    generationConfig: {
      temperature,
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  });
  // 404 — модель отключена; 429/500/503/504 — модель перегружена или кончилась её квота; зависла — таймаут.
  // Во всех случаях пробуем следующую модель, а если заняты все — ещё один круг через 2 секунды.
  // Общий бюджет 25 с: приложение ждёт 30 с, и должно успеть получить ответ (или ошибку и включить запасной план).
  const deadline = Date.now() + budgetMs;
  let res: Response | null = null;
  let lastProblem = 'no attempt';
  let answered = '';
  outer: for (let round = 0; round < 2; round++) {
    if (round) await new Promise((r) => setTimeout(r, 2000));
    for (const model of models) {
      const ms = attemptTimeout(deadline, Date.now(), budgetMs > GEMINI_TOTAL_BUDGET_MS ? budgetMs : undefined);
      if (!ms) break outer;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
          body,
          signal: AbortSignal.timeout(ms),
        });
      } catch (e) {
        res = null;
        lastProblem = e instanceof Error && e.name === 'TimeoutError' ? `timeout ${model}` : `network ${model}`;
        console.warn(`Gemini model ${model}: ${lastProblem}, trying next`);
        continue;
      }
      if (!RETRYABLE_STATUSES.has(res.status)) {
        answered = model;
        break outer;
      }
      lastProblem = `${model} ${res.status}`;
      console.warn(`Gemini model ${model} answered ${res.status}, trying next`);
      await res.body?.cancel();
      res = null;
    }
  }
  if (!res) throw new Error(`Gemini unavailable: ${lastProblem}`);
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const data = await res.json();
  const text = extractGeminiText(data);
  if (!text) throw new Error('Empty Gemini response');
  return { out: JSON.parse(text), model: answered, usage: usageFrom(data) };
}

/** How an action asks the model: real Gemini, or the load-test mock (load/k6-ai.js). */
// deno-lint-ignore no-explicit-any
export type Ask = (system: string, payload: unknown, schema: unknown, temperature?: number) => Promise<any>;

export const askGemini: Ask = (system, payload, schema, temperature) => callGemini(system, payload, schema, temperature);

/** Load test: no Gemini call. Waits like the real model, then answers with the request's own draft. */
export function mockAsk(action: string, exerciseId?: string): Ask {
  return async (_system, payload) => {
    await new Promise((r) => setTimeout(r, mockLatencyMs(Math.random())));
    // deno-lint-ignore no-explicit-any
    return mockModelAnswer(action, payload as Record<string, any>, exerciseId);
  };
}
