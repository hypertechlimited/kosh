# ADR 0003: Authoritative IndexedDB Split Store & Retired 5 MB Mirror

- **Status:** Accepted (supersedes the fallback mirror clause in `docs/STORAGE_RFC.md`)
- **Scope:** `src/storage/koshStore.ts`, `src/core/cbmsQueue.ts`

## Context

Writing a full ledger backup into `localStorage` risks hitting the ~5 MB browser quota, causing silent loss of recent writes or split-brain recovery where a stale mirror disagrees with IndexedDB. Concurrent tabs on the same counter device can also overwrite one another silently.

## Decision

1. **IndexedDB (`kosh_nepal_db`, version 6)** is the sole authoritative store for ledgers, split entity records (`entities`), rotating snapshots (`snapshots`), and the offline CBMS queue (`cbms_queue`).
2. Each write wraps state in a SHA-256 checksummed envelope and atomically rotates the previous envelope into `last_good` within the same `readwrite` transaction.
3. Multi-tab writes are serialized via `withWorkspaceLock` (`navigator.locks` with in-process fallback) and protected by `checkRevisionConflict`, followed by `BroadcastChannel` refresh notifications.
4. Full-ledger `localStorage` fallback writes are **retired**. If IndexedDB is unavailable or fails, `saveKoshState` returns `{ ok: false, backend: 'none', mirrorSkipped: true }` so the UI warns the user to export an emergency JSON backup immediately.
5. `localStorage` holds only tiny configuration preferences (theme, active workspace ID, PIN config, sync URL metadata).

## Consequences

- **Positive:** No silent 5 MB truncation, tamper/corruption detection on read, safe two-tab operation, and honest failure reporting.
- **Trade-off:** Environments with IndexedDB disabled (e.g. strict ephemeral private windows) cannot persist ledgers across reloads and must export JSON backups manually.
