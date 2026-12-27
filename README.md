# HomeFit: an AI workout coach that puts safety first

[![CI](https://github.com/amirmaksatuly068-beep/homefit/actions/workflows/ci.yml/badge.svg)](https://github.com/amirmaksatuly068-beep/homefit/actions/workflows/ci.yml)
[![Deploy site](https://github.com/amirmaksatuly068-beep/homefit/actions/workflows/deploy-site.yml/badge.svg)](https://github.com/amirmaksatuly068-beep/homefit/actions/workflows/deploy-site.yml)
[![Live smoke test](https://github.com/amirmaksatuly068-beep/homefit/actions/workflows/e2e-nightly.yml/badge.svg)](https://github.com/amirmaksatuly068-beep/homefit/actions/workflows/e2e-nightly.yml)
![Coverage](https://img.shields.io/badge/coverage-94%25-brightgreen)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Русская версия](README.ru.md) · **[Open the app](https://homefit-ai-coach.netlify.app)** ·
[Android APK](https://github.com/amirmaksatuly068-beep/homefit/releases/latest/download/homefit.apk) ·
[About page](https://homefit-ai-coach.netlify.app/about)

HomeFit plans home workouts (kettlebells, dumbbells, pull-up bar, dip bars, bodyweight) for beginners to advanced
athletes. A large language model (Google Gemini) writes the weekly plan, adapts today's workout to how you slept and
how much time you have, answers questions in a chat and suggests an easier version of an exercise that feels too
hard. **The AI only proposes.** Every answer passes deterministic safety checks; plan changes apply only after you
press "Apply"; with no internet the app runs on its own rule-based coach.

<p align="center">
  <img src="docs/screens/en/demo.gif" width="260" alt="A new user fills the questionnaire, gets an AI plan, adapts today's workout, asks for an easier exercise and chats with the coach">
</p>

## Why this project

Most workout apps either give everyone the same plan or let a chatbot improvise one. A chatbot that improvises can
hurt people: a jumping exercise for a bad knee, a 40 kg kettlebell you do not own, twelve sets with five seconds of
rest. HomeFit asks a narrower question: **how do you use an LLM for personal coaching and still guarantee that it
never prescribes something unsafe?** The answer here is three layers of protection plus a study that measures them.

## Screenshots

|                          Weekly plan (AI)                           |                          Today, adapted                           |                                 "Adapt to me"                                 |                          Coach chat                          |                              Progress                               |
| :-----------------------------------------------------------------: | :---------------------------------------------------------------: | :---------------------------------------------------------------------------: | :----------------------------------------------------------: | :-----------------------------------------------------------------: |
| <img src="docs/screens/en/today.jpg" width="160" alt="Weekly plan"> | <img src="docs/screens/en/workout.jpg" width="160" alt="Workout"> | <img src="docs/screens/en/technique.jpg" width="160" alt="Technique variant"> | <img src="docs/screens/en/coach.jpg" width="160" alt="Chat"> | <img src="docs/screens/en/progress.jpg" width="160" alt="Progress"> |

Taken automatically on the live site by a brand-new user with the real AI (`e2e/portfolio.spec.ts`); the progress
screen uses sample history.

## Features

- **Questionnaire**: level, a mini fitness test, goals, exact kettlebell and dumbbell weights, health limits, schedule.
- **Weekly plan**: split by training days, sets/reps/weight by goal and level; the AI improves a rule-based draft.
- **Check-in before a workout**: sleep, energy, stress, soreness, pain, time today; the workout is adapted or, with
  red-flag symptoms, replaced by recovery.
- **Workout screen** with sets, weights, rest timer; **feedback** (RPE 1–10, failed exercises) drives progression.
- **Coach chat** with technique videos; it can **propose** plan changes, which apply only after "Apply".
- **"Adapt to me"**: an easier (or harder) version of an exercise, e.g. on a sofa, shorter range, lighter weight.
- **My workout** builder with warnings for unsuitable exercises; share a workout by link.
- **Progress**: charts, records, 13 achievements, muscle-group balance.
- **Russian and English**, light/dark theme, screen-reader labels, WCAG AA contrast (tested).
- **PWA** that works offline; **Android app** (APK); email sign-in without a password and sync between devices.
- **Privacy**: download all your data, delete your account, anonymous statistics you can switch off.

## How the AI is kept safe

```mermaid
flowchart LR
  A["App: profile, history,<br/>only allowed exercises"] -->|request| B["Edge Function ai-coach"]
  B -->|"prompt + JSON schema"| C["Gemini"]
  C -->|answer| B
  B -->|"server filter: only catalog exercises,<br/>output guard"| D["App safety layer"]
  D -->|"weights you own, ≤ 1 step up,<br/>sane sets/reps/rest, time limit"| U["User"]
  D -.->|"unusable or offline"| R["Rule-based coach"]
  R --> U
```

1. **Prevention**: the model only sees exercises this user may do (equipment, level, health limits, today's pain)
   and must answer in a strict JSON schema.
2. **Server filter** (`supabase/functions/ai-coach`): drops anything outside the catalog; a guard removes leaked
   instructions, links and secrets; prompt-injection text is treated as data.
3. **App safety layer** (`src/domain/safety.ts`): snaps weights to what you own, at most one step above last time,
   clamps volume, removes duplicates, fits the time limit, and falls back to the rule-based workout.

**[The study](docs/research.md)** checks this on 60 synthetic users × 3 tasks × 2 Gemini models: so far 0 unsafe
exercises in 133 real answers, and **795 of 795 deliberately planted mistakes were stopped**. Running the same
checks on the rule-based coach found two real bugs, now fixed.

## Engineering

| Area          | What is there                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack         | Expo SDK 58 (React Native + web), TypeScript, Zustand, Supabase (Postgres, Auth, Edge Functions on Deno), Gemini                                                                                    |
| Tests         | 248 Jest unit tests (≈ 94% coverage), 15 Playwright end-to-end tests with a mocked backend, axe accessibility checks                                                                                |
| Data security | Row Level Security on every table; `supabase/tests/rls.sql` runs 22 checks against the live database                                                                                                |
| CI/CD         | GitHub Actions: lint, types (incl. `deno check` of the server), formatting, tests, web build, e2e; auto-deploy of the site and the AI function; a nightly smoke test of production with the real AI |
| Security      | strict CSP, secret scanning before every push, generic error codes, rate limits and a project-wide AI budget ([SECURITY.md](SECURITY.md))                                                           |
| Scale         | [docs/scaling.md](docs/scaling.md): k6 load test with 50 users (100% correct answers), cost estimate for 1k / 10k / 100k users                                                                      |
| Observability | optional Sentry with personal data switched off; anonymous funnel statistics in the project's own database                                                                                          |

Read more: [architecture](docs/architecture.md) · [decisions (ADR)](docs/adr/README.md) ·
[case study](docs/case-study.md) · [changelog](CHANGELOG.md) · [privacy](docs/privacy.md) · [metrics](docs/metrics.md)

## Run it

```bash
npm install
npx expo start          # scan the QR code with Expo Go, or press w for the web version
npm run verify          # lint, types, formatting, unit tests
npm run build:e2e && npx playwright test   # end-to-end tests against a mocked backend
```

Without Supabase keys the app runs fully offline on the rule-based coach. To connect your own backend, set
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `.env`, apply `supabase/migrations/*.sql`, deploy
`supabase/functions/ai-coach` and set the `GEMINI_API_KEY` secret. The project owner does all of this with the
local control panel (`tools/control-panel`, buttons instead of commands); see [README.ru.md](README.ru.md).

## Project structure

```
app/                     screens (expo-router): questionnaire, today, workout, coach, progress, builder, about…
src/domain/              pure logic: exercise catalog, safety, planner, progression, AI request/response shaping
src/lib/ai/              AI client, one file per action, with offline fallbacks
src/i18n/                Russian (reference) and English dictionaries
supabase/migrations/     database schema, RLS, limits, cleanup job
supabase/functions/ai-coach/   the AI server (Deno): routing, actions/, prompts, model calls, filters
research/                the AI safety study (scenarios, checks, fault injection, analysis)
load/                    k6 load test
e2e/                     Playwright tests
tools/                   control panel, secret scan, generators
```

## Status and roadmap

Version 1.0.0 (December 2026). Built in about ten days as a portfolio project; the plan and every stage are in
[docs/ROADMAP.md](docs/ROADMAP.md). Next: real users and their feedback, finishing the AI study, push reminders on
the web, Sign in with Apple and Google.

## License

[MIT](LICENSE)
