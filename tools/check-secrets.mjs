#!/usr/bin/env node
// Blocks commits/pushes that contain secrets.
// Scans the files git would publish (tracked + staged + untracked-but-not-ignored).
// Usage: node tools/check-secrets.mjs   → exit code 1 and a list of findings if anything leaks.
// Output never prints the secret itself, only the file, line and kind.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');

const RULES = [
  { kind: 'Supabase personal access token', re: /\bsbp_[a-f0-9]{20,}/i },
  { kind: 'Supabase secret key', re: /\bsb_secret_[A-Za-z0-9_-]{10,}/ },
  { kind: 'Google API key (Gemini / YouTube)', re: /\bAIza[0-9A-Za-z_-]{30,}/ },
  { kind: 'JWT (possibly service_role key)', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { kind: 'service_role key assignment', re: /SERVICE_ROLE_KEY\s*[=:]\s*['"]?[A-Za-z0-9._-]{20,}/ },
  { kind: 'Netlify token', re: /\bnfp_[A-Za-z0-9]{20,}/ },
  { kind: 'GitHub token', re: /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/ },
  { kind: 'Private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

// Files that must never be published, whatever is inside.
const FORBIDDEN = [
  /^\.env($|\.(?!example$))/,
  /(^|\/)local-state\.json$/,
  /^\.netlify\//,
  /^supabase\/\.temp\//,
  /\.(jks|p8|p12|key|mobileprovision)$/,
];

const SKIP_EXT = /\.(png|jpe?g|gif|webp|ico|ttf|otf|woff2?|zip|lock)$/i;

function listFiles() {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8' });
  return out.split('\0').filter(Boolean);
}

const findings = [];
for (const rel of listFiles()) {
  const file = rel.replace(/\\/g, '/');
  if (FORBIDDEN.some((re) => re.test(file))) {
    findings.push(`${file}: this file must not be published (add it to .gitignore)`);
    continue;
  }
  if (SKIP_EXT.test(file) || file === 'package-lock.json') continue;
  const abs = path.join(ROOT, file);
  let text;
  try {
    const st = fs.statSync(abs);
    if (st.size > 2_000_000) continue;
    text = fs.readFileSync(abs, 'utf8');
  } catch {
    continue;
  }
  if (file === 'tools/check-secrets.mjs') continue; // the patterns themselves
  text.split(/\r?\n/).forEach((line, i) => {
    for (const r of RULES) if (r.re.test(line)) findings.push(`${file}:${i + 1}: ${r.kind}`);
  });
}

if (findings.length) {
  console.error(
    '❌ Secret check failed. Nothing was published. Remove these before committing:\n' + findings.map((f) => '  • ' + f).join('\n'),
  );
  process.exit(1);
}
console.log('✅ Secret check passed: no keys or tokens in the files that will be published.');
