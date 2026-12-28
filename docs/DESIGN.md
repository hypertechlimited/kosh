# Kosh Design System

This document is the contract for every UI change in Kosh — human or AI-generated.
If a change cannot obey this contract, change the contract first (in a PR that updates
this file), never the component in isolation.

## Tokens

Defined in `src/index.css`:

| Token | Value | Use |
|---|---|---|
| `--touch-target` | 44px | Minimum interactive target on touch screens |
| `--duration-fast` | 150ms | Hover/press transitions |
| `--duration-normal` | 200ms | Enter/exit transitions |
| `--z-drawer` / `--z-modal` | 50 | Stacking; never hardcode other z-index values |

Semantic status pairs (defined in `src/index.css` for `:root` light and `.dark` dark mode via `@custom-variant dark`):
- **Neutral 60/30**: `surface-canvas` (`slate-50` / `slate-950`), `surface-panel` (`white` / `slate-900`), `surface-muted` (`slate-100` / `slate-800`), `border-hairline` (`slate-200` / `slate-800`), `border-strong` (`slate-300` / `slate-700`), `ink-primary` (`slate-900` / `slate-50`), `ink-secondary` (`slate-600` / `slate-300`), `ink-muted` (`slate-500` / `slate-400`).
- **Action 10 (Monochrome Ink)**: `accent-primary` (`slate-900` / `slate-100`), `accent-hover` (`slate-800` / `white`), `accent-ring` (`slate-900` / `slate-200`), `accent-soft` (`slate-100` / `slate-800`). Color is reserved for semantic status.
- **Status pairs**:
  - Positive / Balanced: `status-positive` (`emerald-700` / `emerald-400`), `-soft` (`emerald-50` / `emerald-950`), `-border` (`emerald-200` / `emerald-800`).
  - Caution / Pending: `status-caution` (`amber-700` / `amber-400`), `-soft` (`amber-50` / `amber-950`), `-border` (`amber-200` / `amber-800`).
  - Critical / Overdue / Error: `status-critical` (`rose-700` / `rose-400`), `-soft` (`rose-50` / `rose-950`), `-border` (`rose-200` / `rose-800`).

Utilities: `touch-target`, `pt-safe`, `pb-safe`, `px-safe` (notch/home-indicator insets).

### Typography

- **Display (Broadsheet Ledger Contrast)**: Bricolage Grotesque (`--font-display`) — headings and hero ledger figures, tight negative tracking (`-0.025em`), balanced wrapping (`text-wrap: balance`). Self-hosted variable Latin subset.
- **Body**: DM Sans (`--font-sans`) — dense scannable prose and UI controls (400 regular / 600–700 bold).
- **Numeric**: JetBrains Mono (`--font-mono`) with `tabular-nums` (falls back to Noto Sans Devanagari for Nepali numerals/units) — every money value, PAN, FY, invoice number, and timestamp aligns vertically.
- **Nepali (Devanagari): Noto Sans Devanagari, self-hosted in `src/assets/fonts/`** so the
  PWA renders Nepali offline. Never render Devanagari in a font that lacks it.
  *(Budget note: only the 400-weight Devanagari subset — 118 KB — is bundled so total self-hosted
  fonts remain under the 250 KB offline budget; `font-weight: 400 700` applies synthetic bolding
  rather than doubling font payload with a second 120 KB woff2.)*

### Type scale

12 (`text-xs`, dense data & captions) · 14 (`text-sm`, body) · 16 (`text-base`, emphasized) · 18/20+ for
section headings · 28–36px (`text-2xl`–`text-4xl`) for primary ledger figures and page titles.
Sub-12px arbitrary text (`text-[11px]` and below) is banned across all UI views and only allowlisted inside physical print/thermal receipt templates.

### Iconography

Use `lucide-react` only (no emojis as UI chrome) with `strokeWidth={1.75}` and a consistent four-step scale: `14px` (inline/meta), `16px` (buttons/nav/controls), `20px` (section headers), `28px` (empty states).

## Primitives

`src/components/ui/` — compose screens from these; do not hand-roll new buttons, inputs,
modals, or status pills inside views.

- **Button** — variants `primary | secondary | ghost | danger`; sizes `sm (36px) | md (44px) | lg (48px)`. Icon-only buttons must carry `aria-label`.
- **TextField** — label, hint, error wired to `aria-describedby` / `aria-invalid`; `min-h-11`.
- **SelectField** — accessible native select matching `TextField` sizing, contrast, and error wiring.
- **TextareaField** — multi-line textarea matching `TextField` sizing, contrast, and error wiring.
- **StatusLabel** — zero-pill semantic state label combining color, text, and icon so state is never signaled by hue alone.
- **Modal** — portal, focus trap, Esc, scroll lock, backdrop click, bottom-sheet on mobile
  (`items-end`), centered ≥ `sm`. Every dialog in the app should use it.
- **Drawer** — shared accessible slide-over panel (bottom sheet on mobile) using `useDialogA11y`
  for help, quick guides, and contextual inspection panels.
- **SegmentedTabs** — single-line underline or segmented tab control (never multi-row pill boxes).
- **DataTable** — the only way to render tabular ledger data. Desktop ≥`md`: real table
  with sortable-width columns, `numeric` columns right-aligned `font-mono tabular-nums`,
  optional totals footer. Below `md`: stacked ledger cards (primary column as title, each
  remaining column as a label/value pair). `hideOnMobile` for columns that only make sense
  on wide screens. Row click is keyboard-operable in both modes. Empty rows render
  `EmptyState`. Never wrap a raw `<table>` in `overflow-x-auto` for data the user must read.
- **Skeleton / SkeletonText** — loading placeholder that matches final layout shape.
- **EmptyState** — icon + title + description + action.
- **ErrorBoundary** — wraps each top-level view so a render crash never whitescreens the app.

## Responsive & Native Shell Rules

1. Mobile-first: design for 360–430px, then enhance with `sm:`/`md:`/`lg:`.
2. Fixed viewport shell (`h-dvh overflow-hidden`) with independent `<main>` scroll (`overflow-y-auto overscroll-y-contain`) and automatic scroll-to-top on primary navigation changes.
3. Adaptive navigation by screen size: Mobile (`<640px`) fixed bottom tab bar (4 core tabs + More drawer, aggregate sticky chrome ≤15% height); Tablet (`640–1023px`) compact 72px left rail; Desktop (`>=1024px`) persistent collapsible 256px sidebar.
4. Tables are desktop artifacts: below `md`, lists render as stacked cards via `DataTable`.
   `overflow-x-auto` is a last resort, never the primary mobile pattern for data the user must read.
5. Touch targets: ≥44px on anything reachable in the mobile shell (header, bottom bar, drawer, POS,
   modals). Desktop sidebar may stay dense (pointer input).
6. Safe areas: shell chrome uses `pt-safe`/`pb-safe`; modals and sheets end with `pb-safe`.
7. Focus is visible: global `:focus-visible` ring; never remove outlines without a replacement.
8. Motion: only opacity/transform, ≤200ms (`--duration-normal`), respect `prefers-reduced-motion`.

## Anti-slop rules (hard — enforced by `npm run design`)

- No gradients as decoration (`bg-gradient-*` / `bg-linear-*`). No emoji as UI icons (lucide-react only).
- No raw hex literals in `src/**/*.tsx` — use Tailwind palette names (`slate`, `teal`, `emerald`, `amber`, `rose`) or CSS `var(--color-*)` tokens (never `red`, `sky`, `orange`, `neutral`, `gray`, or `zinc`).
- No `border-l-2` / `border-l-4` accent stripes.
- No `animate-pulse` or `animate-ping` outside `Skeleton.tsx` (and live indicator allowlist).
- No static `rounded-full` pill badges outside avatars, PIN dots, numbered guide steps, and the walkthrough reticle — use unboxed metadata with `·` separators and `StatusLabel`.
- No nested cards within cards (single-elevation hairline surfaces).
- Physical paper/thermal print templates (`InvoicePrintModal`, `PayslipModal`, `CashierZReportModal`, `PartyStatementModal`) stay crisp white paper regardless of active UI dark mode.
- Guide and manual illustrations use flat semantic vector SVG plates (wikiHow-style) driven by `var(--color-*)` tokens and live `tx()` labels — no static raster guide screenshots.
- Every PR runs at 375px and 1280px before merge.

## Definition of Done (every UI PR)

1. `npm test`, `npm run lint`, `npm run build` pass.
2. Verified at 375px, 768px, and 1280px.
3. Keyboard-navigable: all dialogs trap focus and close with Esc.
4. No new bundle weight above budget without discussion.
