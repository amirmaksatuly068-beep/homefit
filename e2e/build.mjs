// Builds the web app for end-to-end tests into dist-e2e/.
// The Supabase URL points to a fake host that the tests intercept (e2e/mock-backend.ts),
// so e2e runs never touch the real database and never spend AI quota.
import { spawnSync } from 'node:child_process';

const r = spawnSync('npx expo export -p web --output-dir dist-e2e', {
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    CI: '1',
    EXPO_NO_TELEMETRY: '1',
    EXPO_PUBLIC_SUPABASE_URL: 'https://mock-backend.homefit.test',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'e2e-public-anon-key',
    // fake Sentry project: reports are intercepted by the test (e2e/mock-backend.ts) and checked for personal data
    EXPO_PUBLIC_SENTRY_DSN: 'https://0123456789abcdef0123456789abcdef@o1.ingest.de.sentry.io/1',
  },
});
process.exit(r.status ?? 1);
