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
  },
});
process.exit(r.status ?? 1);
