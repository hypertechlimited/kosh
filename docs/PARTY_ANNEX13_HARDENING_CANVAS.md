# Party, Annex 13 & Ledger Hardening Canvas

> Companion to `docs/ENGINEERING_CANVAS.md`. This document answers three feature questions with
> code evidence: **Annex 13 (अनुसूची १३)**, **Print Party Confirmation**, and **Ledger opening /
> closing balance** — then orders the fixes by risk. Every claim cites file:line and, where
> possible, a reproduced result. Baseline: `acbfd58`, 60/60 tests green, `tsc --noEmit` clean.

## 1. Scope and method

- Reviewed `src/core/doubleEntry.ts`, `src/core/fiscalClosingEngine.ts`, `src/core/irdEngine.ts`,
  `src/core/seedData.ts`, `src/components/ReportsView.tsx`, `src/components/UdharoView.tsx`.
- Researched the IRD Nepal Annex 13 format (party PAN, registered name, opening balance, taxable /
  exempt purchases & sales, VAT, closing balance, Dr/Cr balance type) and standard audit
  confirmation practice (positive vs. blank confirmation, sent/reply/exception tracking).
- Ran the existing suite for a green baseline and reproduced one defect live (see §4).

## 2. Feature gap analysis

### A. Annex 13 report (`buildAnnex13Summary`)

| ID | Sev | Gap | Evidence | Why it matters |
|----|-----|-----|----------|----------------|
| A1 | **High** | No fiscal-year filter: the report aggregates **all fiscal years**, but the exported CSV is named with the current FY | `doubleEntry.ts:907` (no FY parameter); `ReportsView.tsx:212-222` passes unfiltered arrays; download name at `ReportsView.tsx:389` | A file named `kosh-annex13-2083-84.csv` can contain other years' parties — a filing-integrity risk |
| A2 | **High** | No opening balance, closing balance, or Dr/Cr balance-type columns | `Annex13Row` at `doubleEntry.ts:896-906` has only taxable/exempt/VAT/total/txCount | The IRD schedule and party confirmations need opening + closing balances per party |
| A3 | **High** | Party identity is keyed by `PAN \|\| name`; one party can split into duplicate rows, and credit/debit notes are **silently dropped** when the key doesn't match an existing row (`if (row)`) | `doubleEntry.ts:916`, `:936-938`, `:947`, `:970-972` | Duplicate party rows and overstated totals are classic IRD mismatch triggers; a credit note whose PAN/name differs from its invoice vanishes from the schedule |
| A4 | Medium | No PAN / data-quality validation report (9-digit PAN, missing PAN, name mismatches) | Annex 13 path has no validation; compare `cbmsQueue` which enforces a field checklist | Errors are only discovered at the IRD portal, not before filing |
| A5 | Medium | No goods vs. services split of purchases/sales | `Annex13Row` has a single `taxableSalesOrPurchase` column | IRD reporting distinguishes goods and services |
| A6 | Medium | No reconciliation of Annex 13 totals against the VAT Maskebari / sales & purchase VAT books | Maskebari computed separately (`doubleEntry.ts:822+`); nothing cross-checks totals | The #1 real-world mismatch is Annex 13 ≠ VAT return totals |
| A7 | Low | "Exceeds 1L" threshold uses signed `totalAmount` | `ReportsView.tsx:352-356` | A net-credit party (negative total) is never flagged; use absolute value and define the threshold basis |
| A8 | Low | CSV export only; no IRD-layout export, no print-ready Annex 13 statement, no CA-certification note | `ReportsView.tsx:352-357` | Accountants currently re-key into the IRD/Excel format |

### B. Print Party Confirmation (party statement in UdharoView)

| ID | Sev | Gap | Evidence | Why it matters |
|----|-----|-----|----------|----------------|
| B1 | **High** | Printed party statement has a per-row running balance but **no opening balance row and no closing balance total** | `UdharoView.tsx:1411-1458` (table ends at running balance; Print button at `:1467`) | Your requirement "ledger must show opening and closing balance" is not met on the document you print for a party |
| B2 | **High** | Party statement and party balances are computed from **documents only** and ignore journal lines carrying `partyId` (manual journals support `partyId`) | `computePartyStatement` at `doubleEntry.ts:639-743` (`let running = 0` at `:729`); `postManualJournal` accepts `partyId` at `fiscalClosingEngine.ts:28-31` | The printed party statement can diverge from the GL khata for the same party; there is no reconciliation between the two sources of truth |
| B3 | **High** | No party opening balances: the seed opening voucher (`OP-2083/84-0001`) has no party/receivable lines, and no flow brings brought-forward dues into statements or Annex 13 | `seedData.ts:236-260` | A business migrating from Tally/paper cannot show opening party dues — blocking both B1 and A2 |
| B4 | Medium | No confirmation workflow: no positive/blank confirmation mode, no confirmation wording, no signature/seal block, no sent/replied/exception tracking, no bulk generation | Statement modal is a one-off `window.print()` (`UdharoView.tsx:1460-1474`) | Confirmation letters are audit evidence only when dispatch and responses are tracked |
| B5 | Medium | Credit/debit note impact silently becomes 0 when the original document is not found | `doubleEntry.ts:665-666` (`orig?.paymentMode`), `:704-705` | Orphaned notes distort party balances without any warning |
| B6 | Low | `computePartyBalances` defaults `lastActivityBs` to a hardcoded `'2083-04-01'` | `doubleEntry.ts:463` | "Last activity" is wrong for parties with no activity or in other fiscal years |

### C. Ledger opening & closing balance

| ID | Sev | Gap | Evidence | Why it matters |
|----|-----|-----|----------|----------------|
| C1 | **High** | `computeAccountLedger` has no `openingBalance`; the running balance starts at 0 **even when filtered by fiscal year**, so a FY-scoped khata shows period movement, not true opening + closing | `doubleEntry.ts:758-815` (`let runningCents = 0` at `:776`); consumed at `ReportsView.tsx:234-246` | Closing balance of a FY-filtered ledger ≠ book balance whenever earlier years exist |
| C2 | Medium | Fiscal-close audit log claims opening balances were "rolled into" the next FY, but **no opening-balance vouchers are created** — balances are simply cumulative across years | `fiscalClosingEngine.ts:322` vs. `closeFiscalYearAndRollover` (only P&L closing lines are posted) | The audit trail asserts something the books do not do; auditors will catch this |
| C3 | Medium | GL khata UI shows totals Dr/Cr but no explicit opening/closing balance lines or Dr/Cr label on the closing figure | `ReportsView.tsx:1452-1500` | Same user requirement as B1, on the GL side |
| C4 | Low | Three separate party-balance computations exist (`computePartyBalances`, `computePartyStatement`, GL `computeAccountLedger`) with no parity guarantee | `doubleEntry.ts:452`, `:639`, `:758` | Drift between them is invisible until a party disputes a statement |

## 3. Cross-cutting hardening gap

- **D1 — Manual journal silently coerces invalid money (reproduced, see §4).**
  `fiscalClosingEngine.ts:57-58` uses `Math.max(0, Number(x) || 0)`: `NaN`/`Infinity` become `0`
  and negatives are clamped, instead of using the existing `assertFiniteAmount` firewall
  (`doubleEntry.ts:113`) that every other engine entry point uses. This contradicts
  `ENGINEERING_CANVAS.md` finding #17 ("firewall at every engine entry point").

## 4. Reproduction evidence (D1)

Executed against baseline `acbfd58` with `createInitialKoshState()`:

```
NaN debit line   => POSTED despite NaN. Lines: [{"a":"1020","d":100,"c":0},{"a":"3010","d":0,"c":100}]
                   (the NaN debit line was silently dropped; a different voucher was posted)
negative debit   => POSTED despite negative. Lines: [{"a":"1010","d":0,"c":100},{"a":"1020","d":100,"c":0}]
                   (-5000 clamped to 0 while the credit side survived)
```

A hardened engine must reject both with a named error and never post a transformed voucher.

**Fixed in Phase 1:** `postManualJournal` now validates with `assertFiniteAmount` and rejects
negatives. The same reproduction now returns `Debit for account 1010 must be a finite number (got NaN).`
and `Line for account 1010 cannot have a negative amount.` — covered by the adversarial test in
`src/core/hardening.test.ts`.

## 5. Hardening roadmap (ordered by risk)

### Phase 1 — Correctness (P0) — ✅ implemented

1. **D1 fix** ✅ `fiscalClosingEngine.ts` validates every manual journal line with
   `assertFiniteAmount` and rejects negatives; adversarial tests cover NaN, ±Infinity, negative,
   and non-numeric input, and prove no voucher posts from coerced input.
2. **A1 fix** ✅ `buildAnnex13Summary` accepts an optional `fiscalYear` scope; ReportsView has an
   Annex 13 FY selector (default: current FY, plus an explicit "All Fiscal Years" option), the CSV
   download name reflects the actual aggregated period, and the offline compliance answers now
   aggregate the FY they label. Tests prove other FYs are excluded and that per-FY Annex 13 totals
   reconcile with the VAT Maskebari (taxable / exempt / VAT, customers and suppliers).
3. **B1/C1/C3 fix** ✅ `computeAccountLedger` returns `openingBalance` (brought forward from prior
   entries when a FY filter is active) and running balances now include it; the GL khata modal
   prints Opening and Closing Balance with Dr/Cr. `computePartyStatement` returns
   `{ rows, openingBalance, closingBalance }` and the printable party statement renders an Opening
   Balance (Brought Forward) row and a Closing Balance total row with Dr/Cr. Tests prove
   `closing = opening + Σ Dr − Σ Cr` and `next FY opening = prior FY closing`.
4. **C2 fix** ✅ the FY-close audit log now states that balances *carry forward cumulatively* and
   that no separate opening vouchers are posted (posting real opening vouchers would double-count
   the cumulative ledger); a test asserts the wording and that no OPENING vouchers are fabricated.

Phase 1 verification: 66/66 tests pass, `tsc --noEmit`, ESLint, production build, and bundle budget
all green.

### Phase 2 — One source of truth for party balances (P0/P1) — ✅ implemented

**Design decision (canvas §6.2):** the GL is the single source of truth. Every document posting
already writes `partyId` on its party-account line — invoices Dr **1100** (Udharo) / Cr **2010**
(payable purchases), credit notes Cr 1100, debit notes Dr 2010 (net of reversed TDS), settlements
Cr 1100 / Dr 2010 — so deriving party balances from GL lines reproduces the document-based
figures exactly while adding manual/opening journals for free. No data migration needed.

5. ✅ `computePartyBalances(parties, journalEntries)` and `computePartyStatement` now both read
   GL journal lines with `partyId` on party accounts `1100` (receivable) / `2010` (payable);
   delta = debit − credit on either account. This resolves **B2** (statement vs GL divergence),
   **C4** (three competing balance computations), and **B5** (orphan-note silent zeros — the
   document-level delta paths no longer exist). Lines on non-party accounts (e.g. cash sales
   Dr 1010 with `partyId`) are excluded, so cash transactions never inflate party balances.
6. ✅ **B3 fix**: `OPENING`-sourced party lines become the statement's Opening Balance (Brought
   Forward) row; other journals appear as rows. The manual journal form now offers a party
   selector on lines using 1100/2010, so opening dues can be posted with `partyId` and flow into
   statements and balances. **B6 fix**: the hardcoded `lastActivityBs = '2083-04-01'` default is
   gone; empty activity renders `—`.

Parity is enforced by tests: for every party, statement closing = receivable − payable, and
`closing = opening + Σ Dr − Σ Cr`. Phase 2 verification: **69/69 tests pass**, full `verify`
green. Remaining follow-up (not in Phase 2 scope): the Tally importer does not yet set `partyId`
or map closing-balance ledgers to parties — imported opening party dues need a party-mapping
step before they appear in statements.

### Phase 3 — IRD readiness (P1)
7. **A3 fix**: stable party keying by `partyId`; orphan credit/debit notes produce an explicit
   exception list, never silent drops. **A4**: Annex 13 data-quality report (missing/invalid PAN,
   duplicate names). **A5**: goods/services split. **A6**: Annex 13 ↔ Maskebari reconciliation
   totals with a difference report. **A8**: IRD-layout Excel/CSV export.

### Phase 4 — Confirmation workflow (P1/P2)
8. **B4 fix**: confirmation letter template (party PAN, opening balance, period movements,
   closing balance with Dr/Cr, signature & seal block), positive vs. blank mode, bulk PDF/print,
   and a tracked status model (`DRAFT → SENT → CONFIRMED / DIFFERENCE`) written to the audit log.

### Phase 5 — Tests that prove the invariants (gate every phase)
- Property test: for every party and GL account, `closing = opening + Σ debit − Σ credit`.
- Annex 13 per-FY totals equal Maskebari net taxable/VAT totals (±0.01).
- Party statement closing = `computePartyBalances` for every party in seed + Tally-import fixtures.
- FY rollover: next FY opening = prior FY closing for every account.
- Fuzz `postManualJournal` inputs: no coercion, no throw outside named validation errors.

## 6. Questions for the owner

1. Is the official IRD Annex 13 Excel layout available (column order, thresholds, FY conventions)?
   A8/A5 should match it exactly before we build the export.
2. ~~Should party balances live in the GL only (journals with `partyId` are the single source), or do
   document-level Udharo records remain authoritative?~~ **Answered: GL only** — implemented in
   Phase 2; document-level Udharo records remain the source for aging buckets (FIFO open amounts),
   which is a separate report.
3. Do you want Phase 1 implemented next (D1 + A1 + opening/closing balances), or should this canvas
   be reviewed first?
