import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('public/audio', { recursive: true });
function wav(name, seconds, sample) { const rate = 22050, n = Math.floor(seconds * rate), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++)
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample(i / rate, i, n))) * 32767), 44 + i * 2); writeFileSync(`public/audio/${name}.wav`, b); }
let rng = 73, low = 0;
wav('rain', 8, (t, i, n) => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; const noise = rng / 4294967296 * 2 - 1; low = low * .88 + noise * .12; const fade = Math.min(1, i / 300, (n - i) / 300); return (low * .65 + Math.sin(t * 2 * Math.PI * 55) * .018 + Math.sin(t * 2 * Math.PI * 110) * .01) * fade; });
wav('tick', .12, t => Math.sin(t * 2 * Math.PI * (750 - t * 3000)) * Math.exp(-t * 65) * .2);
