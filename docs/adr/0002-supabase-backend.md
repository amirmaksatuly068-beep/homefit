# ADR 0002: Supabase as the backend

[Русская версия](ru/0002-supabase-backend.md)

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The app needs accounts, a database that syncs between devices, and a place to keep the Gemini key away from the client. It must be free at the start and understandable to one developer.

## Decision

Supabase: Postgres with Row Level Security for data, Supabase Auth (anonymous sign-in by default, email code later), and one Edge Function (`ai-coach`, Deno) that holds the AI keys and calls Gemini.

## Alternatives considered

Firebase (NoSQL; security rules are harder to test as SQL; vendor-specific queries); an own Node server (hosting, updates and security become my job).

## Consequences

Plain SQL migrations and a real relational database; security is enforced by the database itself (ADR 0006). The free tier pauses an idle project and has limits that are reached around 10 000 users (docs/scaling.md). Edge Functions run Deno, so server code is type-checked separately (`deno check` in CI) and the pure logic lives in a file Jest can test.
