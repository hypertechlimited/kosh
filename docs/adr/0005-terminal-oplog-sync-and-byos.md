# ADR 0005: Terminal-Partitioned Op-Log Sync, BYOS Archives, and Signed Declarative Packs

- **Status:** Proposed (Op-Log Sync) / Accepted (BYOS Archives & Signed Declarative Packs)
- **Scope:** `server.ts`, `src/core/fyArchive.ts`, `src/core/plugins/signedPacks.ts`, `src/core/plugins/ruleSandbox.ts`, `src/core/plugins/harness.ts`

## Context

Kosh currently uses optional whole-snapshot client-encrypted sync (`docs/adr/0004-client-encrypted-sync.md`) with `expectedRevision` optimistic concurrency (`409 Conflict`). This works cleanly for single-counter and backup/restore workflows, and stays intact in this milestone.

As multi-terminal retail counters and external CA handoffs grow, three architectural needs emerge:
1. Merging concurrent sales from multiple billing counters without whole-snapshot overwrite conflicts.
2. Exporting compact, secret-free, encrypted single-fiscal-year archives for Bring-Your-Own-Storage (USB, S3/R2, Drive) and CA statutory retention.
3. Allowing community/vertical extensions (validators, print footers, bank parsers) without introducing third-party runtime dependencies or blowing the `1750 KB` JS bundle budget.

## Decisions

### 1. Keep Snapshot Sync Today; Target Terminal-Partitioned Append-Only Op-Log Next
- Current snapshot sync (`server.ts`) remains unchanged for this release to preserve stability.
- Future multi-terminal sync will append **encrypted, terminal-partitioned operations** keyed by `(workspaceId, terminalId, seq)` instead of overwriting full workspace blobs:
  - Each terminal retains its own contiguous IRD invoice prefix (`T1-INV-2083/84-0001`, `T2-INV-2083/84-0001`), preventing numbering collisions offline.
  - Because double-entry journals, invoices, and credit notes are append-only, merging remote terminal streams is deterministic and replay-verifiable without CRDT complexity on money math.
  - Future server auth will replace a single shared Bearer token with per-device revocable tokens and optional asymmetric read-only key wrapping for external CAs.

### 2. BYOS Encrypted Fiscal-Year Archives (Accepted & Implemented)
- `src/core/fyArchive.ts` implements `buildFiscalYearArchivePayload`, `encryptFiscalYearArchive`, and `verifyAndDecryptFiscalYearArchive`.
- Archives **reuse** `encryptBackupPayload`, `decryptBackupPayload`, and `redactSensitiveLedgerFields` from `src/core/security.ts` (AES-256-GCM + PBKDF2-SHA256) and strip `cbmsToken` automatically.
- Each `KOSH_FY_ARCHIVE` v1 envelope attaches a `payloadSha256` hash checked in constant time on decryption to detect envelope tampering or wrong passphrases.

### 3. Zero-Dependency Signed Declarative Packs Over Bundled QuickJS-Wasm (Accepted & Implemented)
- Total JS bundle headroom is tight (~64 KB under the `1750 KB` ceiling), and Kosh enforces **zero new runtime dependencies**.
- `src/core/plugins/signedPacks.ts` implements `KOSH_PLUGIN_PACK` v1 envelopes using **native WebCrypto Ed25519** (`generatePublisherKeyPair`, `signPluginPack`, `verifyPluginPack`) over deterministic canonical JSON (`canonicalJsonStringify`), with graceful fallback (`UNSUPPORTED_RUNTIME`) on older browsers.
- Unknown Ed25519 keys remain classified as `CUSTOM_UNVERIFIED` until explicitly pinned in `DEFAULT_TRUSTED_PUBLISHER_KEYS` (never auto-trusted).
- `src/core/plugins/ruleSandbox.ts` evaluates declarative `INVOICE_VALIDATOR` rules inside an isolated Blob Web Worker (zero DOM, zero IndexedDB, zero `eval`, 2-second timeout) with exact source parity via `.toString()`.
- Arbitrary sandboxed JavaScript (e.g., lazy-loaded QuickJS-Wasm) remains a **deferred future opt-in** loaded out-of-band only if real partner extensions outgrow declarative rules.

## Consequences

- **Positive:** Zero new npm dependencies, full offline safety, cryptographic tamper detection on community packs and FY archives, and a clear path to conflict-free multi-terminal IRD sync.
- **Trade-off:** True multi-terminal concurrent sync stays deferred until the op-log server protocol and per-device revocation UI are scheduled.
