// Builds the web app icons in public/icons/ from assets/icon.png (run: node tools/gen-icons.mjs).
// "maskable" icons get a safe margin, because phones crop them into circles or rounded squares.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const Jimp = require('jimp-compact');

const out = path.join(root, 'public', 'icons');
fs.mkdirSync(out, { recursive: true });
const src = await Jimp.read(path.join(root, 'assets', 'icon.png'));
const BG = 0x0b0d12ff;

for (const size of [192, 512]) {
  await src
    .clone()
    .resize(size, size)
    .writeAsync(path.join(out, `icon-${size}.png`));
  // maskable: the logo takes the middle 80%, the rest is the app background
  const inner = Math.round(size * 0.8);
  const canvas = new Jimp(size, size, BG);
  canvas.composite(src.clone().resize(inner, inner), Math.round((size - inner) / 2), Math.round((size - inner) / 2));
  await canvas.writeAsync(path.join(out, `maskable-${size}.png`));
}
await src.clone().resize(180, 180).writeAsync(path.join(out, 'apple-touch-icon.png'));
console.log('icons written to public/icons');
