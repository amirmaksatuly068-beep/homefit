# Changelog

[Русская версия](CHANGELOG.ru.md)

All notable changes to HomeFit. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2026-12-27

The first public release: the app, its tests, the AI research and the documentation.

### Added

- **Scaling** (2026-12-27): per-user and project-wide daily AI limits counted atomically in Postgres
  (`ai_usage`, `ai_take`); a 30-day cache for impersonal "Adapt to me" answers; a clear "the coach is busy" message
  instead of an error; nightly cleanup with `pg_cron`; indexes for the real queries; a k6 load test (50 users, mock
  model) with a button in the control panel; [docs/scaling.md](docs/scaling.md) with estimates for 1k / 10k / 100k
  users. The AI client and server were split into one module per action.
- **AI quality research** (2026-12-26): 60 synthetic users × 3 tasks × 2 Gemini models compared with the rule-based
  coach, plus fault injection into the safety layer — [docs/research.md](docs/research.md).
- **Real users** (2026-12-26): landing page `/about`, in-app feedback form, anonymous usage statistics without
  personal data ([docs/metrics.md](docs/metrics.md)), Android APK built from the control panel.
- **Product** (2026-12-25): installable web app (PWA) with an offline shell, workout reminders, sharing a custom
  workout by link, achievements and charts, sign-in with an email code and sync between devices, light theme.
- **English and Russian** (2026-12-25): the whole interface, the exercise catalog and the AI answers follow the
  chosen language; accessibility labels and automated axe checks.
- **Reliability and security** (2026-12-25): prompt-injection defence with a canary and adversarial tests, 25-second
  model budget, strict Content-Security-Policy, account deletion and data export, [SECURITY.md](SECURITY.md) and
  [docs/privacy.md](docs/privacy.md), optional privacy-first error monitoring (off until configured).
- **Engineering** (2026-12-25): GitHub Actions CI (secret scan, ESLint, TypeScript, Prettier, Jest, web build,
  Playwright with a mocked backend), Netlify deploys with PR previews, automatic AI function deploys, a nightly
  production test with the real AI, a Row Level Security test on the live database.
- **Custom workouts and "Adapt to me"** (2026-12-22): a workout builder with warnings for exercises that do not fit
  the user, an AI technique coach that suggests easier or harder variants, and the website on Netlify.
- **AI chat, exercise videos and post-workout review** (2026-12-19): the coach can answer questions and propose plan
  changes, which apply only after "Apply".
- **First version** (2026-12-17): questionnaire with health limits, a weekly plan from rules and AI, daily check-in,
  workout screen with timer, progression, 57 exercises with technique.

### Fixed

- The website got "permission denied" (HTTP 403) from the database: new Supabase projects do not grant table
  privileges automatically. Added a grants migration and an RLS test so it cannot come back.
- The automated browser check pressed the Netlify badge that covered a button on draft deploys instead of the button itself; the check now aims away from it.
- Opening a deep link directly (for example `/exercise/squat`) showed a blank page; added SPA redirects.
- `gemini-2.5-flash` was closed to new API keys; moved to `gemini-3.5-flash-lite` with a fallback chain.
- Error monitoring could send personal data by default; it now strips users, IPs, request bodies and breadcrumbs.
- Tests failed in CI because GitHub runners use an English locale; tests pin their language.
- The research found two bugs in the offline coach: "Adapt to me" could suggest a swap that ignored health limits or equipment, and adapting for pain could repeat an exercise; both fixed.
- Lost connections on mobile networks surfaced as errors; the app now retries once.
