// Post-build check: initial JS+CSS bundle must be ≤ 3 MB gzipped (brief §2),
// and reports total transfer size and its time at 20 Mbps (TTI budget ≤ 5 s).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = 'dist';
const BUNDLE_LIMIT = 3 * 1024 * 1024;
const MBPS = 20;

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
}

const files: string[] = [];
walk(DIST, files);

let bundleGz = 0;
let transfer = 0;
let audio = 0;
for (const f of files) {
  const buf = readFileSync(f);
  const isCode = /\.(js|css|html)$/.test(f);
  const gz = isCode ? gzipSync(buf).length : buf.length;
  if (/\.(js|css)$/.test(f)) bundleGz += gz;
  if (/[\\/]audio[\\/]/.test(f)) audio += gz;
  else transfer += gz;
}

const mb = (n: number): string => (n / 1024 / 1024).toFixed(2);
const seconds = (bytes: number): string => ((bytes * 8) / (MBPS * 1e6)).toFixed(2);
console.log(`bundle (js+css, gzip): ${mb(bundleGz)} MB of 3.00 MB`);
console.log(`initial transfer (excl. lazy audio): ${mb(transfer)} MB → ${seconds(transfer)} s at ${MBPS} Mbps`);
console.log(`lazy audio: ${mb(audio)} MB → ${seconds(audio)} s at ${MBPS} Mbps (loads after first input)`);
if (bundleGz > BUNDLE_LIMIT) {
  console.error('check-bundle: bundle exceeds 3 MB gzipped');
  process.exit(1);
}
