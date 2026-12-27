/**
 * Request bodies for the load test (load/k6-ai.js), built exactly as the app builds them, from the research's
 * synthetic users (research/scenarios.ts, fixed seed). Writes load/payloads.json (not committed: rebuilt each run).
 * Run: npx tsx load/make-payloads.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { draftsFor, makeScenarios } from '../research/scenarios';
import { requestFor } from '../research/run-eval';
import { catalogFor, historySummary, profileSummary } from '../src/domain/aiPayload';

export const LOAD_USERS = 20;

export function makePayloads() {
  const out: { action: string; body: Record<string, unknown> }[] = [];
  for (const s of makeScenarios().slice(0, LOAD_USERS)) {
    for (const action of ['plan', 'adapt', 'technique'] as const) out.push({ action, body: { ...requestFor(s, action), lang: s.lang } });
    const { week } = draftsFor(s);
    out.push({
      action: 'chat',
      body: {
        action: 'chat',
        lang: s.lang,
        today: week[0]?.date,
        messages: [
          { role: 'user', text: s.lang === 'en' ? 'How do I warm up before kettlebell swings?' : 'Как размяться перед махами гирей?' },
        ],
        focusExerciseId: null,
        profile: profileSummary(s.profile),
        catalog: catalogFor(s.profile),
        history: historySummary(s.logs),
        upcoming: week.map((w) => ({ date: w.date, title: w.title, exercises: w.exercises })),
      },
    });
  }
  return out;
}

if (require.main === module) {
  const file = path.join(__dirname, 'payloads.json');
  const payloads = makePayloads();
  fs.writeFileSync(file, JSON.stringify(payloads));
  console.log(`${payloads.length} requests → ${path.relative(process.cwd(), file)} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
}
