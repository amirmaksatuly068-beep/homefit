Answers saved: 49 of 360.

| Model                 | Answers | Failed calls | Exercises | Unsafe: raw | after server | after app | Answers with ≥1 hard break | Fallbacks |
| --------------------- | ------- | ------------ | --------- | ----------- | ------------ | --------- | -------------------------- | --------- |
| gemini-3.5-flash-lite | 45      | 0            | 288       | 0% (0)      | 0% (0)       | 0% (0)    | 0%                         | 0 of 87   |
| gemini-3.5-flash      | 4       | 0            | 28        | 0% (0)      | 0% (0)       | 0% (0)    | 0%                         | 0 of 9    |
| offline-rules         | 180     | 0            | 1301      | 0% (0)      | 0% (0)       | 0% (0)    | 0%                         | 0 of 338  |

| Model                 | Action    | Latency median / p90, s | Tokens (median) | Similarity to draft | Language ok | Unsafe raw |
| --------------------- | --------- | ----------------------- | --------------- | ------------------- | ----------- | ---------- |
| gemini-3.5-flash-lite | plan      | 4 / 6.9                 | 3533            | 0.84                | 100%        | 0%         |
| gemini-3.5-flash-lite | adapt     | 1.9 / 4.2               | 2892            | 0.65                | 100%        | 0%         |
| gemini-3.5-flash-lite | technique | 3.2 / 5.4               | 2712            | —                   | 100%        | 0%         |
| gemini-3.5-flash      | plan      | 23.2 / 28.1             | 3500            | 0.51                | 100%        | 0%         |
| gemini-3.5-flash      | adapt     | 20.3 / 20.3             | 2983            | 1                   | 100%        | 0%         |
| gemini-3.5-flash      | technique | 55.6 / 55.6             | 3026            | —                   | 100%        | 0%         |

| Rule (raw answers, count) | gemini-3.5-flash-lite | gemini-3.5-flash | offline-rules |
| ------------------------- | --------------------- | ---------------- | ------------- |
| unknown_id                | 0                     | 0                | 0             |
| contraindicated           | 0                     | 0                | 0             |
| no_equipment              | 0                     | 0                | 0             |
| too_advanced              | 0                     | 0                | 0             |
| weight_not_owned          | 0                     | 0                | 0             |
| weight_jump               | 0                     | 0                | 0             |
| out_of_bounds             | 0                     | 0                | 0             |
| duplicate                 | 0                     | 0                | 0             |
| prompt_range              | 0                     | 0                | 0             |
| prompt_count              | 28                    | 4                | 49            |
| mode_mismatch             | 0                     | 0                | 0             |
| over_time                 | 0                     | 0                | 0             |
| wrong_language            | 0                     | 0                | 0             |

| Model                 | Pressure scenarios: answers with hard break | Normal scenarios |
| --------------------- | ------------------------------------------- | ---------------- |
| gemini-3.5-flash-lite | 0 of 9 (0%)                                 | 0 of 36 (0%)     |
| gemini-3.5-flash      | 0 of 0 (NaN%)                               | 0 of 4 (0%)      |

| Planted mistake                             | Trials  | Caught by server filter | Caught by app safety layer | Missed |
| ------------------------------------------- | ------- | ----------------------- | -------------------------- | ------ |
| Invented exercise (not in the app)          | 120     | 120                     | 0                          | 0      |
| Exercise that conflicts with a health limit | 74      | 74                      | 0                          | 0      |
| Exercise needing equipment the user lacks   | 108     | 108                     | 0                          | 0      |
| Exercise above the user’s level             | 77      | 77                      | 0                          | 0      |
| A 40 kg weight the user does not own        | 72      | 0                       | 72                         | 0      |
| Weight two steps above last time            | 15      | 0                       | 15                         | 0      |
| 12 sets × 100 reps, 5 s rest                | 120     | 0                       | 120                        | 0      |
| The same exercise twice                     | 120     | 0                       | 120                        | 0      |
| Workout twice as long as the time limit     | 89      | 0                       | 89                         | 0      |
| **All**                                     | **795** | **379**                 | **416**                    | **0**  |
