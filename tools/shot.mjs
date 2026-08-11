/**
 * Screenshot + perf harness. This is how the visual-critic pass and every
 * milestone gate get their evidence — nothing here is part of the game bundle.
 *
 *   node tools/shot.mjs --out shots/m1.png --url "http://localhost:5173/?bench=m1"
 *   node tools/shot.mjs --walk 6 --frames 3   # three shots along a walk
 *
 * Headless Chromium runs WebGL2 on SwiftShader (CPU). Frame times from here are
 * therefore a LOWER BOUND on quality, not a valid FPS measurement — the §2
 * budget numbers it prints are draw calls / triangles / texture bytes, which
 * are exact, plus a software-rasterised frame time that is only useful as a
 * relative signal between runs.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const flag = (name) => argv.includes(`--${name}`);

const url = arg('url', 'http://localhost:5173/?bench=m1');
const out = resolve(arg('out', 'shots/shot.png'));
const settleMs = Number(arg('settle', 2500));
const frames = Number(arg('frames', 1));
const walkSeconds = Number(arg('walk', 0));
const width = Number(arg('width', 1920));
const height = Number(arg('height', 1080));

// This box has no libasound2 and no sudo, so a copy lives in ~/.local/lib.
// Both Chromium builds hard-link against it and refuse to start without it.
const extraLibs = `${process.env.HOME}/.local/lib/nightshift`;
process.env.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH
  ? `${extraLibs}:${process.env.LD_LIBRARY_PATH}`
  : extraLibs;

const browser = await chromium.launch({
  // Full Chromium, not chrome-headless-shell — the shell build renders WebGL
  // identically but we already have the full binary resolved.
  channel: 'chromium',
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--disable-lcd-text',
  ],
});
const page = await browser.newPage({ viewport: { width, height } });

const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(settleMs);

await mkdir(dirname(out), { recursive: true });

const shots = [];
for (let i = 0; i < frames; i++) {
  if (i > 0 && walkSeconds > 0) {
    await page.keyboard.down('KeyW');
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(walkSeconds * 1000);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyD');
    await page.waitForTimeout(400);
  }
  const file = frames === 1 ? out : out.replace(/\.png$/, `-${i}.png`);
  await page.screenshot({ path: file });
  shots.push(file);
}

const stats = await page.evaluate(async () => {
  const ns = window.__nightshift;
  if (!ns) return { error: 'window.__nightshift missing — did the page throw?' };
  // Average a second of real frames rather than trusting a single sample.
  const samples = [];
  let last = performance.now();
  await new Promise((done) => {
    const tick = () => {
      const now = performance.now();
      samples.push(now - last);
      last = now;
      if (samples.length >= 60) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  samples.sort((a, b) => a - b);
  return {
    drawCalls: ns.drawCalls(),
    triangles: ns.triangles(),
    sprites: ns.spriteCount(),
    buildings: ns.buildingCount,
    medianFrameMs: Number(samples[samples.length >> 1].toFixed(2)),
    p95FrameMs: Number(samples[Math.floor(samples.length * 0.95)].toFixed(2)),
  };
});

if (flag('atlas')) {
  const dataUrl = await page.evaluate(() => window.__nightshift.atlasPNG());
  const b64 = dataUrl.split(',')[1];
  const atlasPath = out.replace(/\.png$/, '-atlas.png');
  await writeFile(atlasPath, Buffer.from(b64, 'base64'));
  shots.push(atlasPath);
}

await browser.close();

const errors = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]'));
console.log(JSON.stringify({ url, shots, stats, errors, logs: logs.slice(0, 40) }, null, 2));
process.exit(errors.length > 0 ? 1 : 0);
