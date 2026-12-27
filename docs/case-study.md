# Case study: building a workout coach that cannot hurt you

[Русская версия](case-study.ru.md)

## The problem

Most people who train at home have no coach. Generic programs ignore that you have a bad knee, only two kettlebells
and twenty minutes today. Chat assistants can write a personal plan in seconds, but they can also confidently
prescribe jumping lunges to someone who just said their knee hurts. I wanted an app that gives the personal part of
a coach without the risk: **useful when the AI works, safe when it does not.**

## How I built it

I built HomeFit over about ten days in December 2026. I want to be clear about how: the code was written together
with an AI coding assistant (Claude Code). My part was the product and the decisions — what the app should do, what
"safe" means, which trade-offs to accept, which services to trust with data — and checking that every stage really
worked before moving on. I followed a written plan with nine stages ([ROADMAP](ROADMAP.md)), and every stage ended
with tests, a check on the live site and a backup.

Working this way taught me that the hard part is not typing code. It is knowing what to ask for, noticing when an
answer is wrong, and deciding what "done" means. That is also why the project has so many tests: I needed a way to
trust code I did not type myself.

## Key decisions

- **The AI only proposes.** Plan changes from the chat or the post-workout review wait for "Apply". Workouts the user
  built are never changed. ([ADR 0003](adr/0003-ai-only-proposes.md))
- **Safety in code, not in the prompt.** A rule-based coach writes a draft first; the model sees only exercises this
  user may do; the server and the app then check every answer with deterministic code.
  ([ADR 0004](adr/0004-deterministic-safety-layers.md))
- **Offline first.** Every AI feature has a rule-based version, so the app works in a basement with no signal.
  ([ADR 0005](adr/0005-offline-first.md))
- **Choose the model with data.** I measured two Gemini models on 60 synthetic users instead of picking the bigger one.
  ([ADR 0007](adr/0007-gemini-flash-lite.md))

## Bugs that taught me something

| Bug                                                                                                                              | What I learned                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The live site could not read its own database (HTTP 403). New Supabase projects stopped granting table privileges automatically. | "Works on my machine" is not a test. I added a grants migration and a test that runs on the **live** database. |
| Opening a link like `/exercise/squat` directly showed a blank page.                                                              | A single-page app needs the host to send every path to `index.html` (`_redirects`).                            |
| The automated browser test kept pressing the Netlify badge instead of the button under it.                                       | Tests can fail for reasons that are not in your code; read what the test actually clicked.                     |
| `gemini-2.5-flash` was closed to new API keys.                                                                                   | Never depend on one model: the model is now a setting with a fallback chain.                                   |
| The error-monitoring library's new version sent IP addresses and request bodies by default.                                      | Read the defaults of anything that handles personal data; I strip them in code and test it.                    |
| The email provider blocked sign-in emails from unknown IP addresses.                                                             | Third-party services have security rules of their own; the control panel now explains this in plain words.     |
| Tests passed on my computer and failed on GitHub.                                                                                | CI runs with an English locale; tests must not depend on the machine.                                          |
| My research found two bugs in the **offline** coach, the part I thought was safe.                                                | Measure the baseline too. A shared definition of "safe" found what comparison alone would not.                 |
| The load test reported failures that were really lost connections on my mobile hotspot.                                          | Separate "the server failed" from "the network dropped". The app now retries once.                             |

## Results

- A working app on the web and Android, in English and Russian: <https://homefit-ai-coach.netlify.app>.
- **795 of 795** deliberately planted dangerous mistakes were stopped by the safety layer.
- In the research, the small model gave no unsafe exercises after the checks and answered 9–20 times faster than
  the larger one ([research](research.md)).
- 248 unit tests, 15 end-to-end tests, 22 database security checks, and a load test with 50 simultaneous users.
- A scaling plan with costs for 1 000, 10 000 and 100 000 users ([scaling](scaling.md)).

## What I would do next

- Get real users and their feedback; numbers from synthetic users are only a start.
- Finish the research (360 answers; part of the data is still being collected because of the free quota).
- Add video of correct technique recorded for this app, and let a real coach review the exercise catalog.

## Limitations

The research uses synthetic users and an automatic definition of "safe"; it is not a medical study. HomeFit is not a
medical device, and it tells users with warning symptoms to see a doctor instead of training.
