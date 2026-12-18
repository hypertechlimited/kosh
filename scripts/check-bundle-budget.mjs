#!/usr/bin/env node
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_CHUNK_KB = 420;
const TOTAL_BUDGET_KB = 1300;

function walk(dir, onFile) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, onFile);
    else onFile(p, entry.name);
  }
}

const dist = new URL('../dist/assets', import.meta.url).pathname;
let largestChunkKB = 0;
let totalKB = 0;
try {
  walk(dist, (p, name) => {
    const kb = statSync(p).size / 1024;
    totalKB += kb;
    if (name.endsWith('.js')) largestChunkKB = Math.max(largestChunkKB, kb);
  });
} catch {
  console.error('Bundle budget check failed: dist/assets not found. Run `npm run build` first.');
  process.exit(1);
}

console.log(`Largest JS chunk: ${largestChunkKB.toFixed(0)} KB (budget ${MAX_CHUNK_KB} KB)`);
console.log(`Assets total: ${totalKB.toFixed(0)} KB (budget ${TOTAL_BUDGET_KB} KB)`);

let failed = false;
if (largestChunkKB > MAX_CHUNK_KB) {
  console.error(`OVER BUDGET: a JS chunk exceeds ${MAX_CHUNK_KB} KB. Split the view or defer a dependency.`);
  failed = true;
}
if (totalKB > TOTAL_BUDGET_KB) {
  console.error(`OVER BUDGET: assets exceed ${TOTAL_BUDGET_KB} KB. Compress or remove heavy media.`);
  failed = true;
}
if (failed) process.exit(1);
console.log('Bundle budget OK.');
