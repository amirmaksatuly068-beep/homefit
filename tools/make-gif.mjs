// README demo GIF from the frames e2e/portfolio.spec.ts saves (test-results/portfolio-frames/<lang>/NN.png).
// Run: node tools/make-gif.mjs   →   docs/screens/<lang>/demo.gif
import fs from 'node:fs';
import path from 'node:path';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';

const { GIFEncoder, applyPalette, quantize } = gifenc;

const WIDTH = 300; // px: small enough for a README, big enough to read
const FRAME_MS = 1700;
const LAST_MS = 3000;

/** Box-filter downscale of RGBA pixels (good enough for UI screenshots, no dependencies). */
function downscale(src, w, h, newW) {
  const scale = w / newW;
  const newH = Math.round(h / scale);
  const out = new Uint8ClampedArray(newW * newH * 4);
  for (let y = 0; y < newH; y++) {
    for (let x = 0; x < newW; x++) {
      const x0 = Math.floor(x * scale);
      const y0 = Math.floor(y * scale);
      const x1 = Math.min(w, Math.floor((x + 1) * scale));
      const y1 = Math.min(h, Math.floor((y + 1) * scale));
      const acc = [0, 0, 0, 0];
      let n = 0;
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * w + xx) * 4;
          for (let c = 0; c < 4; c++) acc[c] += src[i + c];
          n++;
        }
      const o = (y * newW + x) * 4;
      for (let c = 0; c < 4; c++) out[o + c] = Math.round(acc[c] / n);
    }
  }
  return { data: out, width: newW, height: newH };
}

for (const lang of ['en', 'ru']) {
  const dir = path.join('test-results', 'portfolio-frames', lang);
  if (!fs.existsSync(dir)) {
    console.warn(`no frames for ${lang}: run e2e/portfolio.spec.ts first`);
    continue;
  }
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.png'))
    .sort();
  const gif = GIFEncoder();
  files.forEach((f, i) => {
    const png = PNG.sync.read(fs.readFileSync(path.join(dir, f)));
    const { data, width, height } = downscale(png.data, png.width, png.height, WIDTH);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: i === files.length - 1 ? LAST_MS : FRAME_MS });
  });
  gif.finish();
  const out = path.join('docs', 'screens', lang, 'demo.gif');
  fs.writeFileSync(out, gif.bytes());
  console.log(`${out}: ${files.length} frames, ${Math.round(fs.statSync(out).size / 1024)} KB`);
}
