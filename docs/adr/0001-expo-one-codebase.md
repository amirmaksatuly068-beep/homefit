# ADR 0001: One codebase for Android, iOS and the web (Expo)

[Русская версия](ru/0001-expo-one-codebase.md)

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The app has to be on phones, but a portfolio reviewer or a friend should be able to try it in one click, without installing anything. There is one developer and a few weeks.

## Decision

React Native with Expo (SDK 58) and expo-router. The same TypeScript screens build an Android APK (EAS), an iOS build, and a static website hosted on Netlify that also installs as a PWA.

## Alternatives considered

Native Kotlin/Swift (two codebases, no web demo); Flutter (web output is weaker and the domain logic could not be shared with the Deno server); a website only (no phone features such as notifications and keeping the screen on).

## Consequences

One code path for all platforms and a public demo link. Platform differences are isolated in small files (`reminders.ts` / `reminders.native.ts`). Some React Native props are ignored on the web (for example accessibility state), which needed web-specific aria props.
