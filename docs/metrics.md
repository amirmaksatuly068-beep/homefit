# Metrics: the product funnel

_How HomeFit measures whether the app is useful, without collecting personal data._

## Events

The app records six steps in the `public.events` table (migration `20261226000000_feedback_events.sql`):

| Event              | When                                                     | Code                                     |
| ------------------ | -------------------------------------------------------- | ---------------------------------------- |
| `app_open`         | the app is opened (at most once a day per device)        | `app/_layout.tsx` → `trackDailyOpen`     |
| `onboarding_done`  | the questionnaire is finished for the first time         | `useAppStore.setProfile`                 |
| `workout_started`  | a workout is started                                     | `useAppStore.startSession`               |
| `workout_finished` | a workout is finished and saved                          | `useAppStore.finishWorkout`              |
| `ai_applied`       | an AI plan change or easier technique variant is applied | `applyProposal`, `applyVariantToWorkout` |
| `feedback_sent`    | feedback is sent                                         | `src/lib/feedback.ts`                    |

Each record has only `anon_id` (a random UUID made on the device, not linked to the account), `name`, `platform`
and the server time. Events are batched every 2 seconds; a failed send is simply dropped.

## Privacy by design

- No name, email, questionnaire, health data, chat or workout contents; the table has no IP column.
- The site can only **insert** (`grant insert` to `anon`/`authenticated`); nobody can read events through the API.
  Only the project owner reads aggregates, through the Supabase Management API (control panel → «Отзывы и статистика»).
- Off when the user switches it off (Profile → «Анонимная статистика») or the browser sends Do Not Track / Global Privacy Control.
- "Delete all my data" resets the device number, so old and new events cannot be joined.
- Checked by `supabase/tests/rls.sql` (users and visitors can add events but cannot read them) and
  `e2e/stage5.spec.ts` (only `anon_id`, `name`, `platform` leave the device; nothing is sent when switched off).

## The funnel

Distinct devices per step over the last 30 days:

```
app_open → onboarding_done → workout_started → workout_finished
                                   └── ai_applied, feedback_sent
```

Questions it answers:

1. **Activation** — what share of visitors finish the questionnaire? (`onboarding_done / app_open`)
2. **First value** — what share of them start a workout? (`workout_started / onboarding_done`)
3. **Completion** — do started workouts get finished? (`workout_finished / workout_started`; a low value means workouts are too long or too hard)
4. **Trust in the AI** — how many people apply AI suggestions? (`ai_applied / workout_finished`)

## Results

_To be filled in after the first users (target before applying: 20–50 users, 3–5 testimonials)._

| Period | Opened | Questionnaire | Started | Finished | AI applied | Feedback | Avg. rating |
| ------ | ------ | ------------- | ------- | -------- | ---------- | -------- | ----------- |
|        |        |               |         |          |            |          |             |

## Limits

- One person on two devices counts twice; two people on one browser count once.
- Ad blockers or Do Not Track lower the numbers: they are a lower bound.
- The anonymous key can insert events, so numbers could be inflated on purpose; the database limits event names and
  timestamps. Good enough for a portfolio project; a production app would add rate limiting at the edge.
