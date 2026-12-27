# ADR 0006: Row Level Security on every table, proven by a test

[Русская версия](ru/0006-row-level-security.md)

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

The website talks to the database directly with a public key. Without database-level rules, any user could read everyone's health limits and workouts. A real bug showed that this needs testing: new Supabase projects do not grant table privileges automatically, and the site got "permission denied" (HTTP 403) until a grants migration was added.

## Decision

Every table has RLS. Users read and write only their own rows; server tables (`ai_usage`, `ai_cache`, `video_cache`) have no user access at all; usage `events` are insert-only. `supabase/tests/rls.sql` creates two fake users inside a transaction, tries to read, change and forge each other's data, and always rolls back. It runs against the live database from the control panel.

## Alternatives considered

All access through a server API (more code and another place for mistakes); trusting the client (unsafe).

## Consequences

22 checks prove the rules on the real database, not on a copy. Every new table needs its policy and a check in the test.
