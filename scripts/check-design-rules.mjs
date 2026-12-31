#!/usr/bin/env node
/**
 * Kosh Automated Design-System & Anti-Slop Gate
 *
 * Enforces the monochrome design system & zero-slop rules:
 *  1. Zero raw hex literals (`#rgb` / `#rrggbb` / `#rrggbbaa`) in `src/**\/*.tsx`
 *  2. Zero `border-l-2` / `border-l-4` accent stripes in `src/**\/*.tsx`
 *  3. Zero sub-12px arbitrary Tailwind text sizes (`text-[...px]` < 12) outside
 *     physical paper/thermal print templates
 *  4. Zero raw `<table` tags outside `src/components/ui/DataTable.tsx`,
 *     physical print modals, or tags explicitly annotated `data-print-table="true"`
 *  5. Zero Google Fonts CDN `<link>` references in `index.html` (offline parity)
 *  6. Zero off-palette `red-*` / `sky-*` / `orange-*` utility classes (use `rose-*`, `teal-*`, `amber-*`)
 *  7. Zero off-neutral `gray-*` / `zinc-*` / `neutral-*` utility classes (use cool `slate-*`)
 *  8. Zero decorative `bg-gradient-*` / `bg-linear-*` classes in UI views
 *  9. Zero `animate-pulse` / `animate-ping` outside allowlisted skeleton/live-walkthrough surfaces
 * 10. Zero unallowlisted `rounded-full` enclosures (avatars, PIN dots, step indices only)
 * 11. Decreasing-only ratchets:
 *     - raw `<input>` / `<select>` / `<textarea>` counts (use TextField/SelectField/TextareaField)
 *     - `uppercase` / `tracking-wider` / `tracking-widest` shouting
 *     - elevated `shadow-(md|lg|xl|2xl)` outside single-elevation hairline surfaces
 *     - `rounded-2xl` (keep flat crisp radii)
 *     - decorative `teal-*` classes (Manager.io × Linear monochrome target)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'src');

const SUB_12PX_ALLOWLIST = new Set([
  'src/components/invoices/InvoiceDocumentSheet.tsx',
  'src/components/purchases/PayslipModal.tsx',
  'src/components/pos/CashierZReportModal.tsx',
]);

const RAW_TABLE_ALLOWLIST = new Set([
  'src/components/ui/DataTable.tsx',
  'src/components/invoices/InvoiceDocumentSheet.tsx',
  'src/components/purchases/PayslipModal.tsx',
]);

const MOTION_PULSE_ALLOWLIST = new Set([
  'src/components/ui/Skeleton.tsx',
]);

const ROUNDED_FULL_ALLOWLIST = new Set([
  'src/components/settings/ProfileTab.tsx',
  'src/components/guide/ManualArticleView.tsx',
  'src/components/guide/ManualQuickDrawer.tsx',
  'src/components/PinLockScreen.tsx',
  'src/components/AnimatedWalkthroughPlayer.tsx',
]);

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const BORDER_LEFT_RE = /\bborder-l-(?:2|4)\b/g;
const ARBITRARY_TEXT_PX_RE = /\btext-\[(\d+(?:\.\d+)?)px\]/g;
const RAW_TABLE_RE = /<table\b([^>]*)>/g;
const OFF_PALETTE_RE = /\b(?:bg|text|border|ring|from|to|via|divide)-(?:red|sky|orange)-\d+\b/g;
const OFF_NEUTRAL_RE = /\b(?:bg|text|border|ring|from|to|via|divide)-(?:gray|zinc|neutral)-\d+\b/g;
const GRADIENT_RE = /\bbg-(?:gradient|linear)-to-[a-z]+\b|\bbg-radial\b/g;
const PULSE_RE = /\banimate-(?:pulse|ping)\b/g;
const ROUNDED_FULL_RE = /\brounded-full\b/g;
const UPPERCASE_RE = /\b(?:uppercase|tracking-widest|tracking-wider)\b/g;
const SHADOW_ELEVATED_RE = /\bshadow-(?:md|lg|xl|2xl)\b/g;
const ROUNDED_2XL_RE = /\brounded-2xl\b/g;
const TEAL_DECOR_RE = /\b(?:bg|text|border|ring|outline)-teal-\d+\b/g;

function walkTsx(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkTsx(full, out);
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function lineNumberOf(content, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

const violations = [];
const files = walkTsx(SRC);
let rawInputCount = 0;
let textFieldCount = 0;
let statusLabelCount = 0;
let rawSelectCount = 0;
let selectFieldCount = 0;
let rawTextareaCount = 0;
let textareaFieldCount = 0;
let uppercaseCount = 0;
let shadowElevatedCount = 0;
let rounded2xlCount = 0;
let tealCount = 0;

// Decreasing-only ratchets (never raise without explicit justification).
const RAW_INPUT_BASELINE = 35;
const RAW_SELECT_BASELINE = 4;
const RAW_TEXTAREA_BASELINE = 1;
const UPPERCASE_BASELINE = 12;
const SHADOW_ELEVATED_BASELINE = 3;
const ROUNDED_2XL_BASELINE = 0;
const TEAL_BASELINE = 476;

for (const file of files) {
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  const content = readFileSync(file, 'utf8');

  rawInputCount += (content.match(/<input\b/g) ?? []).length;
  textFieldCount += (content.match(/<TextField\b/g) ?? []).length;
  statusLabelCount += (content.match(/<StatusLabel\b/g) ?? []).length;
  rawSelectCount += (content.match(/<select\b/g) ?? []).length;
  selectFieldCount += (content.match(/<SelectField\b/g) ?? []).length;
  rawTextareaCount += (content.match(/<textarea\b/g) ?? []).length;
  textareaFieldCount += (content.match(/<TextareaField\b/g) ?? []).length;
  uppercaseCount += (content.match(UPPERCASE_RE) ?? []).length;
  shadowElevatedCount += (content.match(SHADOW_ELEVATED_RE) ?? []).length;
  rounded2xlCount += (content.match(ROUNDED_2XL_RE) ?? []).length;
  tealCount += (content.match(TEAL_DECOR_RE) ?? []).length;

  // 1. Raw hex literals
  for (const match of content.matchAll(HEX_RE)) {
    const idx = match.index ?? 0;
    const token = match[0];
    const hexLen = token.length - 1;
    if (![3, 4, 6, 8].includes(hexLen)) continue;
    const before = content.slice(Math.max(0, idx - 12), idx);
    if (/href=["'`]$/.test(before) || /to=["'`]$/.test(before) || /url\($/.test(before)) continue;
    const lineStart = content.lastIndexOf('\n', idx) + 1;
    const lineText = content.slice(lineStart, content.indexOf('\n', idx) === -1 ? content.length : content.indexOf('\n', idx));
    if (lineText.includes(`href="${token}"`) || lineText.includes(`href='${token}'`)) continue;
    if (/^\s*\/\//.test(lineText) || /^\s*\*/.test(lineText)) continue;
    violations.push(`[hex] ${rel}:${lineNumberOf(content, idx)} raw hex literal "${token}" (use semantic theme tokens)`);
  }

  // 2. Left accent border stripes
  for (const match of content.matchAll(BORDER_LEFT_RE)) {
    violations.push(
      `[border-l] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (use clean hairline border instead)`
    );
  }

  // 3. Sub-12px arbitrary font sizes
  if (!SUB_12PX_ALLOWLIST.has(rel)) {
    for (const match of content.matchAll(ARBITRARY_TEXT_PX_RE)) {
      const px = Number(match[1]);
      if (px < 12) {
        violations.push(
          `[sub-12px] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (minimum UI size is text-xs / 12px)`
        );
      }
    }
  }

  // 4. Raw <table> elements
  if (!RAW_TABLE_ALLOWLIST.has(rel)) {
    for (const match of content.matchAll(RAW_TABLE_RE)) {
      const attrs = match[1] ?? '';
      if (attrs.includes('data-print-table="true"') || attrs.includes("data-print-table='true'")) continue;
      violations.push(
        `[table] ${rel}:${lineNumberOf(content, match.index ?? 0)} raw <table> (migrate to DataTable or annotate data-print-table="true" for print templates)`
      );
    }
  }

  // 6. Off-palette utility classes
  for (const match of content.matchAll(OFF_PALETTE_RE)) {
    violations.push(
      `[palette] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (use semantic rose/amber/slate tokens instead)`
    );
  }

  // 7. Off-neutral gray utility classes
  for (const match of content.matchAll(OFF_NEUTRAL_RE)) {
    violations.push(
      `[neutral] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (use semantic slate tokens only)`
    );
  }

  // 8. Decorative gradients
  for (const match of content.matchAll(GRADIENT_RE)) {
    violations.push(
      `[gradient] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (use flat semantic surfaces)`
    );
  }

  // 9. Motion pulses outside Skeleton
  if (!MOTION_PULSE_ALLOWLIST.has(rel)) {
    for (const match of content.matchAll(PULSE_RE)) {
      violations.push(
        `[motion-pulse] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (reserve pulse/ping for Skeleton)`
      );
    }
  }

  // 10. Static pill enclosures
  if (!ROUNDED_FULL_ALLOWLIST.has(rel)) {
    for (const match of content.matchAll(ROUNDED_FULL_RE)) {
      violations.push(
        `[pill] ${rel}:${lineNumberOf(content, match.index ?? 0)} "rounded-full" (use unboxed metadata or StatusLabel)`
      );
    }
  }
}

// 5. Offline font check in index.html
const indexHtml = readFileSync(join(ROOT, 'index.html'), 'utf8');
if (/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(indexHtml)) {
  violations.push('[offline-fonts] index.html must not reference Google Fonts CDN (self-host all fonts)');
}

// 5b. Zero UTC NPT date-drift ratchet in production src/**/*.{ts,tsx}
function walkSrcCode(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkSrcCode(full, out);
    else if ((entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) && !entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}
const UTC_DATE_SLICE_RE = /\.toISOString\(\)\s*\.slice\(\s*0\s*,\s*10\s*\)/g;
for (const file of walkSrcCode(SRC)) {
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  const content = readFileSync(file, 'utf8');
  for (const match of content.matchAll(UTC_DATE_SLICE_RE)) {
    violations.push(
      `[utc-date-drift] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (use getTodayAdIso() or resolveActiveDateAd() for NPT correctness)`
    );
  }
}

// 11. Decreasing-only ratchets
const ratchets = [
  ['raw <input>', rawInputCount, RAW_INPUT_BASELINE, 'use TextField'],
  ['raw <select>', rawSelectCount, RAW_SELECT_BASELINE, 'use SelectField'],
  ['raw <textarea>', rawTextareaCount, RAW_TEXTAREA_BASELINE, 'use TextareaField'],
  ['uppercase/wide-tracking', uppercaseCount, UPPERCASE_BASELINE, 'use natural title/sentence case'],
  ['elevated shadow', shadowElevatedCount, SHADOW_ELEVATED_BASELINE, 'prefer hairline border or modal-only shadow'],
  ['rounded-2xl', rounded2xlCount, ROUNDED_2XL_BASELINE, 'use flat rounded-md/rounded-lg surfaces'],
  ['decorative teal-*', tealCount, TEAL_BASELINE, 'prefer monochrome slate ink; reserve color for status'],
];
for (const [label, actual, baseline, hint] of ratchets) {
  if (actual > baseline) {
    violations.push(`[ratchet] ${label} ${actual} exceeds baseline ${baseline} (${hint})`);
  }
}

if (violations.length > 0) {
  console.error(`Design rules check failed with ${violations.length} violation(s):`);
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(
  `Design rules OK (${files.length} TSX files · 0 violations · TextField ${textFieldCount}/<input> ${rawInputCount} (≤${RAW_INPUT_BASELINE}) · SelectField ${selectFieldCount}/<select> ${rawSelectCount} (≤${RAW_SELECT_BASELINE}) · TextareaField ${textareaFieldCount}/<textarea> ${rawTextareaCount} (≤${RAW_TEXTAREA_BASELINE}) · upper ${uppercaseCount} (≤${UPPERCASE_BASELINE}) · shadow ${shadowElevatedCount} (≤${SHADOW_ELEVATED_BASELINE}) · teal ${tealCount} (≤${TEAL_BASELINE}) · StatusLabel ${statusLabelCount}).`
);
