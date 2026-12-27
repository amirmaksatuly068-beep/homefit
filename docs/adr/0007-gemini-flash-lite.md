# ADR 0007: Gemini Flash-Lite as the production model, with a fallback chain

[Русская версия](ru/0007-gemini-flash-lite.md)

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

The project owner chose Google Gemini. gemini-2.5-flash was closed to new API keys in December 2026. A coach that answers in a minute is not usable during a workout, and the free quota is small.

## Decision

`gemini-3.5-flash-lite` is the primary model, with `gemini-3.5-flash`, `gemini-flash-lite-latest` and `gemini-flash-latest` as fallbacks when a model is disabled, overloaded or out of quota, within a 25-second budget. The model is a secret (`GEMINI_MODEL`), so it can change without a release.

## Alternatives considered

The larger `gemini-3.5-flash` as primary; a model from another provider.

## Consequences

The research confirmed the choice: the small model was as safe so far (0 unsafe exercises) and 9–20 times faster (median 1.9–3.9 s against 27–52 s), and the larger model's free quota ran out after about ten answers a day. The model may be less creative; the safety layers do not depend on it.
