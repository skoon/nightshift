/**
 * Writes public/tiles/example.png — a placeholder tileset for exercising the
 * ?art=tiles path end to end.
 *
 *   node tools/make-test-sheet.mjs
 *
 * Deliberately synthetic and garish: flat blocks, hard borders, saturated neon
 * strips. The point is to be able to tell at a glance in a screenshot whether
 * a surface is drawing tileset art or procedural art, and whether the derived
 * bloom mask picked up the neon and left the matte alone. It is NOT sample art
 * — drop a real CC0 pack over it and update src/content/tiles/example.json.
 *
 * Layout (matches example.json):
 *   y=0    8 facade tiles, 48px
 *   y=48   6 roof tiles,   48px
 *   y=96   1 ground tile,  96px
 */

process.env.LD_LIBRARY_PATH = `${process.env.HOME}/.local/lib/nightshift:${process.env.LD_LIBRARY_PATH ?? ''}`;

import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();

const dataUrl = await page.evaluate(() => {
  const W = 384;
  const H = 192;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.clearRect(0, 0, W, H);

  const fill = (px, py, w, h, col) => {
    x.fillStyle = col;
    x.fillRect(px, py, w, h);
  };

  // ── facades: muted body, hard border, a couple of saturated lit windows.
  // The windows are what the emissive heuristic must find; the body is what it
  // must leave alone.
  const bodies = ['#3d4455', '#4a4038', '#39474a', '#454152', '#2f3a44', '#4b4448', '#374052', '#42474e'];
  const neons = ['#ff2e88', '#25e8ff', '#ffc23a', '#a45cff', '#25e8ff', '#ff2e88', '#7dff5c', '#ffc23a'];
  for (let i = 0; i < 8; i++) {
    const ox = i * 48;
    fill(ox, 0, 48, 48, bodies[i]);
    fill(ox, 0, 48, 2, '#20242e');
    fill(ox, 46, 48, 2, '#20242e');
    fill(ox, 0, 2, 48, '#20242e');
    fill(ox + 46, 0, 2, 48, '#20242e');
    // two lit windows per tile
    for (const [wx, wy] of [[8, 10], [28, 26]]) {
      fill(ox + wx, wy, 12, 12, neons[i]);
      fill(ox + wx + 3, wy + 3, 6, 6, '#ffffff');
    }
  }

  // ── roofs: flat slab, gravel speckle, one neon service light.
  const roofs = ['#33383f', '#3a3a33', '#2e3640', '#3d3740', '#343c3c', '#383440'];
  for (let i = 0; i < 6; i++) {
    const ox = i * 48;
    fill(ox, 48, 48, 48, roofs[i]);
    for (let s = 0; s < 60; s++) {
      const sx = ox + ((s * 17) % 44) + 2;
      const sy = 48 + ((s * 29) % 44) + 2;
      fill(sx, sy, 1, 1, s % 3 ? '#454b52' : '#282d33');
    }
    fill(ox + 4, 52, 40, 2, '#20242e');
    fill(ox + 20, 68, 8, 8, '#ff5c2e');
  }

  // ── ground: asphalt base + speckle. No road markings baked in — the shader
  // draws kerbs and lane dashes from world position, so a tile that drew its
  // own would double up.
  fill(0, 96, 96, 96, '#2b2f36');
  for (let s = 0; s < 1400; s++) {
    const sx = (s * 37) % 96;
    const sy = 96 + ((s * 53) % 96);
    fill(sx, sy, 1, 1, s % 4 ? '#31353d' : '#24272d');
  }
  return c.toDataURL('image/png');
});

await browser.close();

await mkdir('public/tiles', { recursive: true });
await writeFile('public/tiles/example.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log('wrote public/tiles/example.png');
