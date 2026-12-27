# ADR 0003: The AI only proposes; the user applies

[Русская версия](ru/0003-ai-only-proposes.md)

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

After a workout the AI reviews the feedback and may want to change the next workouts; in the chat it may suggest a lighter week. Silent changes to a training plan are confusing and can be unsafe.

## Decision

Plan changes from the AI are returned as a proposal with a reason for each changed workout. Nothing changes until the user presses "Apply". A proposal goes stale if the plan changed in between. Workouts the user built themselves are never changed by the coach or by auto-progression.

## Alternatives considered

Apply AI changes automatically (simpler, but the user loses control and trust); no AI changes at all (loses the main value of a coach).

## Consequences

One more tap for the user, and the app must handle stale proposals. In exchange the user always knows why the plan changed, and an AI mistake cannot quietly enter the plan.
