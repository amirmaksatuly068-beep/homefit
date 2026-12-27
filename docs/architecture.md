# Architecture

[Русская версия](architecture.ru.md)

HomeFit is one TypeScript codebase that runs as an Android/iOS app and as a website (Expo), a small Supabase backend
(Postgres + Auth + one Edge Function) and Google Gemini. The design rule behind every part: **the app must work and
stay safe without the AI.** The AI makes it better; it is never required and never trusted.

## 1. System

```mermaid
flowchart TB
  subgraph Device["Phone or browser"]
    UI["Screens (expo-router)"]
    Domain["src/domain<br/>planner · safety · progression · catalog"]
    Store["Zustand store<br/>+ AsyncStorage / localStorage"]
    AIc["src/lib/ai<br/>AI client + fallbacks"]
    UI --> Domain
    UI --> Store
    UI --> AIc
    AIc --> Domain
  end
  subgraph Supabase
    Auth["Auth<br/>anonymous / email code"]
    DB[("Postgres + RLS<br/>profiles · workout_logs · ai_logs<br/>ai_usage · ai_cache · video_cache<br/>app_feedback · events")]
    Fn["Edge Function ai-coach (Deno)"]
    Cron["pg_cron: nightly cleanup"]
  end
  Gemini["Google Gemini"]
  YT["YouTube Data API"]
  Netlify["Netlify (static site, CDN)"]

  Netlify -. serves the web app .-> Device
  Store <-->|"sync (own rows only)"| DB
  Device -->|sign in| Auth
  AIc -->|"JWT + request"| Fn
  Fn --> Gemini
  Fn --> YT
  Fn --> DB
  Cron --> DB
```

| Part           | Where                                   | Responsibility                                                                                                                                                       |
| -------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Screens        | `app/`                                  | Questionnaire, today, check-in, workout, feedback, coach chat, exercises, progress, builder, profile, about, import                                                  |
| Domain logic   | `src/domain/`                           | Pure functions with tests: exercise catalog (57, ru/en), contraindications, rule-based planner, progression, safety layer, achievements, AI request/response shaping |
| State          | `src/store/`                            | Zustand store persisted on the device; works with no account and no network                                                                                          |
| AI client      | `src/lib/ai/`                           | One file per action; every failure ends in a rule-based answer or a clear message                                                                                    |
| Sync           | `src/lib/sync.ts`, `src/domain/sync.ts` | Merges the device's data with the account's rows (guest data is kept when you sign in)                                                                               |
| AI server      | `supabase/functions/ai-coach/`          | Auth check, limits, prompts, Gemini calls with fallbacks, server filter, output guard, cache, journal                                                                |
| Database       | `supabase/migrations/`                  | Tables, Row Level Security, grants, limit function, cleanup job                                                                                                      |
| Static hosting | Netlify                                 | The web build, security headers (`public/_headers`), PWA service worker                                                                                              |

## 2. One AI request, end to end

```mermaid
sequenceDiagram
  participant U as User
  participant A as App (src/lib/ai)
  participant F as ai-coach
  participant P as Postgres
  participant G as Gemini
  U->>A: "Get my workout" (check-in)
  A->>A: rule-based draft + allowed exercises only (src/domain)
  A->>F: POST {action, profile, catalog, history, draft, lang} + JWT
  F->>F: verify JWT, bound every field (150 KB max)
  F->>P: ai_take(user, 'ai', 40, 900)
  P-->>F: ok / user_limit (429) / project_limit (503 busy)
  F->>G: system prompt + JSON schema + request as data
  G-->>F: JSON answer (or 429/503 → next model)
  F->>F: drop non-catalog exercises, guard output
  F->>P: ai_logs row
  F-->>A: answer
  A->>A: safety layer: weights, volume, duplicates, time
  A-->>U: adapted workout (or the draft if unusable)
```

Details that matter:

- **The draft comes first.** The app always computes the rule-based answer before asking the AI; the AI is asked
  to improve it. If anything fails (offline, limit, busy, timeout after 30 s, a broken answer), the user gets the draft.
- **Model chain.** `gemini-3.5-flash-lite`, then three fallbacks; a 25 s total budget so the app's 30 s timeout is
  never hit. If every model fails, the answer is "busy" (503), not an error.
- **Plan changes** from the chat or the post-workout review are returned as a _proposal_; they pass the same safety
  layer and change the plan only after "Apply".
- **Limits** are counted per UTC day in `ai_usage` by one atomic Postgres function, per user and for the whole
  project. «Подстроить под меня» answers to identical impersonal questions are cached for 30 days.
- **Research and load-test modes** are switched on by an owner-only secret header that browsers cannot send (it is
  not allowed by CORS).

## 3. Data

| Table                     | Written by              | Read by                        | Kept                   |
| ------------------------- | ----------------------- | ------------------------------ | ---------------------- |
| `profiles`                | the user (RLS: own row) | the user                       | until account deletion |
| `workout_logs`            | the user                | the user                       | until account deletion |
| `ai_logs`                 | the AI server           | the user (own rows), the owner | 30 days                |
| `ai_usage`                | the AI server           | the AI server                  | 2 days                 |
| `ai_cache`, `video_cache` | the AI server           | the AI server                  | 30 / 60 days           |
| `app_feedback`            | the user (max 5 a day)  | the user (own), the owner      | until deletion         |
| `events`                  | anyone (insert only)    | the owner                      | anonymous, no user id  |

Every table has Row Level Security; `supabase/tests/rls.sql` proves 22 properties on the live database (nobody reads
or changes another user's rows; users cannot touch server tables or call the limit function; limits count correctly).
Deleting the account removes all of a user's rows through `on delete cascade`.

## 4. Security boundaries

- **Secrets** (Gemini, YouTube, Supabase service role, SMTP, research key) live only in Supabase secrets or on the
  owner's computer; `tools/check-secrets.mjs` blocks a push that contains one. The site only has the public key.
- **The AI is untrusted input**: the server filter and the app's safety layer are deterministic code with unit tests;
  user text is passed to the model as data, with a canary that detects instruction leaks.
- **Web**: strict Content-Security-Policy (own domain, Supabase, YouTube images), no third-party scripts.
- **Errors**: clients get generic codes (`ai_failed`, `busy`, `rate_limited`); details stay in the server journal.

See [SECURITY.md](../SECURITY.md) and [privacy.md](privacy.md).

## 5. Delivery

```mermaid
flowchart LR
  Dev["git push"] --> CI["CI: secret scan, ESLint, tsc,<br/>deno check, Prettier, Jest, web build,<br/>Playwright (mocked backend)"]
  Dev --> Site["Deploy site → Netlify<br/>(main = production, PR = preview)"]
  Dev -->|"supabase/functions changed"| Fn["Deploy AI function → Supabase"]
  Nightly["every night"] --> Smoke["Playwright on production<br/>with the real AI"]
  Panel["Control panel (owner)"] --> Mig["migrations, secrets, RLS test,<br/>AI research, load test, APK"]
```

Database migrations are applied by the owner from the control panel **before** pushing server code that needs
them (the panel's "enable" step runs every migration; they are idempotent).

## 6. Tests

| Level      | Tool               | What                                                                                                 |
| ---------- | ------------------ | ---------------------------------------------------------------------------------------------------- |
| Unit       | Jest (248)         | domain logic, store, AI client with a mocked server, server logic, i18n, research checks             |
| Database   | SQL (22 checks)    | RLS and limits on the live database, rolled back                                                     |
| End to end | Playwright (15)    | new user flow, builder, sharing, two-device sign-in, offline, CSP, axe accessibility, mocked backend |
| Production | Playwright nightly | the live site with the real AI                                                                       |
| AI quality | `research/`        | 60 synthetic users × 3 tasks × 2 models; fault injection (795 planted mistakes)                      |
| Load       | k6                 | 50 users against the live server with a mock model                                                   |
