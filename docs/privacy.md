# Privacy: what HomeFit stores and where

_Русская версия: [privacy.ru.md](privacy.ru.md)_

HomeFit has **no ads, no third-party analytics, no trackers and no cookies**. Anonymous usage statistics are counted in our own database (section 2, `events`) and can be switched off. Error monitoring (Sentry) receives only technical error reports, see section 3. Data is used only to build and adapt your workouts.

## 1. On your device

Stored in the browser's local storage (web) or the app storage (phone):

- questionnaire: name, level, goals, age, weight, height, equipment, health limits and notes, mini-test results;
- workout plan, finished workouts (sets, reps, weights, RPE, comments), daily check-ins (sleep, energy, stress, soreness, pain);
- chat with the coach, plan proposals, your own workout templates, technique variants;
- settings: language, theme, reminder time.

The installable web app (PWA) keeps an offline copy of the **app files only** (scripts, icons, fonts) in the browser cache.
Server answers with personal data (Supabase, AI, Sentry) are never put in that cache.

Reminders are shown by your browser or phone itself: in the browser while the site is open, in the phone app as local
notifications scheduled on the device. No push server is involved and nothing about reminders is sent anywhere.

A shared workout link (`/import?w=…`) contains only the workout title and exercises (ids, sets, reps, weight, rest):
no name, no health data. It is decoded on the device; nothing is uploaded to share it.

Without a cloud connection, nothing leaves the device.

## 2. On the HomeFit server (Supabase)

When the AI coach is enabled, you get an **anonymous account** automatically (no email needed).

| Table          | What                                                                                           | Who can see it                        |
| -------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------- |
| `profiles`     | your questionnaire and your own workout templates (to sync them between your devices)          | only you (Row Level Security)         |
| `workout_logs` | finished workouts                                                                              | only you                              |
| `ai_logs`      | requests to the AI coach and its answers (used for daily limits and to debug problems)         | you (read only) and the project owner |
| `video_cache`  | YouTube search results per exercise, no personal data                                          | server only                           |
| `ai_usage`     | how many AI requests your anonymous id made today (for the daily limit), deleted after 2 days  | server only                           |
| `ai_cache`     | answers of «Подстроить под меня» to identical, impersonal questions (never with your own text) | server only                           |
| `app_feedback` | feedback you send about the app: stars, text, «may be quoted», language, platform, app version | you and the project owner             |
| `events`       | anonymous statistics: a random device number, the step name, the platform (see below)          | project owner only (site: write-only) |
| auth           | anonymous user id; your email only if you choose «save progress to email» or sign in by email  | Supabase Auth                         |

**Anonymous statistics (`events`).** Only these steps are counted: app opened (once a day), questionnaire finished,
workout started, workout finished, AI suggestion applied, feedback sent. Each record has a random device number
(created on the device, not linked to your account), the step name and the platform (web/android/ios). No name, email,
questionnaire, health data, chat or workout contents, no IP address in the table. The site can only add records, nobody can read
them back through the app. Switch it off in Profile → «Анонимная статистика»; it is also off when the browser sends
Do Not Track or Global Privacy Control. "Delete all my data" gives the device a new random number. See [metrics.md](metrics.md).

## 3. Sent to third parties

| Service                                   | What is sent                                                                                                                                                                                                                                                                                       | Why                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| **Google Gemini API**                     | level, goals, age, weight, height, equipment, health limits/notes, recent workout summaries, today's check-in, chat messages. **Not** your name or email.                                                                                                                                          | to generate the plan and answers |
| **YouTube Data API**                      | only the exercise name (e.g. "kettlebell swing technique"), from the server                                                                                                                                                                                                                        | technique videos                 |
| **Brevo** (email sending, EU)             | only if you sign in by email: your email address and the email with the sign-in code                                                                                                                                                                                                               | to deliver the sign-in email     |
| **Netlify** (hosting)                     | standard web request data (IP address, browser) in server logs                                                                                                                                                                                                                                     | to serve the website             |
| **Sentry** (error monitoring, EU storage) | only when something breaks: error text and code location, page path (without query), browser and OS, anonymous user id. **Not** sent: name, questionnaire, chat, health data, IP address (IP collection is off in the app and IP storage is off in the Sentry project), cookies, request contents. | to find and fix bugs             |

The project uses the free Gemini API tier. Under Google's terms for unpaid services, Google may use submitted content
to improve its products and human reviewers may read it. **Do not write anything in the chat that you would not want others to read**
(full name, address, medical documents).

## 4. Your rights and controls

- **Download my data** — Profile → My data → «Скачать мои данные (JSON)»: everything from the device and the server, including your feedback. Anonymous statistics cannot be exported: they are not linked to you.
- **Delete account and all data** — Profile → My data: removes the server account; profile, workouts and the AI journal
  and feedback are deleted with it (database `on delete cascade`), then local data is cleared. This cannot be undone.
- Without internet, deletion is refused (so that nothing stays on the server by mistake); try again online.

## 5. Retention

Data is kept until you delete it, except the AI journal: entries older than 30 days are deleted automatically every night.

## 6. Health disclaimer

HomeFit is not a medical service. Health information is used only to choose safer exercises.
