// Tiny static server with single-page-app fallback (like Netlify's `/* /index.html 200`).
// It also applies the Netlify `_headers` file, so e2e tests run under the real Content-Security-Policy.
// Usage: node e2e/serve.mjs <dir> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? 'dist-e2e');
const port = Number(process.argv[3] ?? 4173);
// The e2e build talks to a fake backend (see e2e/mock-backend.ts); allow it in connect-src.
const MOCK_HOST = 'https://mock-backend.homefit.test';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

/** Parses Netlify's _headers format: a path line, then indented "Name: value" lines. */
function readHeaderRules() {
  const file = path.join(root, '_headers');
  if (!fs.existsSync(file)) return [];
  const rules = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) rules.push({ pattern: line.trim(), headers: {} });
    else if (rules.length) {
      const i = line.indexOf(':');
      rules.at(-1).headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return rules;
}
const rules = readHeaderRules();
const matches = (pattern, p) => (pattern.endsWith('*') ? p.startsWith(pattern.slice(0, -1)) : p === pattern);

http
  .createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(root, urlPath);
    if (!file.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
    const headers = { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' };
    for (const r of rules) if (matches(r.pattern, urlPath)) Object.assign(headers, r.headers);
    if (headers['Content-Security-Policy']) {
      headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace('connect-src ', `connect-src ${MOCK_HOST} `);
    }
    delete headers['Strict-Transport-Security']; // plain http locally
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log(`e2e server: http://127.0.0.1:${port} → ${root} (${rules.length} header rules)`));
