// ESLint flat config: Expo's recommended rules + Prettier handles formatting.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-config-prettier');

module.exports = defineConfig([
  expoConfig,
  prettier,
  {
    ignores: [
      'dist/*',
      'dist-e2e/*',
      'playwright-report/*',
      'test-results/*',
      'node_modules/*',
      '.expo/*',
      'coverage/*',
      'supabase/functions/**',
      'tools/control-panel/index.html',
      // k6 script: runs in k6, not Node (k6/* modules, __ENV, open)
      'load/k6-*.js',
    ],
  },
  {
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['tools/**/*.mjs', 'e2e/**/*.mjs', 'research/*.ts', 'load/*.ts', 'load/*.js', 'eslint.config.js'],
    rules: { 'no-console': 'off' },
  },
  {
    // jest.mock factories must use require()
    files: ['**/__tests__/**/*.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);
