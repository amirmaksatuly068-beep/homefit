# Architecture decision records

[Русская версия](ru/README.md)

Short records of the decisions that shaped HomeFit: the context, what was decided, what else was considered, and what it costs. See also [architecture.md](../architecture.md).

| #                                           | Decision                                                         | Date       |
| ------------------------------------------- | ---------------------------------------------------------------- | ---------- |
| [0001](0001-expo-one-codebase.md)           | One codebase for Android, iOS and the web (Expo)                 | 2026-12-17 |
| [0002](0002-supabase-backend.md)            | Supabase as the backend                                          | 2026-12-17 |
| [0003](0003-ai-only-proposes.md)            | The AI only proposes; the user applies                           | 2026-12-19 |
| [0004](0004-deterministic-safety-layers.md) | Deterministic safety layers around the AI                        | 2026-12-17 |
| [0005](0005-offline-first.md)               | Offline first, with a rule-based coach                           | 2026-12-17 |
| [0006](0006-row-level-security.md)          | Row Level Security on every table, proven by a test              | 2026-12-22 |
| [0007](0007-gemini-flash-lite.md)           | Gemini Flash-Lite as the production model, with a fallback chain | 2026-12-22 |
