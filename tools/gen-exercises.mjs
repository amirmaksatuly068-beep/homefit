#!/usr/bin/env node
/**
 * Regenerates supabase/functions/ai-coach/exercises.json from the app catalog
 * (src/domain/exercises.ts + exercises.en.ts).
 *
 * The AI server only trusts exercise ids from this file, and takes names from it
 * (Russian `name`, English `nameEn`) for YouTube searches and prompts.
 *
 *   node tools/gen-exercises.mjs          write the file
 *   node tools/gen-exercises.mjs --check  exit 1 if the file is out of date (used in CI)
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'supabase/functions/ai-coach/exercises.json');
const sources = ['src/domain/exercises.ts', 'src/domain/exercises.en.ts', 'src/domain/types.ts', 'src/i18n/lang.ts'];

// Transpile the catalog to CommonJS in a temp folder and load it (no build step needed).
const tmp = mkdtempSync(join(tmpdir(), 'homefit-gen-'));
try {
  writeFileSync(join(tmp, 'package.json'), '{"type":"commonjs"}');
  for (const src of sources) {
    const code = ts.transpileModule(readFileSync(join(root, src), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const dest = join(tmp, src.replace(/\.ts$/, '.js'));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, code);
  }
  const require = createRequire(join(tmp, 'index.js'));
  const { EXERCISES } = require('./src/domain/exercises.js');
  const { EXERCISES_EN } = require('./src/domain/exercises.en.js');

  const catalog = {};
  for (const e of EXERCISES) {
    const en = EXERCISES_EN[e.id];
    if (!en) throw new Error(`No English text for exercise "${e.id}" in exercises.en.ts`);
    catalog[e.id] = {
      name: e.name,
      nameEn: en.name,
      equipment: e.equipment,
      ...(e.easier ? { easier: e.easier } : {}),
      ...(e.harder ? { harder: e.harder } : {}),
    };
  }
  const json = JSON.stringify(catalog, null, 2) + '\n';

  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
    } catch {
      /* missing file = out of date */
    }
    if (current !== json) {
      console.error('exercises.json is out of date: run `node tools/gen-exercises.mjs`');
      process.exit(1);
    }
    console.log(`exercises.json is up to date (${EXERCISES.length} exercises)`);
  } else {
    writeFileSync(out, json);
    console.log(`Wrote ${EXERCISES.length} exercises to ${out}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
