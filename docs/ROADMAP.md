# HomeFit roadmap: from working app to portfolio project (3 weeks)

> Русская версия: [ROADMAP.ru.md](ROADMAP.ru.md)

## Context

HomeFit is live at https://homefit-ai-coach.netlify.app.

Stack: Expo SDK 58 (React Native + web), Zustand, Supabase (Postgres + Row Level Security + Edge Function `ai-coach`), Google Gemini, YouTube Data API, Netlify.

What already exists:

- 42 Jest tests;
- an AI safety layer: `src/domain/safety.ts`, `sanitizeWorkout`/`sanitizeExercises`;
- a local button-based "control panel" for deploys: `tools/control-panel`.

Goal: turn HomeFit into a portfolio project for university applications and a public GitHub repository.

- **Language:** English first, with a full Russian copy.
- **Timeline:** a 1–2 month scope compressed into 2–3 weeks.
- **Focus:** engineering quality, real users and AI evaluation research.

Ground rules:

- The project owner does not type terminal commands. Everything runs through control-panel buttons or is done by Claude.
- Secrets (Supabase token, Gemini and YouTube keys) never go into git, into the website or into chat.
- AI plan changes apply only after the user taps "Apply".
- Make a backup before every stage.

What is missing for a strong portfolio:

- git history, `LICENSE`, CI, linting;
- an English UI;
- e2e tests in the repo;
- PWA, monitoring, analytics;
- AI quality measurements;
- architecture docs.

Known debt:

- The Edge Function has no tests (Deno is not installed).
- No store tests: `finishWorkout` for custom workouts, stale proposals.
- "fetch failed" network errors in the control panel are not retried.
- Unused `React` imports.
- The grants migration (`20261222000000_grants.sql`) was added only after a production bug. An RLS test is needed.

---

## Week 1 — foundation and GitHub

### Stage 0. Repository and hygiene (days 1–2)

- Install portable **Git** (`C:\Users\User\tools\git`) plus **GitHub CLI** or GitHub Desktop. Sign in to GitHub through the browser.
- `.gitignore` must cover `.env`, `tools/control-panel/local-state.json`, `.netlify/`, `supabase/.temp/`, `dist/`, `node_modules/`, `.expo/`.
- `tools/check-secrets.mjs` scans tracked files for `sbp_`, `AIza`, `service_role` and `eyJ…` tokens. It blocks every push.
- `LICENSE` (MIT); ask the owner for the author name.
- `.editorconfig`, **ESLint** (`eslint-config-expo`), **Prettier**, `lint`/`format` scripts. Remove unused imports.
- First commit to a private `homefit` repo. Make it public only with the owner's explicit consent.
- Control panel: a "📤 Push to GitHub" button. It runs fixed git commands, validates the commit message and runs the secret check first.

### Stage 1. CI/CD and tests (days 3–5)

- **GitHub Actions** `ci.yml`: `npm ci` → `lint` → `tsc` → `jest --coverage` → `expo export -p web`. Badges in the README.
- **Deploys:**
  - Netlify connected to GitHub: a preview for every PR, production from `main`.
  - `deploy-function.yml`: runs `supabase functions deploy` with repo secrets `SUPABASE_ACCESS_TOKEN` and `PROJECT_REF`.
- **Edge Function tests:**
  - Move pure logic into `supabase/functions/ai-coach/logic.ts`: `filterWorkout`, `cleanChanges`, model fallback (`MODEL_CHAIN`/`RETRYABLE`), video query normalization.
  - Test it with Jest on Node.
- **Store tests** (`src/store/__tests__/`, mocked AsyncStorage):
  - custom workouts are not auto-progressed;
  - `keepCustom` keeps custom workouts when the plan is rebuilt;
  - stale proposals;
  - `scheduleTemplate`;
  - `applyVariantToWorkout`.
- **AI client tests** (`src/lib/__tests__/ai.test.ts`): 429 → `rate_limited`, offline fallback, `adaptTechnique` fallback.
- **E2E** with **Playwright** (`e2e/new-user.spec.ts`):
  - scenario: onboarding → workout builder with warning → "Adapt for me" → chat;
  - AI mocked with `page.route` in CI;
  - a nightly run against the real AI.
- **RLS test** (`supabase/tests/rls.sql`): two anonymous users cannot see each other's data.
- Coverage targets: domain ≥ 90%, overall ≥ 70%.

### Stage 2. Reliability and security (days 6–7)

- Control panel: retry `fetch` 3 times with backoff.
- Edge Function:
  - prompt-injection hardening: user text is passed to the model as data only;
  - adversarial tests;
  - message length limits;
  - a 25 s timeout on Gemini calls.
- `public/_headers`: CSP (own origin, `*.supabase.co`, YouTube), `X-Content-Type-Options`, `Referrer-Policy`.
- **Sentry** (free tier). Explain to the owner which data it sends and get consent first.
- Account deletion and JSON data export in Profile.
- `SECURITY.md` and `docs/privacy.md`.

---

## Week 2 — product and real users

### Stage 3. English UI and accessibility (days 8–9)

- All UI strings move to `src/i18n/{ru,en}.ts`, read through a `useT()` hook. Language switcher in Profile; the browser language is the default.
- Exercise catalog (57 items): add `nameEn/stepsEn/tipsEn`. Regenerate `exercises.json` with `tools/gen-exercises.mjs`.
- The AI answers in the UI language: a `lang` field in requests.
- Accessibility:
  - `accessibilityLabel`/roles on icon buttons;
  - WCAG AA contrast;
  - axe checks in Playwright.

### Stage 4. New features (days 10–12)

1. **PWA**: manifest, icons, service worker with an offline shell.
2. **Reminders**: Notification API on the web, `expo-notifications` on Android.
3. **Share a custom workout** by link: base64 in the URL, validated with `normalizeCustomExercise`.
4. **Goals and achievements**:
   - week streaks (`weekStreak` already exists);
   - personal-record badges;
   - volume per muscle group.
5. **Email magic-link sign-in** with cross-device sync. `app/account.tsx` and `src/lib/sync.ts` already exist.
6. **Light/dark theme.**

### Stage 5. Real users (days 12–14, then ongoing)

- **Landing page** at `/about`: features, screenshots, GIF, "Open app" and "GitHub" buttons.
- **Privacy-friendly analytics** (PostHog EU or Plausible), explained to the owner first.
  - Events: onboarding completed, workout started/finished, AI variant applied.
  - Funnel in `docs/metrics.md`.
- **In-app feedback form**: a `feedback` table with RLS.
- **Android APK** via EAS `preview`. Optional: Google Play internal testing ($25 developer account; ask the owner).
- Target before applying: 20–50 real users and 3–5 testimonials.

---

## Week 3 — AI research, scaling, presentation

### Stage 6. AI quality research (days 15–17)

Research question: _how safely does an LLM write workouts, and how many errors does the validation layer catch?_

- `research/scenarios.json`: 60 profiles (level, equipment, health limits, pain today) × `plan`, `adapt`, `technique`.
- `research/run-eval.mjs` (a control-panel button) writes a CSV with these metrics:
  - valid JSON;
  - how often `sanitizeWorkout` changed the output;
  - contraindicated exercises before and after filtering;
  - weight jumps larger than one step;
  - latency and token cost.
- Compare at least 2 Gemini models and the rule-based planner `generateWeekRules`.
- Report `docs/research.md` (EN + RU): hypothesis, method, tables, charts, conclusions, limitations.

### Stage 7. Scaling (days 18–19)

- **Database:**
  - indexes for real queries;
  - `pg_cron` cleanup of `ai_logs` older than 30 days;
  - daily counter table instead of `count(*)`.
- **AI:**
  - cache identical `technique` requests;
  - a project-wide daily budget;
  - a friendly "coach is busy" message instead of an error.
- **Load test**: `load/k6-ai.js`, 50 virtual users against a mocked model.
- `docs/scaling.md`: free-tier capacity and what changes at 1k/10k/100k users.
- Split `src/lib/ai.ts` and the Edge Function into per-action modules (`plan`, `chat`, `review`, `technique`, `videos`) without changing behavior.

### Stage 8. Portfolio presentation (days 20–21)

- **README.md** (EN) + **README.ru.md**:
  - pitch;
  - live demo link and GIF;
  - screenshots;
  - features;
  - Mermaid architecture diagram (app → Supabase Auth/DB → Edge Function → Gemini/YouTube);
  - AI safety;
  - setup;
  - tests and CI badges;
  - research summary;
  - roadmap;
  - license.
- `docs/architecture.md`.
- `docs/adr/`: 5–7 decision records (Expo, Supabase, AI only proposes, RLS, offline fallback).
- `CHANGELOG.md`, GitHub release `v1.0.0`, topics and description, pinned repository.
- `docs/case-study.md`: a first-person story of the project. Problem → decisions → real bugs found and fixed → results. Bugs to cover:
  - 403 caused by missing grants;
  - the Netlify badge covering a button;
  - a blank screen on deep links.
- A 60–90 s demo video (`docs/demo-script.md`).

---

## Verification after every stage

1. Control panel "Check app" (tsc + jest + lint) and "Check AI" pass.
2. GitHub CI is green and the Netlify preview opens.
3. The Playwright new-user scenario passes in a clean browser with no 4xx/5xx errors.
4. `tools/check-secrets.mjs` finds nothing.
5. A short plain-language report to the owner.

## Prompts for future Claude Code sessions

Open Claude Code in `C:\Users\User\Projects\homefit`. The Russian prompts for each stage are in [ROADMAP.ru.md](ROADMAP.ru.md#промпты-для-будущих-сессий).
