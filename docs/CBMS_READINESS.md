# CBMS / IRD Field-Inspection Readiness (Gate G rehearsal)

> **Target Specification:** Nepal IRD Electronic Billing System (CBMS) payload conventions (`fiscal_year` dot/slash format, 9-digit PAN, dual endpoints `/api/bill` and `/api/billreturn`). Live network transmission awaits official IRD sandbox/production credentials and certification sign-off.

What an IRD officer asks to see when certifying a billing system, and exactly where
Kosh satisfies it. Rehearse this checklist before any certification conversation.

## 1. Invoice sequencing (no gaps, FY-scoped)

- **Requirement**: tax invoices carry sequential, per-fiscal-year numbers with no gaps
  or reuse, including after restore or data loss.
- **Where**: counters are reconciled from the highest issued document number and never
  lowered — `src/core/engine.test.ts` (restore/deletion regression), counter logic in
  `src/core/ird/auditAndSeq.ts` / `src/core/fiscalClosingEngine.ts` (`nextSeq`).
- **Rehearse**: create invoices, restore a backup, issue another invoice — the new
  number must be strictly greater than any previously issued one.

## 2. QR code on printed invoices

- **Requirement**: printed tax invoices carry the prescribed QR payload.
- **Where**: bill QR codec `src/core/koshQr.ts` (versioned `KOSH-QR-V1`, arithmetic
  consistency `T + V + E = G` enforced — truncation cannot silently change an amount),
  print views emit it; tests in `src/core/koshQr.test.ts` and `src/core/hardening.test.ts`
  (600-string fuzz + truncation sweep).

## 3. VAT breakdown per document

- **Requirement**: taxable sales, VAT, and exempt sales are separable per document and
  per return period.
- **Where**: `TaxInvoice` fields `taxableAmount` / `vatAmount` / `nonTaxableAmount`;
  VAT books in ReportsView; `buildCbmsPayload` (`src/core/ird/auditAndSeq.ts`) maps them to
  the CBMS fields `taxable_sales_vat`, `vat`, `tax_exempted_sales`.
- **Rehearse**: issue a mixed bill (taxable + exempt lines) and confirm the breakdown
  on the print, the VAT book, and the CBMS payload preview.

## 4. CBMS payload conformance (no malformed payload is ever sent)

- **Requirement**: PAN (9-digit), seller/buyer PAN, fiscal year (`2083.084` dot or slash format),
  BS date (`2083.02.01`), invoice number, finite amounts, integer-paisa exact sum
  `total_sales = taxable + vat + exempt` (plus excise cross-checks), buyer PAN mandatory above NPR 10,000.
- **Where**: `validateCbmsPayload` (`src/core/cbmsQueue.ts`) and `resolveCbmsEndpointUrl` (`src/core/cbmsQueue.ts`, `/api/bill` vs `/api/billreturn`); format helpers `formatFyForCbms` (`src/core/bikramSambat.ts`) and `formatBsForCbms` (`src/core/bikramSambat.ts`); payload builder `buildCbmsPayload` (`src/core/ird/auditAndSeq.ts`). Tests: `src/core/cbmsQueue.test.ts` Gate G.1–G.7.

## 5. Idempotent transmission (never double-report)

- **Requirement**: a retried sync must not report the same invoice twice.
- **Where**: the offline queue dedupes by `docType + docNo` (`enqueueCbmsDocument`,
  Gate G.2 test); acknowledgement ids are stored on the document
  (`cbmsAckId`, `cbmsSyncedAtIso`) via `applyCbmsAcks` in `src/core/ird/auditAndSeq.ts`;
  acked documents are never re-queued because `PENDING_SYNC` is the only enqueue source.

## 6. Offline queue surviving restarts

- **Requirement**: unsent payloads persist across restarts with retry and are visible
  to the operator.
- **Where**: pure queue logic in `src/core/cbmsQueue.ts` persisted in IndexedDB
  (`cbms_queue` store in `src/storage/koshStore.ts`, DB v6) scoped per `workspaceId` with
  one-way legacy `localStorage` migration. Corrupted storage loads empty instead of
  throwing; failed transmissions increment `attempts` and stay queued; items past
  `CBMS_MAX_ATTEMPTS` are held for manual fallback (Gate G.3/G.4 tests).
- **Honesty rule**: without a configured `cbmsApiUrl`, App keeps documents
  `PENDING_SYNC` and reports them as queued — it never fabricates a `SYNCED` status
  (`src/hooks/useSalesActions.ts` `handleSyncCbms`).

## 7. Manual fallback (portal entry when transmission is down)

- **Requirement**: the operator can always fulfil reporting manually.
- **Where**: `manualFallbackSheet` (`src/core/cbmsQueue.ts`) prints every queued
  document with portal-ready fields (Gate G.5 test).

## 8. Sync log (audit trail)

- **Requirement**: the officer asks when each bill was reported and by whom.
- **Where**: every acknowledgement batch writes a `SYNC_CBMS` audit entry (hash-chained,
  `verifyAuditChain`) with the ack ids in its payload snapshot; per-document
  `cbmsSyncedAtIso` is shown with the document.

## Failure-Mode Matrix

| Failure scenario | System behavior | Operator action |
|---|---|---|
| No `cbmsApiUrl` configured | Documents stay `PENDING_SYNC` in IndexedDB queue | Configure sandbox/prod URL once certified, or use Manual Fallback Sheet |
| Network offline / timeout | `attempts` incremented, `lastError` recorded, status remains `PENDING_SYNC` | Retry when connectivity returns |
| Max retries exceeded (`CBMS_MAX_ATTEMPTS`) | Item held out of auto-retry loop and surfaced for manual entry | Submit via IRD portal using `manualFallbackSheet` |
| Duplicate retry of same bill | Deduped by `docType + docNo`; acked docs skipped | No action needed |
| Invalid PAN / sum mismatch | Rejected by `validateCbmsPayload` before enqueue | Correct bill data before re-issuing / filing |

## Rehearsal Sign-Off Log

| Date | Reviewer | Sandbox URL / Ref | Gates G.1–G.7 | Result / Notes |
|---|---|---|---|---|
| _TBD_ | _TBD_ | _Awaiting IRD sandbox credentials_ | _Pending_ | _Fill during certification rehearsal_ |

## Certification conversation — lead items

1. Ask CBMS/IRD for the current API contract and sandbox credentials; wire them into
   `CompanyProfile.cbmsApiUrl` / `cbmsToken` (fields already exist; no engine change).
2. Rehearse this checklist end-to-end on the demo ledger and complete the sign-off row above.
3. Record the certification reference in `CompanyProfile.irdAuthorizationRef`.
