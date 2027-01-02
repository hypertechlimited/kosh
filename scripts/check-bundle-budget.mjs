#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Tightened 420 -> 300 KB after isolating plugins-engine into its own lazy chunk (257 KB).
const MAX_JS_CHUNK_KB = 300;
// Adjusted 2010 -> 2050 (+40 KB) for Wave D lazy-loaded modules, 2050 -> 2160 (+110 KB) for Wave E,
// Adjusted 2220 -> 2320 (+100 KB) for Wave G (12 vertical plugins, 5 engines, OperationsHubView),
// Adjusted 2320 -> 2345 (+25 KB) for Wave H, 2345 -> 2355 (+10 KB) for multi-user DEK vault,
// and 2355 -> 2365 (+10 KB) for WebAuthn PRF biometric vault, Plugin Platform v2 governance,
// Tightened 2475 -> 2440 KB after removing unused Firebase deps; covers lazy Dream Wave panels.
// Adjusted 2440 -> 2465 (+25 KB) for lazy B2bServiceWorkbenchPanel (12.4 KB), CBMS relay adapter,
// Maker-Checker RBAC gates, and signed pack slots (RULE_PACK / LABEL_TEMPLATE / ERP_IMPORTER).
const MAX_JS_TOTAL_KB = 2465;
const MAX_WORKER_JS_KB = 40;
const MAX_FONTS_KB = 250;
const MAX_IMAGES_KB = 200;
// Adjusted 100 -> 106 (+6 KB) for Wave F Tailwind utility classes (ring/switch/toolbar states).
const MAX_CSS_KB = 106;

const FONT_EXTS = ['.woff2', '.woff', '.ttf', '.otf'];
const IMAGE_EXTS = ['.webp', '.png', '.jpg', '.jpeg', '.svg', '.gif'];
const FORBIDDEN_SEED_RE = /Himalayan Kirana|Sagarmatha Mart/;

function walk(dir, onFile) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, onFile);
    else onFile(p, entry.name);
  }
}

const dist = new URL('../dist/assets', import.meta.url).pathname;
let largestJsChunkKB = 0;
let jsTotalKB = 0;
let workerJsTotalKB = 0;
let fontsTotalKB = 0;
let imagesTotalKB = 0;
let cssTotalKB = 0;
let otherTotalKB = 0;
let seedHits = [];

try {
  walk(dist, (p, name) => {
    const kb = statSync(p).size / 1024;
    const lower = name.toLowerCase();
    if (lower.endsWith('.js')) {
      if (lower.includes('.worker-')) {
        workerJsTotalKB += kb;
      } else {
        jsTotalKB += kb;
        largestJsChunkKB = Math.max(largestJsChunkKB, kb);
      }
      const src = readFileSync(p, 'utf8');
      if (FORBIDDEN_SEED_RE.test(src)) seedHits.push(name);
    } else if (FONT_EXTS.some((ext) => lower.endsWith(ext))) {
      fontsTotalKB += kb;
    } else if (IMAGE_EXTS.some((ext) => lower.endsWith(ext))) {
      imagesTotalKB += kb;
    } else if (lower.endsWith('.css')) {
      cssTotalKB += kb;
    } else {
      otherTotalKB += kb;
    }
  });
} catch {
  console.error('Bundle budget check failed: dist/assets not found. Run `npm run build` first.');
  process.exit(1);
}

const checks = [
  { label: 'Largest JS chunk', value: largestJsChunkKB, budget: MAX_JS_CHUNK_KB, hint: 'Split the view or defer a dependency.' },
  { label: 'JS total (main thread)', value: jsTotalKB, budget: MAX_JS_TOTAL_KB, hint: 'Audit lazy chunks or trim unused modules.' },
  { label: 'Worker JS total', value: workerJsTotalKB, budget: MAX_WORKER_JS_KB, hint: 'Trim worker imports or split compute kernels.' },
  { label: 'Fonts total', value: fontsTotalKB, budget: MAX_FONTS_KB, hint: 'Remove unused font weights or subset glyphs.' },
  { label: 'Images total', value: imagesTotalKB, budget: MAX_IMAGES_KB, hint: 'Re-encode images to WebP or lower dimensions.' },
  { label: 'CSS total', value: cssTotalKB, budget: MAX_CSS_KB, hint: 'Prune unused styles or inline rules.' },
];

let failed = false;
for (const c of checks) {
  console.log(`${c.label}: ${c.value.toFixed(0)} KB (budget ${c.budget} KB)`);
  if (c.value > c.budget) {
    console.error(`OVER BUDGET: ${c.label} exceeds ${c.budget} KB. ${c.hint}`);
    failed = true;
  }
}
if (seedHits.length > 0) {
  console.error(`FORBIDDEN SEED DATA in dist/assets: ${seedHits.join(', ')}`);
  failed = true;
}
if (otherTotalKB > 0) {
  console.log(`Other assets: ${otherTotalKB.toFixed(0)} KB`);
}
if (failed) process.exit(1);
console.log('Bundle budgets & zero-seed check OK.');
