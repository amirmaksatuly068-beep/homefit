# ADR 0005: Offline first, with a rule-based coach

[Русская версия](ru/0005-offline-first.md)

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

People train in basements and garages with bad internet; the free AI quota can run out; the AI server can be down. A workout app that stops working in those moments is useless.

## Decision

All data lives on the device first (Zustand + AsyncStorage) and syncs to the account when possible. Every AI feature has a rule-based equivalent: the planner, the adaptation to the check-in, the technique variants from the catalog, a reference answer in the chat. The app opens without an account (anonymous) and works with no backend configured at all.

## Alternatives considered

Server-first (simpler sync, but nothing works offline); AI-only features (no fallback when the AI is busy).

## Consequences

Two implementations of each feature (rules and AI), which is also what makes the AI safe (ADR 0004) and gives the research a baseline. Sync must merge guest data with account data.
