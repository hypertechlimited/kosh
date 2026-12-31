# Kosh Engineering Canvas

The single reference document for Kosh's engineering state: what we know, what we fixed,
what is still open, and why the roadmap is ordered the way it is. Every claim here is
evidence-based (grep counts, CI runs, bundle measurements). Update this document with
every significant PR — it is the project's memory.

---

## 1. Mission

> Kosh is the accounting app a Nepali shop owner installs once and trusts for a decade:
> every rupee legible in Nepali, every receipt printing perfectly, every screen usable
> one-handed on the cheapest Android — offline, forever.

The software must **never**: lose a paisa, duplicate a bill number, block the counter,
or show a white screen. Every architectural decision is judged against these four rules.

## 2. Evidence log (research → fix, in order)

| # | Finding (evidence) | Root cause | Fix | Status |
|---|---|---|---|---|
| 1 | CI dead on `main` — both Pages deploys failed at `npm install` (`ERESOLVE`) | `esbuild@^0.25.0` pinned; Vite 8 needs `^0.27 \|\| ^0.28`; Bun masks peer conflicts locally | Bump esbuild; commit `package-lock.json` (PR #1) | ✅ merged |
| 2 | PRs unverified before landing | Deploy workflow only triggered on `main` | `ci.yml`: test + tsc + build on every PR (PR #3) | ✅ merged |
| 3 | Duplicate document numbers after restore/deletion — IRD sequencing violation | `hydrateCompatibleState` fabricated counters from array length / constant 1 | Reconcile counters from highest issued document number; never lower (PR #2, 3 regression tests) | ✅ merged |
| 4 | Nepali locale rendered in unstyled system font; Devanagari not offline | No webfont covered Devanagari; fonts CDN-only | Self-hosted Noto Sans Devanagari (4 weights, unicode-range subsets) (PR #4) | ✅ merged |
| 5 | Render crash = white screen on an accounting app | No error boundary | All 9 views wrapped; recovery panel, data untouched (PR #4) | ✅ merged |
| 6 | Notch/home-indicator clipping in standalone PWA; sub-44px touch targets | No `viewport-fit=cover`, no safe-area utilities, `p-2` buttons | Safe-area utilities + touch-target token applied to shell (PR #4) | ✅ merged |
| 7 | Creation actions buried; app bar crowded on every page (user screenshots) | Single CTA in header + deep sub-tab navigation | Dashboard quick-create chip row + mobile FAB speed dial; app bar cleaned (PR #5) | ✅ merged |
| 8 | No interoperability story; manual purchase entry | No QR on bills, no camera scanning | Kosh-to-Kosh bill QR (print + codec + tests), camera barcode→POS cart, scan-to-purchase prefill (PR #5) | ✅ merged |
| 9 | Design inconsistency by convention | 200+ hand-rolled buttons/inputs, 11 hand-rolled modals | UI primitives (`Button`, `TextField`, `Card`, `Modal`, `Skeleton`, `EmptyState`, `ErrorBoundary`) + `docs/DESIGN.md` contract (PR #4) | 🟡 primitives exist; view migration open |
| 10 | 836 KB single JS chunk — every view in first paint; 4.8 MB guide jpgs (`find . -name '*.jpg'`) | Static imports for all 9 views + uncompressed screenshots | 9 views lazy-loaded via `React.lazy` + Suspense skeleton (largest chunk 387 KB); jpgs → 168 KB WebP (−97%); `npm run budget` gate in CI: largest chunk ≤420 KB, assets ≤1.3 MB (PR #5) | ✅ Phase B done |
| 11 | 22 hand-rolled dialogs: no focus trap, no Esc close, centered card on mobile, tiny `p-1` ✕ (grep `role="dialog"`) | Every view copied its own overlay markup | 19 dialogs migrated to the `Modal` primitive (portal, focus trap, Esc, scroll lock, bottom-sheet ≤sm) across 9 files; 3 print-document dialogs (party statement, quotation print, invoice print) intentionally hand-rolled — they *are* the printed document and must stay visible at `window.print()` (PR #5) | ✅ Phase C done |
| 12 | No lint discipline — AI-generated regressions (hook deps, a11y) reach `main` silently | `lint` was tsc only; tsc can't see hook rules or a11y | ESLint 9 flat config + `eslint-plugin-react-hooks` + `eslint-plugin-jsx-a11y`, `npm run lint:eslint` as a CI gate. typescript-eslint 8 has no TS7 peer yet, so tsc (now with `noUnusedLocals`/`noUnusedParameters`) owns TS semantics and ESLint owns hooks/a11y — 3 real findings found and fixed: drawer scrim div → keyboard-accessible button, `autoFocus` in ScanModal → explicit focus effect, dead state setter (PR #5) | ✅ Phase D done |
| 13 | Whole ledger = one IndexedDB blob + first-written localStorage mirror: silent corruption, seed-data fallthrough on load failure, last-writer-wins across tabs, version asserted not migrated (`docs/STORAGE_RFC.md` §1) | Single-record design with no integrity check, no recovery, no migration chain, no tab policy | Envelope (`docs/STORAGE_RFC.md` option C): SHA-256 checksum over state (tamper → rejected), atomic last-known-good snapshot in the same transaction, load chain current→last_good→legacy→mirror→seed with `recovered` UI warning, pure v1→v3 migration chain (fixtures: no document loss, counters never lowered), BroadcastChannel cross-tab re-sync with self-echo suppression, mirror now written *after* IDB. 9 storage tests added (37 total). Legacy record kept in sync for one release so a revert still finds data (PR #5) | ✅ Phase E done |
| 14 | **Real bug found by hardening suite**: a truncated/damaged Kosh QR (`G=1130` cut to `G=1`) parsed into a bill with wrong amounts — scan-to-purchase would prefill a wrong total; T/V non-finite silently coerced to 0 | Parser validated structure but not arithmetic consistency between T, V, G | Codec hardened: non-finite T/V/E now rejected (never coerced), arithmetic consistency `T + V + E = G` (±0.01 paisa) enforced when components present, optional `E=` exempt-total field added for mixed VAT-exempt bills, InvoicesView emits it; 600-string fuzz + full-truncation sweep proves no throw and no false bill. Calendar hardened: BS↔AD round-trip sweep over every day of 2080–2088, month-length drift check; export→restore round-trip proves trial-balance equivalence; paisa edge tests (7 more tests, 44 total). Phase gates §6.1 installed for F and G (PR #5) | ✅ hardening pass done |
| 15 | No migration path from Tally — the #1 reason a Nepali shop stays on Tally is that history cannot move (canvas §5.3) | No importer; manual re-entry is the only option | Zero-dep Tally XML importer (`src/core/tallyImport.ts`): tokenizer + voucher/closing-balance parsers, explicit ledger→Kosh-GL mapping (**zero silent coercion** — unmapped ledgers refuse the import or route to a declared Suspense account shown in the report), unbalanced vouchers quarantined, duplicate detection via `sourceId=tally:<voucherNo>` + voucher-number collision, imported vouchers take fresh Kosh FY sequences (counters never lowered), re-import idempotent. **TB parity proof**: fixture trial-balance export compared row-by-row against Kosh's post-import trial balance (`checkTrialBalanceParity`). 3 real-shaped fixtures committed; 7 tests. Two real bugs found while building it: `innerText` read the wrong token (leaf text lives on the open tag) and the apply-loop reassembled state from a stale entry list (posted journals silently dropped) — both caught by the gates before any user could hit them (PR #5) | ✅ Phase F done |
| 16 | CBMS "sync" fabricated `SYNCED` status with fake ack ids (`CBMS-ACK-<billNo>` generated client-side) — an operator would believe bills were reported when they never left the device; fatal in an IRD audit | Simulated sync with no transmission path, no validation, no persistence | Honest certification track: `validateCbmsPayload` enforces the IRD field checklist (9-digit PANs, FY `2083.084`, BS date `2083.02.01`, finite amounts, `total = taxable + vat + exempt ±0.01`, buyer PAN >NPR 10k) — invalid payloads are rejected, never queued; offline queue (`kosh_cbms_queue_v1`) dedupes by docType+docNo, survives restarts, corrupted storage loads empty not throwing; `transmitCbmsQueue` retries with `attempts`+`lastError`, exhausted items held for manual fallback (`manualFallbackSheet` prints portal-ready payloads); `applyCbmsAcks` marks `SYNCED` only from a real server ack id, `handleSyncCbms` without a configured `cbmsApiUrl` keeps documents PENDING and says "queued offline" — never fakes sync. `docs/CBMS_READINESS.md` field-inspection rehearsal links every Gate G item to its code/test (PR #5) | ✅ Phase G done (transmission awaits IRD sandbox credentials) |
| 17 | **Deep hardening sweep found two systemic defect classes**: (a) `NaN`/`Infinity` passed every money gate because `NaN <= 0` is `false` — a NaN quantity or price flowed through `calculateInvoiceLines` into GL journal lines, stock (weighted-average cost poisoned to NaN), TB, QR and CBMS payloads; same hole in `settleUdharo` (`roundPaisa(NaN)` → `NaN <= 0` false), `recordPurchaseWithTds` (baseAmount unvalidated), payroll (`monthlyGross <= 0`), `applyStockPurchase`; (b) the fake-sync defect from #16 survived at document *creation*: `issueTaxInvoice`/`issueCreditNote` with `isOnline: true` stamped `SYNCED` + fabricated `CBMS-ACK-<no>` with no transmission | JavaScript comparison semantics (`NaN` fails all comparisons) + status set from a UI flag rather than a server ack | Shared `assertFiniteAmount` firewall in `doubleEntry.ts` applied at every engine entry point (invoice lines with line numbers, settlements, purchases, landed cost, inventory qty, salary TDS inputs, stock purchase/sale base qty) — non-finite money is rejected with a named error, never coerced; creation no longer fabricates acks: documents are born `PENDING_SYNC` and `applyCbmsAcks` (Phase G) is the *only* path to `SYNCED`. 4 adversarial tests prove rejection at each gate. 60 tests total (PR #5) | ✅ hardening pass 2 done |
| 18 | **Phase 0 audit & live-bug fixes**: (a) CBMS offline queue used one global key (`kosh_cbms_queue_v1`) across all workspaces — leaking queued bills between companies; (b) `getFilingDeadlines` VAT tracker summed output VAT only (ignoring input VAT, credit/debit notes, and prior-month credit carry-forward); (c) Annex 13 CSV filtered isolated single bills ≥ NPR 1L instead of FY cumulative party totals; (d) `calculateNepalSalaryTds2083` lacked `fiscalYear` inference, Remote Area Allowance (Categories A–E), and differently-abled 50% basic exemption; (e) `NODE_ENV=development` produced unminified 551 KB vendor chunk (vs 213 KB in production) | Shared global storage key; single-array deadline/export helpers; missing statutory deductions | Scoped CBMS queue per `workspaceId` (`getCbmsQueueKey`) + added official dual-endpoint helper (`resolveCbmsEndpointUrl` for `/api/bill` vs `/api/billreturn`); fixed `computeMonthlyNetVat` with FY credit carry-forward; fixed `buildAnnex13Summary` / `buildAnnex13FilingCsv` for net FY cumulative party totals ≥ NPR 1L; added `fiscalYear` inference, `REMOTE_AREA_ALLOWANCES`, and `isDifferentlyAbled` deduction to `nepalTaxSuite.ts`; verified `NODE_ENV=production npm run build && npm run budget` passes (213 KB largest chunk, 972 KB JS total). 88 tests total | ✅ Phase 0 done |
| 19 | **Hardening & Modern Workspace UX pass**: (a) UI dialogs (`DaybookClosingModal`, `IrdComplianceView` Start Fresh wizard) used `Number(...) \|\| 0` fallback coercion; (b) CBMS validator skipped `excise`/`excisable_amount` cross-checks, used float tolerance, and locked `fiscal_year` to dot format; (c) duplicate `Gate G.6` test in `cbmsQueue.test.ts`; (d) `CommandPalette` only searched static nav commands with `neutral-*` colors; (e) Trial Balance drill-down opened a static modal without search/CSV; (f) Period-close checks were scattered across 5 views; (g) no `navigator.storage.estimate()` capacity warning | Missing shared strict UI parser; unaligned modal tokens; missing unified close/drill-down surfaces | Added `parseStrictAmount` (`src/core/money.ts`) and wired it into `DaybookClosingModal` + `IrdComplianceView`; hardened `validateCbmsPayload` with integer-paisa sum checks, excise consistency, and configurable FY wire format (`dot`/`slash`); removed duplicate Gate G.6 test and added Gate G.7; added `evaluateStorageHealth`/`estimateStorageCapacity` (`src/storage/koshStore.ts`) + banner warning in `App.tsx`; upgraded `CommandPalette` with bilingual live entity search (`invoices`, `parties`, `accounts`, `inventory`) & semantic `slate`/`teal` tokens; added `AccountDrillDownDrawer` (slide-over + search + CSV export) in `ReportsView`; added deterministic `closeChecklist.ts` engine + `MonthEndClosePanel` tab in `TaxAdvisorView`. 138 tests total | ✅ done |
| 20 | **Strict Input, Accounting Workflows & Production Build Diet**: (a) 25+ remaining `Number(...) \|\| 0` coercions across views & `postManualJournal`; (b) `JournalBookSection` lacked keyboard-first draft validation & Reverse-and-Repost on posted manual vouchers; (c) `BankCsvReconPanel` lacked exception-first filtering & strict MDR fee checks; (d) `OverviewView` lacked Cash vs Bank split, close blockers, and 30/60/90 Udharo aging snapshot; (e) `ReportsView`, `UdharoView`, `PurchasesTdsView`, `InventoryPosView` eagerly bundled heavy sub-panels; (f) container `NODE_ENV=development` leaked `jsxDEV` debug runtime into `vite build` (1766 KB JS total, 415 KB `react-vendor`) | Incremental migrations left silent numeric fallbacks; `package.json` `build` script did not pin `NODE_ENV=production` | Eliminated all remaining `Number(...) \|\| 0` coercions in `src/components/` & `src/core/fiscalClosingEngine.ts` with `parseStrictAmount` / finite checks; upgraded `JournalBookSection` (string drafts, integer-paisa totals, auto-balance, Enter-adds-row, one-click Reverse & Repost), `BankCsvReconPanel` (exception-first tabs, strict MDR validation, integer-paisa summary), and `OverviewView` (Morning Snapshot 3-card strip); lazy-split 14 sub-panels/modals with `React.lazy` + `Suspense`; pinned `NODE_ENV=production` in `package.json` `build` script (**274 KB largest chunk, 1303 KB JS total — 463 KB saved**). 138 tests total | ✅ done |
| 21 | **Modular Plugin Core Hardening & Verifiable Packs**: (a) `runAuditCheck` passed raw `KoshLedgerState` (exposing `cbmsToken` past `Readonly`); (b) `workerSandbox.ts` duplicated naive `line.split` + `Number() \|\| 0` parsing across Worker & sync fallback; (c) `TaxRulePack` lacked trust labels & worked-example verification vectors (imported JSON rendered green); (d) `ClosedFiscalYearRecord` didn't snapshot the governing tax rule pack & used `Math.round((d-c)*100)`; (e) custom `BANK_PARSER` previews dead-ended in `PlugHarnessPanel`; (f) `BUSINESS_MODE_PRESETS` didn't sync vertical plugins | TS-only `Readonly` leaked secrets; duplicated parser source; missing trust/vector metadata; disconnected preset & plugin registries | Sealed `runAuditCheck` behind frozen secret-free `PluginAuditProjection`, sorted execution by `manifest.id`, sanitized print footers (charCodeAt loop, 4×120 cap); unified `workerSandbox.ts` onto one RFC-4180 integer-paisa `parseBankCsvCore` (injected via `.toString()`); added `trustLevel` (`CUSTOM_UNVERIFIED` forced on imports, caution badge in `PurchasesTdsView`), `verifyTaxRulePackVectors` in `payrollTds.ts`, and `appliedTaxRulePack` pinning + `toPaisa` closing math in `fiscalClosingEngine.ts`; bridged saved `customBankParsers` from `PlugHarnessPanel` into `BankCsvReconPanel` preset dropdown; linked `recommendedPluginIds` in `customization.ts` & `CustomizationStudioPanel.tsx`. Added hostile tests (zero-plugin replay, secret isolation, quoted CSVs, malformed-row rejection, vector mismatch, FY close pinning, mode sync). **178 tests passing, largest chunk 354 KB / 420 KB budget, JS 1689 KB / 1750 KB, 0 console errors** | ✅ done |
| 22 | **Depth Hardening, Dead-Code Removal & Minimal Anti-Slop UI Redesign**: (a) Remaining `Number() \|\| 0` in `PurchasesTdsView` and raw `Math.round(x*100)` in `statements.ts`, `schedule2Assets.ts`, `tallyImport.ts`, `bikramSambat.ts`, `UdharoView`; (b) Hardcoded `-0.00` / `+0.00` in `CashDrawerReconCard`; (c) Unused `ui/Card.tsx`; (d) Overview stacked 9 bordered boxes duplicating Company/PAN/FY/Staff/Actions/VAT/Cash/Close/Compliance; (e) `SegmentedTabs` wrapped 12 Reports tabs into a 5-row gray box plus a second export bar; (f) Row actions & bill numbers wrapped clumsily across Invoices, Purchases, Udharo | Incremental growth left redundant surfaces, wrapped multi-line pill tabs, and a few legacy float helpers | Switched all remaining money helpers to `toPaisa`/`fromPaisa`/`roundNpr`/`parseStrictAmount`; fixed `-0.00` signs; deleted unused `Card.tsx`; upgraded `SegmentedTabs` to single-line scrollable underline tabs (all 12 Reports tabs fit on 1 row at 1440px); consolidated 6 report exports/prints into one `Export ▾` dropdown; redesigned `OverviewView` (849L → ~440L) into 1 calm date/action strip, 1 unified 4-metric bar, flush Recent Invoices table, Cash Drawer Recon, and 1 collapsible Compliance & Close band; cleaned `InvoicesView`, `PurchasesTdsView`, `UdharoView` row actions (zero horizontal clipping at 1440px) and `PlugHarnessPanel` heading. **178/178 tests passing, largest chunk 354 KB / 420 KB, JS 1686 KB / 1750 KB, 0 console errors** | ✅ done |
| 23 | **De-slop pass: dedupe, purge, enforce** | (a) fake Supabase WIP parked unmerged (stash, never imported); (b) tested-but-unwired at-rest vault wrapper; (c) two divergent Annex-13 implementations + duplicated CSV/XML parsers; (d) gates that reported but never failed (design primitives, empty catches, doc symbols) | Parallel implementations with divergent semantics; coverage theatre; doc drift invisible to a path-only checker | Deleted dead code (unwired vault wrapper, unused exports, unused devDeps); unified Annex-13 behind `aggregateAnnex13` (`src/core/ledger/vatBooks.ts`) and CSV/XML parsing (`parseCsv` in `src/core/csvParser.ts`, `escapeXml` in `src/core/xmlEscape.ts`); symbol-aware `check:docs`, decreasing-only raw-form ratchet in `npm run design` (209/84/12 baselines), `kosh/require-catch-justification` ESLint rule; golden-master tests added (191 green) | ✅ done (foundation; god-module decomposition remains open) |
| 24 | **Production hardening pass: budget, RBAC, Drawer primitive, role-aware help & CI parity** | (a) Unused 373 KB screenshot under `public/assets/aistudio/` broke `npm run budget` (`373 KB / 200 KB`); (b) `deploy-pages.yml` lacked `bun.lock` install parity with `ci.yml`; (c) `vite.config.ts` bundled all of `src/core/` into one eager chunk; (d) `usePurchaseComplianceActions` and `useUdharoPaymentActions` checked `isReadOnlyRole` only (missing `CASHIER` action-level guards); (e) `appendSecurityAudit` swallowed conflict/write failures; (f) `HelpDrawer` and `ManualQuickDrawer` duplicated slide-over markup and showed restricted `#go/*` links to Cashiers; (g) `docs/DESIGN.md` accent docs drifted from live monochrome tokens | Unignored uploaded asset; partial workflow parity; monolithic core chunk; hook-level RBAC gap; duplicated drawer shells | Deleted screenshot & ignored `public/assets/aistudio/`; aligned `deploy-pages.yml` with `ci.yml`; split `kosh-core` into `core-io`, `core-workflows`, and lean `kosh-core`; added action-level `assertAction` RBAC guards + negative RBAC matrix tests; surfaced conflict/storage errors in `appendSecurityAudit`; extracted shared `Drawer` primitive + expanded `src/data/glossary.ts` (20 terms) + role-filtered `HelpDrawer` links/checks; removed `uppercase tracking-wider` from `ManualQuickDrawer`; reconciled `docs/DESIGN.md` and added `docs/SECURITY_THREAT_MODEL.md` | ✅ done |

## 3. Current state by layer (measured)

| Layer | Metric | Value | Assessment |
|---|---|---|---|
| Correctness | Engine properties tested (DR=CR, TB balance, GL-1300 parity, FEFO, TDS, net VAT, Annex 13, storage locks, HTTP sync API, device pairing/ops, WebAuthn PRF vault, plugin conformance & governance, dirty-collection tracking, bill-series partitioning, Annex 13 worker fallback, VOPR raw-journal oracle, closed-FY exhaustion, BigInt FX, print XSS/CSV fuzz) | 307 tests (56 files), all green | Strong |
| Hygiene | `console.log` / unjustified empty catch / `any` / `parseFloat` money | 0 / 0 / 0 / 0 | Enforced by ESLint (`kosh/require-catch-justification`) + design ratchet |
| i18n | `tx()` call sites · string keys | 906 · 173 | Bilingual by construction |
| Tests | Unit + integration + conformance + VOPR fuzz suites including `src/core/biometricVault.test.ts`, `src/core/plugins/conformance.test.ts`, `src/core/waveScale.test.ts`, `src/serverOps.test.ts`, and `src/serverSyncApi.test.ts` | 307 tests, all green | Full offline + sync HTTP coverage |
| Bundle | Largest JS chunk (`NODE_ENV=production`, `plugins-engine` split) | 257 KB (budget 300 KB) | Passes `npm run budget` (tightened 420 → 300 KB) |
| Weight | JS total · Worker · Fonts · Images · CSS (`NODE_ENV=production`) | 2362 KB · 20 KB · 238 KB · 0 KB · 102 KB | Passes `npm run budget` (2365 KB JS cap) |
| Dependencies | runtime / devDeps | 10 / 20 | Lean |
| CI | PR gate + Pages deploy (`lint`, `check:strict-core`, `check:strict`, `lint:eslint`, `design`, `health`, `check:docs`, `test`, `build`, `budget`) + E2E smoke (`.github/workflows/e2e.yml`) | aligned | Enforced |
| Structure | Largest non-test files (max cap `<= 995` LOC, `0` over 1,000) | `ScanModal.tsx` 989 · `harness.ts` 984 · `GatesDispatchView.tsx` 983 · `koshStore.ts` 980 · `App.tsx` 976 · `ReportsView.tsx` 975 · `InvoiceComposerModal.tsx` 963 · `purchasesAndParties.ts` 958 | Under 1,000 LOC cap |
| Primitives | UI primitive adoption (live via `npm run metrics`) | `Button` 470 · `TextField` 374 · `SelectField` 149 · `TextareaField` 19 · `StatusLabel` 105 | Raw forms: `<input>` 35 · `<select>` 4 · `<textarea>` 1 |
| Storage | IndexedDB `kosh_nepal_db` v6: checksummed envelope + atomic `last_good` + Web Lock + revision guard + dirty-collection selective sealing + `cbms_queue` store | split entity store + dual snapshot + IDB CBMS queue | Authoritative; full-ledger `localStorage` fallback retired |
| Docs | Runbooks, ADRs, checks | `SYNC_SERVER.md`, `CBMS_READINESS.md`, `DESIGN.md`, `RELEASE_CHECKLIST.md`, `DISASTER_RECOVERY.md`, `SECURITY_THREAT_MODEL.md`, `docs/adr/0001–0005`, `CHANGELOG.md`, `npm run check:docs` | Reconciled & automated |
last-generated: 2026-12-31

## 4. Risk register

| Risk | Severity | Trigger | Mitigation |
|---|---|---|---|
| localStorage 5MB quota wall on busy ledgers | **Low (retired)** | Legacy mirror cleared on IDB success; fallback removed | IndexedDB authoritative; failed IDB writes surface recovery export banner |
| Last-write-wins clobbering across two open tabs | **Low** | Owner + cashier same device | Per-workspace Web Lock (`navigator.locks`) + monotonic revision conflict check + BroadcastChannel re-sync |
| CBMS: payloads queued, never transmitted; no IRD certification | **Critical (commercial)** | Any customer audit | Start certification conversation now — longest lead-time item (`docs/CBMS_READINESS.md`) |
| Proprietary QR format drift | Medium | Kosh-to-Kosh adoption | Format is versioned (`KOSH-QR-V1`); `koshQr.ts` rejects unknown versions & enforces arithmetic parity |
| Tax-rule drift (slabs, TDS rates change each FY) | **High** | Every Ashadh | Rates versioned (`FY_2083_84_UNIFIED`); `verifyTaxRulePackVectors` checks worked examples |
| Sync token brute-force / ephemeral container storage | **Medium** | Optional self-hosted sync enabled | Per-IP rate limiting, strict envelope validation, atomic history snapshots, `docs/SYNC_SERVER.md` runbook |
| SW update trap: large re-download per release | Medium | Each deploy | Budget gate enforced (`largest chunk <= 420 KB`, `JS <= 1750 KB`, `Fonts <= 250 KB`) |
| Bus factor: single repo, no releases/changelog | Medium | Any maintainer gap | CHANGELOG + semver tags + reconciled engineering docs |

## 5. The deeper questions (challenges we must answer honestly)

1. **Can a ledger outgrow the browser?** Yes — one JSON blob hits the wall at ~2-3 years
   of a busy shop. The storage rewrite is not an optimization; it is a survival fix.
   Smarter decision: migrate to per-entity IndexedDB stores (or SQLite/WASM) behind the
   existing `koshStore` API so views never notice.
2. **Is "IRD-compliant" true today?** Only as data formats. Certification is the gate that
   turns claims into sales — it outranks every feature on this list commercially.
3. **Why would a shop switch from Tally?** Only if history moves with them. A Tally XML
   importer is worth more than five new features.
4. **What happens when the founder is unavailable?** CHANGELOG, semver, releases, and this
   canvas are the institutional memory. Cheap to maintain, fatal to lack.
5. **Is the QR format future-proof?** Versioned payload + strict parser that rejects
   unknown versions means v2 can ship without breaking v1 readers — the same discipline
   the ledger `version: 3` field already uses.

## 6. Roadmap (order = rationale)

| Phase | Scope | Why this order |
|---|---|---|
| **A. DataTable + ledger-first redesign** | Trial balance, journal book, party statements, VAT books: tables ≥768px, card ledgers below | Highest user visibility; kills horizontal scroll everywhere at once; the ledger is the hero of an accounting workspace |
| **B. Weight diet** | Lazy-load 9 views; replace 4.8MB jpgs with vector/WebP (<500KB); bundle budget in CI | Fastest measurable win; 3G install seconds, not minutes |
| **C. Modal migration** | 11 hand-rolled dialogs → `Modal` primitive | Fixes cramped headers, tiny ✕, no focus trap; pure subtraction |
| **D. ESLint + jsx-a11y sweep** | Flat config, a11y + hooks rules; fix findings | Mechanizes the discipline that is already a strength |
| **E. Storage RFC → implementation** | Per-entity stores, real migrations, tab policy | The last "never lose data" guarantee |
| **F. Tally importer** | Tally XML → Kosh ledger mapping + validation report | The commercial unlock |
| **G. CBMS certification track** | Live transmission, IRD field inspection readiness | The legal unlock — start conversations now, it has the longest lead time |

### 6.1 Phase gates (Definition of Done — a phase is not done because it compiles)

**`npm run verify` is the universal gate**: lint · eslint · design · check:docs · all test suites · build · bundle
budget. Every phase below must keep it green.

**Gate F — Tally importer** (merge only when all hold):

1. Fixture-driven: at least 3 real-shaped Tally XML exports (sales, purchase, journal
   voucher with ledger creation) committed under `src/core/tallyFixtures/` and parsed in
   node tests.
2. **Zero silent coercion**: an account in Tally with no Kosh mapping appears in a
   validation report as *unmapped* — the importer refuses the import or maps it to a
   Suspense account explicitly shown in the report; it never guesses a GL code.
3. Balance proof: imported vouchers satisfy DR=CR in the engine's own cent-integer path
   (`postManualJournal` in `src/core/fiscalClosingEngine.ts` would throw otherwise), and the day-one trial balance of the
   imported ledger equals Tally's own trial balance export, row by row, in a test.
4. Document numbering: imported bills do not collide with Kosh-issued FY sequences
   (`reconcileSeqByFy` runs over imported refs; never lowers a counter).
5. Round-trip: import → export JSON → re-import produces an identical ledger (idempotent).

**Gate G — CBMS certification track** (merge only when all hold):

1. Payload conformance: every invoice payload (offline queue + live) validates against an
   IRD-field checklist test — PAN, FY, invoice no, buyer PAN (when >10k), fiscal-year
   format, BS date format, amounts to paisa — no payload with a missing mandatory field
   is ever queued.
2. **Idempotent transmission**: a retried sync must never double-report an invoice —
   CBMS reference numbers are stored on the invoice and resend is keyed by them.
3. Offline queue: unsent payloads persist across restarts (survives the storage layer),
   with retry, and a manual-fallback path that prints the payload for portal entry.
4. Field-inspection rehearsal: a checklist document (what the IRD officer will ask to
   see — invoice sequence, QR on print, VAT breakdown, sync log) exists in `docs/` and
   each item links to the code or test that satisfies it.

## 7. Operating rules (per-PR Definition of Done)

1. `npm test` · `npm run lint` · `npm run build` green in CI — merge only on green.
2. Verified at 375px, 768px, 1280px.
3. Dialogs: focus-trapped, Esc-closable, bottom-sheet on mobile.
4. Money: parsed/validated once, displayed via `formatNpr` + `tabular-nums`.
5. Nepali: every user-facing string through `tx()`.
6. No new bundle weight above budget without discussion in this document.
7. One way to do a thing: primitives over hand-rolled patterns, always.
