/**
 * Overlays a labelled 48 px cell grid on a tilesheet so cell coordinates can be
 * read straight off the image when authoring a layout in src/content/tiles/.
 *
 *   node tools/grid-overlay.mjs "src/assets/cyber punk/1.png" shots/grid-1.png
 *
 * Dev tool only. Nothing here ships.
 */

process.env.LD_LIBRARY_PATH = `${process.env.HOME}/.local/lib/nightshift:${process.env.LD_LIBRARY_PATH ?? ''}`;

import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Multiple sheets stack vertically, exactly as SheetLayout.image does, so the
// labels read as the combined coordinate space the layout JSON uses.
//   node tools/grid-overlay.mjs a.png b.png --out shots/grid.png
const argv = process.argv.slice(2);
const outI = argv.indexOf('--out');
const out = outI === -1 ? 'shots/grid.png' : argv[outI + 1];
const cellI = argv.indexOf('--cell');
const cellArg = cellI === -1 ? '48' : argv[cellI + 1];
const srcs = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--out' && argv[i - 1] !== '--cell');
if (srcs.length === 0) throw new Error('usage: node tools/grid-overlay.mjs <sheet.png…> [--out o.png] [--cell 48]');

const b64s = await Promise.all(srcs.map(async (s) => (await readFile(s)).toString('base64')));
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();

const dataUrl = await page.evaluate(
  async ({ b64s, cell }) => {
    const imgs = await Promise.all(
      b64s.map(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        return img;
      }),
    );

    // 2x so the labels stay legible when the whole sheet is viewed at once.
    const S = 2;
    const c = document.createElement('canvas');
    c.width = Math.max(...imgs.map((i) => i.width)) * S;
    c.height = imgs.reduce((s, i) => s + i.height, 0) * S;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;

    // Checkerboard under the art so transparent cells are obvious.
    for (let py = 0; py < c.height; py += 16) {
      for (let px = 0; px < c.width; px += 16) {
        x.fillStyle = ((px / 16 + py / 16) % 2) === 0 ? '#202020' : '#2c2c2c';
        x.fillRect(px, py, 16, 16);
      }
    }
    let y = 0;
    for (const img of imgs) {
      x.drawImage(img, 0, y * S, img.width * S, img.height * S);
      y += img.height;
    }

    const cols = Math.floor(c.width / S / cell);
    const rows = Math.floor(c.height / S / cell);
    x.strokeStyle = 'rgba(255,0,128,.55)';
    x.lineWidth = 1;
    x.font = 'bold 11px monospace';
    x.textBaseline = 'top';

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const px = col * cell * S;
        const py = r * cell * S;
        x.strokeRect(px + 0.5, py + 0.5, cell * S, cell * S);
        const label = `${col},${r}`;
        x.fillStyle = 'rgba(0,0,0,.72)';
        x.fillRect(px + 1, py + 1, x.measureText(label).width + 4, 13);
        x.fillStyle = '#ff4fa3';
        x.fillText(label, px + 3, py + 2);
      }
    }
    return c.toDataURL('image/png');
  },
  { b64s, cell: Number(cellArg) },
);

await browser.close();
await writeFile(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log(`wrote ${out}`);
