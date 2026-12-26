# Changelog

All notable changes to Kosh are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses semantic versioning.

## [Unreleased]

### Added
- Optional self-hosted encrypted sync server (`server.ts`) with Bearer token auth, ETag/revision conflict checks (`409`), sliding-window per-IP rate limiting (`429`), strict envelope validation, atomic history archival, and `docs/SYNC_SERVER.md` runbook.
- HTTP integration tests (`src/serverSyncApi.test.ts`) and core module tests (`src/core/coreModules.test.ts`) covering CSV imports, fiscal year closing, procurement PO-to-GRN, amount-in-words, and Excel export formula escaping.
- Documentation integrity checker (`scripts/check-docs.mjs`, `npm run check:docs`) and live repository metrics reporter (`scripts/update-metrics.mjs`, `npm run metrics`).
- Architecture Decision Records under `docs/adr/`, plus `docs/RELEASE_CHECKLIST.md` and `docs/DISASTER_RECOVERY.md`.
- Accessible `SelectField` and `TextareaField` form primitives in `src/components/ui/`.
- Extracted lazy-loaded `src/components/purchases/PayrollTdsPanel.tsx` from `PurchasesTdsView.tsx`.
- Automated anti-slop design rules in `scripts/check-design-rules.mjs` (neutral palette lock, decorative gradient ban, pulse/ping ban outside `Skeleton.tsx`, and `rounded-full` allowlist).
- Zero-seed production ledger (`src/core/emptyLedger.ts`), isolated test fixtures (`src/test-fixtures/seedData.ts`), and bundle-gate assertion blocking demo names in `dist/`.
- 4-step Business & Owner Registration wizard with Step 0 quick-start choices (New Business / Restore Backup / Template), one-time **Owner Recovery Key** (salted PBKDF2 hash), and Overview launch checklist.
- Complete Staff & Roles lifecycle with edit/PIN-reset, last-owner/self delete guards, account-scoped `PinLockScreen` (opaque zero-leak lock shell), per-workspace PIN storage keys, and Owner PIN step-up before disabling PIN lock.
- Safe reset & full device wipe engine (`src/storage/deviceReset.ts`) requiring Owner PIN step-up and typed `WIPE` confirmation.
- Contextual `HelpDrawer` with live **Setup Check** diagnostics and searchable bilingual **Glossary**.
- Ed25519 **Signed Audit Checkpoints** (`src/core/auditCheckpoint.ts`) and static PWA security headers (`public/_headers`).

### Changed
- Adopted **Bricolage Grotesque** (self-hosted variable Latin font) for broadsheet ledger display headings and primary KPI figures (`docs/DESIGN.md`).
- Retired the full-ledger 5 MB `localStorage` fallback write in `src/storage/koshStore.ts`; IndexedDB is now the sole authoritative ledger store with explicit recovery export prompts when persistence fails.
- Migrated CBMS offline queue persistence to IndexedDB (`cbms_queue` object store, DB v6) with one-way migration from legacy `localStorage` keys.
- Aligned `.github/workflows/ci.yml` and `.github/workflows/deploy-pages.yml` with ESLint, design rules, docs check, and bundle budget gates.
- Tightened `eslint.config.js` (`allowEmptyCatch: false` plus the local `kosh/require-catch-justification` rule: empty catches must carry a substantive justification comment).
- Hardened quality gates: symbol-aware documentation check (`scripts/check-docs.mjs`) and a decreasing-only raw-form-element ratchet in `scripts/check-design-rules.mjs`.

### Fixed
- Removed duplicate error middleware in `server.ts` and duplicate storage tests in `src/storage/store.test.ts`.
- Unified the two divergent Annex-13 implementations behind `aggregateAnnex13` (`src/core/ledger/vatBooks.ts`) and the duplicated CSV/XML parsers behind `parseCsv` / `escapeXml`; removed the dead at-rest vault wrapper, dead exports, and unused `autoprefixer`/`esbuild` devDependencies.
- Replaced `animate-ping` usage in `src/components/AnimatedWalkthroughPlayer.tsx` with calm static transitions.

## [0.1.0] — Baseline Release

### Added
- Offline-first IRD Nepal 13% VAT double-entry accounting engine (integer-paisa math, BS/AD calendar, FY-scoped invoice numbering, credit/debit notes, FEFO inventory, Udharo khata, TDS, Schedule 2 depreciation, payroll, and bank/wallet CSV reconciliation).
- Checksummed IndexedDB envelope with atomic `last_good` snapshot recovery, `v1 -> v3` migration chain, per-workspace Web Lock, monotonic revision guard, and `BroadcastChannel` cross-tab sync.
- Zero-dependency Tally XML importer with explicit GL mapping and Trial Balance parity verification (`src/core/tallyImport.ts`).
- Bilingual English / Nepali UI with self-hosted offline fonts, `DataTable` mobile stacked cards, focus-trapped `Modal` primitive, `CommandPalette`, and `ErrorBoundary` isolation.
- Deterministic offline automation hub, pre-filing IRD validation firewall, versioned `KOSH-QR-V1` bill QR codec, CBMS offline queue with manual fallback sheet, and multi-sheet Excel (`.xls`) filing pack exports.
- Sandboxed read-only plugin harness (`src/core/plugins/`) and verifiable tax rule packs.
- Self-hosted production PWA build (`vite-plugin-pwa`), bundle budget enforcement (`npm run budget`), and CI verification gates.
