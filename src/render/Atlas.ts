import tuning from '../content/district-01/district.json' with { type: 'json' };
import * as T from 'three';
export const TILE = 32;
export const ATLAS_COLUMNS = 8 + tuning.locations.length;
export function createAtlas(): T.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = TILE * ATLAS_COLUMNS;
    canvas.height = 128;
    const c = canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    // 8 directions, two walk frames, two idle rows. Deliberately chunky silhouettes.
    for (let row = 0; row < 3; row++)
        for (let dir = 0; dir < 8; dir++) {
            const x = dir * TILE, y = row * TILE;
            c.fillStyle = '#162130';
            c.fillRect(x + 10, y + 10, 12, 17);
            c.fillStyle = '#779c9a';
            c.fillRect(x + 11, y + 3, 10, 9);
            c.fillStyle = '#f7c68b';
            c.fillRect(x + (dir < 4 ? 16 : 10), y + 6, 6, 3);
            c.fillStyle = '#e4a25d';
            c.fillRect(x + 9, y + 13, 14, 8);
            c.fillStyle = '#394758';
            c.fillRect(x + 10, y + 23, 5, row === 1 ? 6 : 8);
            c.fillRect(x + 18, y + 23, 5, row === 2 ? 6 : 8);
            c.fillStyle = '#64f5e0';
            c.fillRect(x + 10, y + 15, 3, 6);
        }
    const colors = ['#57e4ce', '#fc799e', '#f6ca76', '#7487c9', '#688481', '#b57563', '#a7cec0', '#d894aa'];
    for (let i = 0; i < tuning.locations.length; i++) {
        const x = (8 + i) * TILE;
        c.fillStyle = '#182c35';
        c.fillRect(x + 2, 5, 28, 22);
        c.fillStyle = colors[i % colors.length]!;
        c.fillRect(x + 4, 7, 24, 2);
        c.fillRect(x + 4, 23, 24, 2);
        c.font = 'bold 7px monospace';
        c.fillText(tuning.locations[i]!.sign, x + 5, 19);
        c.fillStyle = colors[i % colors.length]!;
        c.fillRect(x + 9, 40, 13, 17);
        c.fillRect(x + 12, 34, 8, 7);
        c.fillStyle = '#202c3b';
        c.fillRect(x + 10, 55, 4, 8);
        c.fillRect(x + 18, 55, 4, 8);
        c.fillStyle = '#365057';
        c.fillRect(x + 3, 77, 26, 17);
        c.fillStyle = '#739085';
        for (let k = 0; k < 4; k++)
            c.fillRect(x + 6, 80 + k * 3, 20, 1);
    }
    const tex = new T.CanvasTexture(canvas);
    tex.magFilter = tex.minFilter = T.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
}
export function buildingTexture(): T.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d')!;
    g.fillStyle = '#60727b';
    g.fillRect(0, 0, 32, 32);
    for (let y = 3; y < 30; y += 8)
        for (let x = 3; x < 30; x += 8) {
            g.fillStyle = (x + y) % 3 ? '#253740' : '#a7b69a';
            g.fillRect(x, y, 3, 4);
        }
    g.fillStyle = '#495c65';
    g.fillRect(0, 29, 32, 3);
    const t = new T.CanvasTexture(c);
    t.magFilter = t.minFilter = T.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = T.SRGBColorSpace;
    return t;
}
