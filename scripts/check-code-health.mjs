#!/usr/bin/env node
/**
 * Code-health & anti-decay harness for Kosh.
 * Enforces:
 *   1. Zero unsafe patterns in production code (`as any`, `@ts-ignore`, `@ts-expect-error`, `eval`, `new Function`, `window.open`, `window.alert`).
 *   2. Zero legacy Angular/decorator carryover flags in `tsconfig.json`.
 *   3. Decreasing-only oversized-file ratchet (count >1000 LOC and max single-file LOC).
 *   4. Zero accidental orphan production modules (explicitly allowlisted intentional libs/fixtures).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const ROOT = process.cwd();

// Decreasing-only ratchets (never raise without explicit justification).
const MAX_FILES_OVER_1000_LOC = 13;
const MAX_SINGLE_FILE_LOC = 1300;

const ALLOWLISTED_UNREFERENCED = new Set([
  'src/main.tsx',
  'src/vite-env.d.ts',
  'src/test-fixtures/seedData.ts',
  'src/core/erpMath.ts', // Tested library module pending Wave 2 multi-currency wiring
  'src/core/result.ts', // Rust-grade core primitive introduced in Wave A for Wave B rollout
]);

const FORBIDDEN_PATTERNS = [
  { name: 'as any', re: /\bas\s+any\b/ },
  { name: '@ts-ignore', re: /@ts-ignore\b/ },
  { name: '@ts-expect-error', re: /@ts-expect-error\b/ },
  { name: 'eval()', re: /\beval\s*\(/ },
  { name: 'new Function()', re: /\bnew\s+Function\s*\(/ },
  { name: 'window.open()', re: /\bwindow\.open\s*\(/ },
  { name: 'window.alert()', re: /\bwindow\.alert\s*\(/ },
];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
  }
  return out;
}

const errors = [];
const allFiles = walk(join(ROOT, 'src'));
const prodFiles = allFiles.filter((f) => !/\.test\.tsx?$/.test(f));

// 1. Forbidden patterns in production source + server.ts
for (const file of [...prodFiles, join(ROOT, 'server.ts')]) {
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trimStart().startsWith('//') || line.trimStart().startsWith('*')) continue;
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.re.test(line)) {
        errors.push(`[unsafe-pattern] ${rel}:${i + 1} uses forbidden ${rule.name}`);
      }
    }
  }
}

// 2. Legacy tsconfig flags check
const tsconfigText = readFileSync(join(ROOT, 'tsconfig.json'), 'utf8');
if (/experimentalDecorators|useDefineForClassFields/.test(tsconfigText)) {
  errors.push('[legacy-config] tsconfig.json contains unused legacy decorator compiler flags.');
}

// 3. Oversized file ratchet
let over1000 = 0;
let maxLoc = 0;
let maxFile = '';
for (const file of allFiles) {
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  const loc = readFileSync(file, 'utf8').split(/\r?\n/).length;
  if (loc > 1000) over1000 += 1;
  if (loc > maxLoc) {
    maxLoc = loc;
    maxFile = rel;
  }
}
if (over1000 > MAX_FILES_OVER_1000_LOC) {
  errors.push(
    `[file-size-ratchet] ${over1000} files exceed 1,000 LOC (baseline <= ${MAX_FILES_OVER_1000_LOC}). Split large modules instead of growing them.`
  );
}
if (maxLoc > MAX_SINGLE_FILE_LOC) {
  errors.push(
    `[max-file-loc] ${maxFile} has ${maxLoc} LOC (baseline <= ${MAX_SINGLE_FILE_LOC}).`
  );
}

// 4. Orphan production module check
const corpus =
  prodFiles.map((f) => readFileSync(f, 'utf8')).join('\n') +
  '\n' +
  readFileSync(join(ROOT, 'server.ts'), 'utf8') +
  '\n' +
  readFileSync(join(ROOT, 'index.html'), 'utf8');

const orphans = [];
for (const file of prodFiles) {
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  if (ALLOWLISTED_UNREFERENCED.has(rel)) continue;
  const base = basename(file).replace(/\.(ts|tsx)$/, '');
  if (base === 'index') continue;
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const importRef = new RegExp(`[\\\\/"']${escaped}(?:\\.tsx?|['"$]|\\b)`);
  const selfStripped = corpus.replace(readFileSync(file, 'utf8'), '');
  if (!importRef.test(selfStripped)) {
    orphans.push(rel);
  }
}
if (orphans.length > 0) {
  errors.push(`[orphan-module] Unreferenced production files detected: ${orphans.join(', ')}`);
}

// Non-blocking advisory: dual lockfile visibility
const hasNpmLock = existsSync(join(ROOT, 'package-lock.json'));
const hasBunLock = existsSync(join(ROOT, 'bun.lock')) || existsSync(join(ROOT, 'bun.lockb'));
const lockNote = hasNpmLock && hasBunLock ? ' · advisory: dual lockfiles present (npm+bun)' : '';

if (errors.length > 0) {
  console.error('Code health check FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `Code health OK (${prodFiles.length} prod files · >1000 LOC: ${over1000}/${MAX_FILES_OVER_1000_LOC} · max LOC: ${maxLoc}/${MAX_SINGLE_FILE_LOC} [${maxFile}] · orphans: 0${lockNote}).`
);
