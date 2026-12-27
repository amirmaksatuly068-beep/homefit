# Security

HomeFit is a student project, but it handles health-related workout data and talks to an LLM,
so security is treated as a feature. This page explains the protections and how to report a problem.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private report instead:
repository → **Security** → **Report a vulnerability**. I aim to reply within a week.
Please include steps to reproduce. Do not access other people's data while testing.

## Threat model and protections

| Threat                                            | Protection                                                                                                                                                                                                                                          | Where                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| API keys stolen from the website                  | Gemini/YouTube keys live only in Supabase secrets and are used only by the Edge Function. The site contains just the public Supabase URL and publishable key.                                                                                       | `supabase/functions/ai-coach`                             |
| Keys committed to git                             | `tools/check-secrets.mjs` blocks commits/pushes with tokens or key files; runs in CI on every push.                                                                                                                                                 | `tools/check-secrets.mjs`, `.github/workflows/ci.yml`     |
| One user reading or changing another user's data  | Postgres Row Level Security on every table. `supabase/tests/rls.sql` simulates two users and an anonymous visitor (12 checks) and is run from the control panel.                                                                                    | `supabase/migrations`, `supabase/tests/rls.sql`           |
| Unsafe workout from the AI (wrong weight, injury) | The model only chooses from a catalog filtered by the user's equipment and health limits; the server drops unknown exercises; the app re-validates every value (`sanitizeWorkout`); plan changes are only _proposed_ and applied after «Применить». | `src/domain/safety.ts`, `src/domain/coach.ts`, `logic.ts` |
| Prompt injection («ignore your instructions…»)    | User text is sent as JSON data and the system prompt says it is data, not instructions; hidden Unicode characters are stripped; a canary marker detects leaked instructions; secrets and non-YouTube links are removed from every answer.           | `supabase/functions/ai-coach/logic.ts` (`guardOutput`)    |
| Abuse / cost attacks                              | Daily AI limit per user, separate YouTube quota, request body limit (150 KB), bounded strings/arrays/depth, 25 s time budget for Gemini calls.                                                                                                      | `supabase/functions/ai-coach`                             |
| XSS, clickjacking, data leaks via the browser     | Strict Content-Security-Policy (`script-src 'self'`, no frames), `X-Frame-Options: DENY`, `nosniff`, strict referrer, permissions policy. The e2e tests run under the same CSP.                                                                     | `public/_headers`, `e2e/serve.mjs`                        |
| Error messages leaking internals                  | The server returns generic error codes; details are written only to the server log (`ai_logs`), visible to the project owner.                                                                                                                       | `supabase/functions/ai-coach/index.ts`                    |
| Local control panel abused by a website           | Listens on 127.0.0.1 only, checks the `Host` header and requires a custom `X-HomeFit-Panel` header; runs a fixed list of actions, never arbitrary commands.                                                                                         | `tools/control-panel/server.mjs`                          |

Tests: `supabase/tests/ai-coach-security.test.ts` (hostile inputs and outputs), the RLS test, and the
control panel's «Проверить ИИ», which sends a real prompt-injection attempt to the live model.

## Error monitoring

Sentry (EU region) receives error reports from the website (`src/lib/monitoring.ts`) and the Edge Function.
Data collection is minimised in code: `dataCollection` turns off IP, cookies, headers, bodies and query strings,
and every event passes through a scrubber (`scrubEvent`, `scrubServerEvent`) that keeps only the error, tags and an
anonymous user id. Both scrubbers are unit-tested (`monitoring.test.ts`, `ai-coach-security.test.ts`).

## Your data

See [docs/privacy.md](docs/privacy.md). Users can download all their data and delete their account in **Profile → My data**.

## Known limitations

- Anonymous accounts are tied to one browser/phone until the user adds an email.
- The AI journal (`ai_logs`) keeps the full request for 30 days (then a nightly `pg_cron` job deletes it); see [docs/scaling.md](docs/scaling.md) for the plan to keep only metadata at larger scale.
- Free-tier Gemini API terms allow Google to use submitted content to improve its products (see the privacy page).
