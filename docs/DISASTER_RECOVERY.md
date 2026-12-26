# Disaster Recovery Runbook

Kosh prioritizes book recoverability above every other property. Use the matching playbook below when something goes wrong.

## 1. IndexedDB Unavailable or Write Failure Banner

**Symptom:** App shows a storage warning stating IndexedDB could not save your latest changes.
1. Do **not** reload or close the browser tab before exporting.
2. Immediately export a full backup JSON from Settings -> Sync & Vault (or Quick Actions / backup prompt).
3. Check browser storage quota and free disk space, or exit private/incognito browsing mode.
4. Once storage works normally, import the exported JSON backup and verify Trial Balance parity.

## 2. Corrupted Primary Snapshot

**Symptom:** Warning banner indicates Kosh recovered from a backup snapshot.
- On load, Kosh verifies SHA-256 checksums in order: `ledger_envelope_v1` -> `last_good` -> legacy record.
- If `last_good` loaded cleanly, inspect the latest 1–3 invoices/vouchers to confirm nothing issued right before the crash is missing, then export a fresh JSON backup immediately.

## 3. Two-Tab Conflict (`409` / Stale Revision)

**Symptom:** Owner and cashier tabs posted simultaneously and one save detects a newer revision.
1. Wait for the `BroadcastChannel` refresh or reload the stale tab to load the authoritative ledger.
2. Re-enter only the unsaved draft entry after confirming it is not already in Recent Invoices / Journal Book.
3. Verify invoice sequence numbers remain contiguous and no voucher duplicated.

## 4. Lost Sync Server Passphrase

**Symptom:** Client cannot decrypt remote snapshot pulled from `server.ts`.
- **Expected behavior:** The server stores only AES-256-GCM ciphertext (`docs/adr/0004-client-encrypted-sync.md`). Nobody — including the server operator — can decrypt remote envelopes without the passphrase.
- **Recovery:** Export the plaintext ledger from any device that still holds it locally in IndexedDB, choose a new passphrase, and push a fresh encrypted snapshot to the server (or rotate to a new workspace ID).

## 5. Rolling Back a Bad Sync Push

When `server.ts` receives a valid `PUT`, it archives the prior ciphertext envelope under `history/<revision>.json`.
1. List revisions with `GET /api/sync/<workspaceId>/history` (with Bearer token).
2. Inspect and fetch a prior envelope via `GET /api/sync/<workspaceId>/history/<revision>`.
3. Restore locally after decryption, verify Trial Balance parity and audit hash chain, and push a new monotonic revision (never manually overwrite metadata files to move revisions backwards).

## 6. Annual Fiscal Year Archive

At each Ashadh fiscal year-end:
1. Run Month-End Close checklist and verify Trial Balance balanced (`DR = CR`).
2. Close the fiscal year so the governing `TaxRulePack` is pinned inside `ClosedFiscalYearRecord`.
3. Export **both**: full workspace JSON backup + multi-sheet Excel filing pack (`.xls`).
4. Store copies in at least two separate physical/offline locations (e.g., encrypted USB drive + owner's secondary machine) per IRD retention rules.
