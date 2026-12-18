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
| `--duration-normal` | 250ms | Enter/exit transitions |
| `--z-drawer` / `--z-modal` | 50 | Stacking; never hardcode other z-index values |

Utilities: `touch-target`, `pt-safe`, `pb-safe`, `px-safe` (notch/home-indicator insets).

### Typography

- Display: Plus Jakarta Sans (headings only)
- Body: DM Sans
- Numeric: JetBrains Mono with `tabular-nums` — every money value uses a mono/tabular font
- **Nepali (Devanagari): Noto Sans Devanagari, self-hosted in `src/assets/fonts/`** so the
  PWA renders Nepali offline. Never render Devanagari in a font that lacks it.

### Type scale

12 (`text-xs`, dense data) · 14 (`text-sm`, body) · 16 (`text-base`, emphasized) · 18/20+ for
headings only. `text-[11px]` and below is banned outside the desktop sidebar.

## Primitives

`src/components/ui/` — compose screens from these; do not hand-roll new buttons, inputs,
modals, or cards inside views.

- **Button** — variants `primary | secondary | ghost | danger`; sizes `sm (36px) | md (44px) | lg (48px)`. Icon-only buttons must carry `aria-label`.
- **TextField** — label, hint, error wired to `aria-describedby` / `aria-invalid`; `min-h-11`.
- **Modal** — portal, focus trap, Esc, scroll lock, backdrop click, bottom-sheet on mobile
  (`items-end`), centered ≥ `sm`. Every dialog in the app should use it.
- **Card** — rounded-xl bordered surface; paddings `none | sm | md | lg`.
- **DataTable** — the only way to render tabular ledger data. Desktop ≥`md`: real table
  with sortable-width columns, `numeric` columns right-aligned `font-mono tabular-nums`,
  optional totals footer. Below `md`: stacked ledger cards (primary column as title, each
  remaining column as a label/value pair). `hideOnMobile` for columns that only make sense
  on wide screens. Row click is keyboard-operable in both modes. Empty rows render
  `EmptyState`. Never wrap a raw `<table>` in `overflow-x-auto` for data the user must read.
- **Skeleton / SkeletonText** — loading placeholder that matches final layout shape.
- **EmptyState** — icon + title + description + action.
- **ErrorBoundary** — wraps each top-level view so a render crash never whitescreens the app.

## Responsive rules

1. Mobile-first: design for 360–430px, then enhance with `sm:`/`md:`/`lg:`.
2. Tables are desktop artifacts: below `md`, lists render as stacked cards via `DataTable`.
   `overflow-x-auto` is a last resort, never the primary mobile pattern for data the user must read.
3. Touch targets: ≥44px on anything reachable in the mobile shell (header, drawer, POS,
   modals). Desktop sidebar may stay dense (pointer input).
4. Safe areas: shell chrome uses `pt-safe`/`pb-safe`; modals and sheets end with `pb-safe`.
5. Focus is visible: global `:focus-visible` ring; never remove outlines without a replacement.
6. Motion: only opacity/transform, ≤250ms, respect `prefers-reduced-motion`.

## Anti-slop rules (hard)

- No gradients as decoration. No emoji as UI icons (lucide-react only).
- No new color literals in components — Tailwind palette names only (`teal`, `slate`,
  `amber`, `rose`), so a future token swap is one file.
- No generated raster images in the bundle without a size budget review.
- Every PR runs at 375px and 1280px before merge.

## Definition of Done (every UI PR)

1. `npm test`, `npm run lint`, `npm run build` pass.
2. Verified at 375px, 768px, and 1280px.
3. Keyboard-navigable: all dialogs trap focus and close with Esc.
4. No new bundle weight above budget without discussion.
