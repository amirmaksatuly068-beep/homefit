/** Writes research/scenarios.json. Run: npx tsx research/make-scenarios.ts (add --check to only compare). */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeScenarios } from './scenarios';

const file = join(__dirname, 'scenarios.json');
const text = JSON.stringify(makeScenarios(), null, 1) + '\n';
if (process.argv.includes('--check')) {
  let old = '';
  try {
    old = readFileSync(file, 'utf8');
  } catch {
    /* missing */
  }
  if (old !== text) {
    console.error('research/scenarios.json is out of date: run npx tsx research/make-scenarios.ts');
    process.exit(1);
  }
  console.log('scenarios.json up to date');
} else {
  writeFileSync(file, text);
  console.log(`wrote ${file}`);
}
