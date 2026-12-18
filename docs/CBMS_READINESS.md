# CBMS / IRD Field-Inspection Readiness (Gate G rehearsal)

What an IRD officer asks to see when certifying a billing system, and exactly where
Kosh satisfies it. Rehearse this checklist before any certification conversation.

## 1. Invoice sequencing (no gaps, FY-scoped)

- **Requirement**: tax invoices carry sequential, per-fiscal-year numbers with no gaps
  or reuse, including after restore or data loss.
- **Where**: counters are reconciled from the highest issued document number and never
  lowered — `src/core/engine.test.ts` (restore/deletion regression), counter logic in
  `src/core/irdEngine.ts` / `src/core/fiscalClosingEngine.ts` (`nextSeq`).
- **Rehearse**: create invoices, restore a backup, issue another invoice — the new
  number must be strictly greater than any previously issued one.

## 2. QR code on printed invoices

- **Requirement**: printed tax invoices carry the prescribed QR payload.
- **Where**: bill QR codec `src/core/qrCodec.ts` (versioned `KOSH-QR-V1`, arithmetic
  consistency `T + V + E = G` enforced — truncation cannot silently change an amount),
  print views emit it; tests in `src/core/hardening.test.ts` (600-string fuzz +
  truncation sweep).

## 3. VAT breakdown per document

- **Requirement**: taxable sales, VAT, and exempt sales are separable per document and
  per return period.
- **Where**: `TaxInvoice` fields `taxableAmount` / `vatAmount` / `nonTaxableAmount`;
  VAT books in ReportsView; `buildCbmsPayload` (`src/core/irdEngine.ts`) maps them to
  the CBMS fields `taxable_sales_vat`, `vat`, `tax_exempted_sales`.
- **Rehearse**: issue a mixed bill (taxable + exempt lines) and confirm the breakdown
  on the print, the VAT book, and the CBMS payload preview.

## 4. CBMS payload conformance (no malformed payload is ever sent)

- **Requirement**: PAN (9-digit), seller/buyer PAN, fiscal year (`2083.084`), BS date
  (`2083.02.01`), invoice number, finite amounts, `total_sales = taxable + vat +
  exempt (±0.01)`, buyer PAN mandatory above NPR 10,000.
- **Where**: `validateCbmsPayload` in `src/core/cbmsQueue.ts`; format helpers
  `formatFyForCbms` / `formatBsForCbms` in `src/core/bikramSambat.ts`; payload builder
  `buildCbmsPayload` in `src/core/irdEngine.ts`. Tests: `src/core/cbmsQueue.test.ts`
  Gate G.1.

## 5. Idempotent transmission (never double-report)

- **Requirement**: a retried sync must not report the same invoice twice.
- **Where**: the offline queue dedupes by `docType + docNo` (`enqueueCbmsDocument`,
  Gate G.2 test); acknowledgement ids are stored on the document
  (`cbmsAckId`, `cbmsSyncedAtIso`) via `applyCbmsAcks` in `src/core/irdEngine.ts`;
  acked documents are never re-queued because `PENDING_SYNC` is the only enqueue source.

## 6. Offline queue surviving restarts

- **Requirement**: unsent payloads persist across restarts with retry and are visible
  to the operator.
- **Where**: `loadCbmsQueue` / `saveCbmsQueue` / `transmitCbmsQueue` in
  `src/core/cbmsQueue.ts` — localStorage-persisted (`kosh_cbms_queue_v1`), corrupted
  storage loads empty instead of throwing, failed transmissions increment `attempts`
  and stay queued, items past `CBMS_MAX_ATTEMPTS` are held for manual fallback
  (Gate G.3/G.4 tests).
- **Honesty rule**: without a configured `cbmsApiUrl`, App keeps documents
  `PENDING_SYNC` and reports them as queued — it never fabricates a `SYNCED` status
  (`src/App.tsx` `handleSyncCbms`).

## 7. Manual fallback (portal entry when transmission is down)

- **Requirement**: the operator can always fulfil reporting manually.
- **Where**: `manualFallbackSheet` (`src/core/cbmsQueue.ts`) prints every queued
  document with portal-ready fields (Gate G.5 test).

## 8. Sync log (audit trail)

- **Requirement**: the officer asks when each bill was reported and by whom.
- **Where**: every acknowledgement batch writes a `SYNC_CBMS` audit entry (hash-chained,
  `verifyAuditChain`) with the ack ids in its payload snapshot; per-document
  `cbmsSyncedAtIso` is shown with the document.

## Certification conversation — lead items

1. Ask CBMS/IRD for the current API contract and sandbox credentials; wire them into
   `CompanyProfile.cbmsApiUrl` / `cbmsToken` (fields already exist; no engine change).
2. Rehearse this checklist end-to-end on the demo ledger.
3. Record the certification reference in `CompanyProfile.irdAuthorizationRef`.
