# ADR 0004: Deterministic safety layers around the AI

[Русская версия](ru/0004-deterministic-safety-layers.md)

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

An LLM cannot be proven safe: a model update, a different prompt or a jailbreak can change its behaviour overnight. A workout app that prescribes an unsafe exercise can injure someone.

## Decision

Three layers. (1) Prevention: the rule-based coach writes a draft first, and the model only sees exercises this user may do, with a strict JSON schema. (2) The server filter drops anything outside the catalog and guards the output (leaked instructions, links, secrets). (3) The app safety layer snaps weights to the user's equipment, allows one weight step up at most, clamps sets/reps/rest, removes duplicates, fits the time limit, and falls back to the draft if fewer than two exercises remain. Red-flag symptoms skip the AI entirely.

## Alternatives considered

Trust the model with a careful prompt (not verifiable); let the model write free text and parse it (no schema, more failure modes).

## Consequences

The safety guarantee comes from code with unit tests, not from the model. The research measured it: 795 of 795 planted mistakes were stopped. The AI sometimes has less freedom than it could use (for example it cannot invent a new exercise even if it would be fine).
