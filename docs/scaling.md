# Scaling HomeFit: what breaks first and what it costs

[Русская версия](scaling.ru.md)

HomeFit runs on free tiers: Netlify (static site), Supabase (Postgres, Auth, one Edge Function) and the Gemini API.
This document answers two questions: **how many users does the current setup carry, and what has to change at
1 000, 10 000 and 100 000 users?** The numbers come from measurements in this repository (request sizes, token
counts from the [AI research](research.md), a load test) and from the providers' price lists (December 2026).

## 1. What one user costs

Only the AI coach costs money per request. Everything else (the site, the rule-based planner, the workout screens)
runs on the phone or is a static file.

| Measured                          | Value                                                    | Source                                 |
| --------------------------------- | -------------------------------------------------------- | -------------------------------------- |
| Request body (what the app sends) | plan 5.7 KB, adapt 5.1 KB, technique 4.1 KB, chat 5.8 KB | `load/make-payloads.ts`, 20 test users |
| Server answer                     | plan 3.4 KB, adapt 1.0 KB, technique 1.5 KB              | `research/results/raw.jsonl`           |
| Tokens per request (flash-lite)   | ≈ 2 600 input + 370–1 330 output                         | research, 118 answers                  |
| Gemini latency (flash-lite)       | median 1.9–3.9 s                                         | research                               |
| Price, gemini-3.5-flash-lite      | $0.30 / 1M input, $2.50 / 1M output tokens               | Google price list (paid tier)          |
| **Price per AI request**          | **≈ $0.002** (input $0.0008 + output $0.0012)            | calculated                             |

**Usage model** (an assumption, stated so it can be checked against the real statistics in `docs/metrics.md`):
an engaged user trains 3 days a week; a training day costs about 4 AI requests (adapt today's workout, the review
after it, 1–2 chat messages, sometimes «Подстроить под меня»), plus one weekly plan, about 14 requests a week.
If half of the monthly users are active in a given week, that is **≈ 1 AI request per monthly user per day**.
The busiest hour carries ≈ 12% of a day's requests (evening workouts).

## 2. What was built in this stage

| Change                                                                                               | Why it matters for scale                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Daily counters** (`ai_usage` + `ai_take()` in Postgres) instead of `count(*)` over the AI journal  | The old limit check counted a user's journal rows on every request: its cost grew with the journal. Now it is one row update, atomic, and a refused request is not counted.                                                                                          |
| **Project-wide daily budget** (`AI_PROJECT_DAILY_LIMIT`, default 900)                                | Protects the shared Gemini quota and the bill: past the budget the coach says "busy" and the app uses the rule-based plan, instead of an error or a surprise invoice.                                                                                                |
| **"Coach is busy"** answer (503) when every model is overloaded or the budget is used up             | Users see a clear message; plans and adaptations silently fall back to the rules.                                                                                                                                                                                    |
| **Technique cache** (`ai_cache`, 30 days)                                                            | The same «Подстроить под меня» question (exercise, reasons, equipment, level, health areas, language) is answered once. Requests with anything the user wrote are never cached, so nobody sees another person's words. A cache hit costs no AI request and no limit. |
| **Indexes** `ai_logs(user_id, action, created_at)`, `ai_logs(created_at)`, `video_cache(updated_at)` | Match the real queries: data export, the owner's error view, and the nightly cleanup.                                                                                                                                                                                |
| **Nightly cleanup** (`pg_cron`, 03:17 UTC)                                                           | AI journal older than 30 days, counters older than 2 days, stale caches. Keeps the database inside the free 500 MB and is better for privacy.                                                                                                                        |
| **Modules**                                                                                          | `supabase/functions/ai-coach/index.ts` (623 lines) and `src/lib/ai.ts` (281 lines) are split into one file per action; the 233 existing tests passed unchanged.                                                                                                      |

## 3. Load test

`load/k6-ai.js` (control panel → «Нагрузочный тест»): 50 virtual users for about 1.5 minutes send the same requests
the app sends (plans, adaptations, technique, chat), with 1–3 s of "reading time" between requests. A secret header
switches the server to a **mock model**: it waits 1.5–4.5 s like the real small model and answers with the
request's own draft. So no AI quota is used, while sign-in, daily counters, the cache, the safety filters and the
journal all run for real. Afterwards the panel deletes every row the test wrote.

<!-- load-results -->

Run on 27 Dec 2026 (`load/results/summary.json`), 50 users, 60 s at full load:

| Measured                         | Result                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------- |
| Requests                         | 814 (7.8 per second)                                                         |
| Answered correctly by the server | **100%** of the 754 answers that arrived; 0 limit errors, 0 "busy", 0 errors |
| Time per request                 | median 3.4 s, p95 4.7 s, max 5.9 s                                           |
| …of which the mock model         | 1.5–4.5 s (median 3.0 s), so the server's own work is ≈ 0.3–0.4 s            |
| AI journal                       | 762 rows written, 0 failures (all deleted after the test)                    |
| Lost on the way                  | 60 (7.4%): the connection was reset between the home computer and Supabase   |
| Technique answers from the cache | 11 of 260 (4%)                                                               |

What this shows:

- **The server is not the bottleneck at this size.** 7.8 requests per second is ≈ 2.4× the estimated peak of
  100 000 users (section 4), and the server added only a few hundred milliseconds on top of the model's time. The
  per-user and project counters (`ai_take`, one shared row) did not slow anything down.
- **Lost connections are a network problem, and the app now copes with them.** The test ran over a mobile
  hotspot; 60 requests were lost twice in a row, 8 of them after the server had already answered. Real users are
  often on mobile internet too, so the app now retries once when a connection breaks before any answer (a server
  answer, even an error, is never retried, so the daily limit is not spent twice).
- **The low cache rate comes from the test data.** 18 of the 20 test users' technique questions contain a note
  they wrote ("my knee hurts…"), and such requests are never cached on purpose. With real users the rate depends on
  how many leave the note empty; the journal marks cached answers (`response.cached`), so it can be measured.

<!-- /load-results -->

## 4. 1 000, 10 000, 100 000 users

Assumptions from section 1: ≈ 1 AI request per monthly user per day, $0.002 per request, a journal row ≈ 5 KB
(request + answer, before Postgres compression), each AI request ≈ 1 Edge Function call plus ≈ 1 more for videos.

|                                   | 1 000 users                 | 10 000 users                       | 100 000 users                                |
| --------------------------------- | --------------------------- | ---------------------------------- | -------------------------------------------- |
| AI requests per day               | ≈ 1 000                     | ≈ 10 000                           | ≈ 100 000                                    |
| Busiest hour                      | ≈ 120 / h (0.03 / s)        | ≈ 1 200 / h (0.3 / s)              | ≈ 12 000 / h (3.3 / s), bursts ×3            |
| Requests in flight (≈ 3 s each)   | < 1                         | 1–2                                | ≈ 10, bursts ≈ 30                            |
| Edge Function calls per month     | ≈ 60 000                    | ≈ 600 000                          | ≈ 6 000 000                                  |
| AI journal (30 days, full rows)   | ≈ 150 MB                    | ≈ 1.5 GB                           | ≈ 15 GB                                      |
| Gemini cost per month (paid tier) | ≈ $60 (or free tier)        | ≈ $600                             | ≈ $6 000 before optimisations                |
| Supabase plan                     | **Free** ($0)               | **Pro** ($25)                      | **Pro** + usage (≈ $25 + $8 calls + compute) |
| What breaks first                 | the free Gemini daily quota | Supabase free: 500 MB, 500 k calls | the Gemini bill; the journal size            |

### 1 000 users: the current setup works

- **Supabase Free** holds: 60 k of 500 k function calls, 1 k of 50 k sign-ins, the journal ≈ 150 MB of 500 MB
  thanks to the 30-day cleanup.
- **The limit is Gemini's free daily quota** (the research saw the larger model stop after ≈ 10 answers a day;
  the small one has a higher but unpublished cap). The project budget (900 a day) turns that into a "busy" message
  plus the rule-based plan instead of errors. **Change:** enable the paid Gemini tier (≈ $60 a month) and raise
  `AI_PROJECT_DAILY_LIMIT`.
- Free Supabase projects pause after a week without traffic; with real users this does not happen.

### 10 000 users: move to paid plans

- **Supabase Pro ($25/month)**: 600 k function calls exceed the free 500 k, and the full journal (≈ 1.5 GB)
  exceeds 500 MB. Pro includes 2 M calls and 8 GB.
- **Store less in the journal.** Keep the full request only for failed answers (for debugging) and only metadata
  for successful ones (action, model, time, ok): ≈ 200 bytes instead of 5 KB, so ≈ 60 MB instead of 1.5 GB. This is
  also better for privacy.
- **Gemini ≈ $600/month.** Cheapest wins: the technique cache (already built), and Gemini **context caching** for
  the fixed part of the prompt (system prompt + exercise catalog ≈ 2 000 of the 2 600 input tokens): cached input
  costs $0.03 instead of $0.30 per million, which cuts the input cost by ≈ 70%.
- 0.3 requests per second is nothing for Postgres or the Edge runtime: the load test sends ≈ 30× more.

### 100 000 users: cost and data, not servers

- **Traffic is still small for the infrastructure**: ≈ 3 requests per second at peak, ≈ 30 in bursts, close to what
  the load test sends with 50 users. Edge Functions scale out by themselves; most of a request's time is waiting
  for Gemini, which costs no CPU.
- **The one shared hot spot is the project counter row** (`ai_usage`, all-zero user id): every AI request updates
  it. Postgres handles hundreds of updates per second on one row, so 3–30 per second is fine; past that, split it
  into N rows (`bucket || random(0..N-1)`) and sum them.
- **Gemini ≈ $6 000/month is the real problem.** In order of effect: context caching (≈ −28% of the total),
  answering plans with the rule-based draft when the user's week did not change (the AI mostly keeps the draft:
  similarity 0.87 in the research), the Batch API at half price for the weekly plans that can be generated
  overnight, and a paid tier in the app to cover the rest.
- **Supabase**: Pro with usage: 6 M calls (+$8), 100 k sign-ins (the Pro limit; above it $0.00325 per user), a
  larger compute size for the connection pool. The metadata-only journal is ≈ 600 MB.
- **Abuse** matters more at this size: the per-user limit (40 a day) and the project budget already cap the damage
  of one account; anonymous sign-ins should also get a CAPTCHA (Supabase Auth supports hCaptcha/Turnstile).

## 5. Limits of this analysis

- The usage model is an estimate; replace it with real numbers from `docs/metrics.md` once there are users.
- The load test runs from one home computer over a home connection, against the live free-tier project, for
  1.5 minutes. It shows that the design has no bottleneck at this size, not the absolute maximum.
- Prices change; the Gemini free-tier daily cap for 3.5 Flash-Lite is not published.
- Netlify (static files, a CDN) is not a factor at any of these sizes and is not analysed.

## Files

- `supabase/migrations/20261227000000_scaling.sql`: indexes, `ai_usage` + `ai_take()`, `ai_cache`, cleanup job.
- `supabase/functions/ai-coach/`: `index.ts` (routing), `actions/*.ts`, `store.ts` (limits, cache), `gemini.ts`
  (model calls + load-test mock), `prompts.ts`, `youtube.ts`, `eval.ts`, `logic.ts` (pure, unit-tested).
- `src/lib/ai/`: the app side, one file per action; `client.ts` turns 429/503 into "limit"/"busy".
- `load/k6-ai.js`, `load/make-payloads.ts`, `load/results/summary.json`.
- Tests: `supabase/tests/ai-coach-scaling.test.ts`, the limit and access checks in `supabase/tests/rls.sql`.
