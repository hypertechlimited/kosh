#!/usr/bin/env node
/**
 * Kosh Automated Design-System & Anti-Slop Gate
 *
 * Enforces the Phase 1 design rules:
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
 * 11. Primitive-adoption ratchet: raw <input>/<select>/<textarea> counts may
 *     only decrease from their baselines (use TextField/SelectField/TextareaField)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'src');

const SUB_12PX_ALLOWLIST = new Set([
  'src/components/invoices/InvoicePrintModal.tsx',
  'src/components/purchases/PayslipModal.tsx',
  'src/components/pos/CashierZReportModal.tsx',
]);

const RAW_TABLE_ALLOWLIST = new Set([
  'src/components/ui/DataTable.tsx',
  'src/components/invoices/InvoicePrintModal.tsx',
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

// Primitive-adoption ratchet (11): raw form elements may only DECREASE.
// Baselines are the counts measured when the ratchet was introduced; lower
// them in the same commit whenever a view migrates to TextField/SelectField/
// TextareaField. Raising a baseline requires justifying why a new raw element
// cannot use the primitive instead.
const RAW_INPUT_BASELINE = 209;
const RAW_SELECT_BASELINE = 84;
const RAW_TEXTAREA_BASELINE = 12;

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

  // 1. Raw hex literals (skip URL/hash anchors like href="#section" by requiring quotes/SVG/CSS context only when valid hex length 3, 4, 6, or 8 and not preceded by href=)
  for (const match of content.matchAll(HEX_RE)) {
    const idx = match.index ?? 0;
    const token = match[0];
    const hexLen = token.length - 1;
    if (![3, 4, 6, 8].includes(hexLen)) continue;
    const before = content.slice(Math.max(0, idx - 12), idx);
    if (/href=["'`]$/.test(before) || /to=["'`]$/.test(before) || /url\($/.test(before)) continue;
    // Skip hash fragment links and obvious JS comments mentioning issue numbers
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

  // 6. Off-palette utility classes (red -> rose, sky -> teal, orange -> amber)
  for (const match of content.matchAll(OFF_PALETTE_RE)) {
    violations.push(
      `[palette] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (use semantic rose/teal/amber tokens instead)`
    );
  }

  // 7. Off-neutral gray utility classes (keep cool slate only)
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
        `[motion-pulse] ${rel}:${lineNumberOf(content, match.index ?? 0)} "${match[0]}" (reserve pulse/ping for Skeleton or calm status transitions)`
      );
    }
  }

  // 10. Static pill enclosures (rounded-full outside allowlist)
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

// 11. Primitive-adoption ratchet: raw form-element counts may only go down.
if (rawInputCount > RAW_INPUT_BASELINE) {
  violations.push(
    `[primitive-ratchet] raw <input> ${rawInputCount} exceeds baseline ${RAW_INPUT_BASELINE} (use TextField; baselines only decrease)`
  );
}
if (rawSelectCount > RAW_SELECT_BASELINE) {
  violations.push(
    `[primitive-ratchet] raw <select> ${rawSelectCount} exceeds baseline ${RAW_SELECT_BASELINE} (use SelectField; baselines only decrease)`
  );
}
if (rawTextareaCount > RAW_TEXTAREA_BASELINE) {
  violations.push(
    `[primitive-ratchet] raw <textarea> ${rawTextareaCount} exceeds baseline ${RAW_TEXTAREA_BASELINE} (use TextareaField; baselines only decrease)`
  );
}

if (violations.length > 0) {
  console.error(`Design rules check failed with ${violations.length} violation(s):`);
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(
  `Design rules OK (${files.length} TSX files scanned, 0 violations · TextField ${textFieldCount} / raw <input> ${rawInputCount} (≤${RAW_INPUT_BASELINE}) · SelectField ${selectFieldCount} / raw <select> ${rawSelectCount} (≤${RAW_SELECT_BASELINE}) · TextareaField ${textareaFieldCount} / raw <textarea> ${rawTextareaCount} (≤${RAW_TEXTAREA_BASELINE}) · StatusLabel ${statusLabelCount}).`
);
