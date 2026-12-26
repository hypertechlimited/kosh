# RFC: Kosh Storage — Durability, Migration, Recovery (Phase E)

Status: **Implemented (superseded note: full-ledger `localStorage` fallback retired)** · Scope: `src/storage/` · See also: `docs/adr/0003-indexeddb-split-envelope.md`

> **Update after initial RFC:** IndexedDB (`kosh_nepal_db`, v6) is now the sole authoritative ledger store, including split `entities`, checksummed `ledger_envelope_v1` / `last_good` snapshots, rotating `snapshots`, and the `cbms_queue` store. Per-workspace Web Locks (`navigator.locks`) and monotonic revision checks guard multi-tab writes. The 5 MB `localStorage` full-ledger fallback write described below has been retired to prevent silent truncation; failed IndexedDB writes surface a recovery export prompt instead.

## 1. Problem & evidence

The ledger originally lived as **one object in one IndexedDB record** (`ledger` store,
`primary_ledger_v3` key) plus a localStorage mirror written first on every save.

Measured failure modes:

| # | Failure | Consequence |
|---|---|---|
| 1 | Crash / quota error mid-write of the single record | Whole ledger unreadable; app silently falls through to **seed data** (`loadKoshState` catch → `createInitialKoshState`) — books appear empty |
| 2 | Silent corruption (bit rot, bad extension write) | No integrity check anywhere; `hydrateCompatibleState` masks missing fields, corruption surfaces later as wrong balances |
| 3 | Two tabs post concurrently | Last writer wins; one transaction vanishes without any notice |
| 4 | No migration chain | `version: 3` is asserted, not reached — an old-state restore just gets `version` overwritten; untested |
| 5 | localStorage mirror written *before* IDB | A failed IDB write leaves the mirror ahead of the durable record; on next load IDB wins and the newest transaction is absent |

## 2. Constraints (must stay true)

1. A Nepali shopkeeper's books must never be losable by a software bug.
2. Offline-first; no server, no sync.
3. The export/restore JSON file format (full `KoshLedgerState`) stays compatible.
4. Zero new runtime dependencies.
5. Pure/testable storage logic must run under `tsx --test` in Node (no IndexedDB there).

## 3. Options considered

| Option | Verdict |
|---|---|
| A. Per-entity stores only | Better write granularity, but recovery from partial multi-store corruption is complex, and atomicity spans 15 stores |
| B. Append-only event log | Accounting-grade auditability, but a full rewrite of the engine's state handling — out of phase budget, revisit as v4 |
| **C. Enveloped dual snapshot (chosen)** | Checksummed envelope + atomic last-known-good copy, same transaction — kills failure modes 1, 2, 5 with minimal surface; migrations + BroadcastChannel close 3 and 4 |

## 4. Chosen design

### 4.1 Envelope & integrity
The record value becomes:

```ts
interface StoredEnvelope {
  schemaVersion: number;      // ledger version written (3)
  savedAt: string;            // ISO timestamp
  tabId: string;              // random per-tab id, for cross-tab echo suppression
  checksum: string;           // hex SHA-256 of stableStringify(state)
  state: KoshLedgerState;
}
```

`checksum` is computed with `crypto.subtle.digest('SHA-256', …)` (available in browsers and
Node ≥ 16). A record whose checksum does not verify is treated as **corrupt**, never loaded.

### 4.2 Atomic last-known-good
On every save, **one readwrite transaction** does:
1. read current envelope → copy it to the `last_good` key,
2. put the new envelope at the `current` key.

IndexedDB transaction semantics make this all-or-nothing. On load:
`current` (checksum ok) → `last_good` (checksum ok) → localStorage mirror → seed, and a
`recovered: true` flag travels with the result so the UI can warn the user instead of
pretending nothing happened.

### 4.3 Migration chain
Pure function `migrateState(raw): { state, migrationsApplied: string[] }` runs
`v1 → v2 → v3` steps before `hydrateCompatibleState`:

- `v1→v2`: legacy states lacking quotation/credit-note/debit-note arrays get them as `[]`;
  counters reconciled from document references.
- `v2→v3`: adds fixed assets, payroll records, bank recon entries, closed fiscal years;
  reconciles all `next*SeqByFy` counters from issued document numbers (never lowers).
- A state with no/unknown `version` is treated as v1 (conservative).

Every step is a pure function with a **fixture test**: old-shape state in, assert no
document lost, counters ≥ source, version reached.

### 4.4 Tab policy
`BroadcastChannel('kosh_state')`: after a successful save the tab broadcasts
`{ savedAt, tabId }`. Other tabs re-read IDB and adopt the fresh state. Echoes from the
writer's own `tabId` are ignored. Chosen over a single-writer lock: a shop with two tabs
is normal (front counter + office), and both should work — with last-write-wins **plus a
live re-sync** the vanishing-transaction window shrinks to simultaneous (sub-second)
posts, and every save is also mirrored to localStorage for manual recovery.

### 4.5 Backend fallback ordering (fixes failure mode 5)
Order flips: **IDB is authoritative and written first**; localStorage mirror is written
after a successful IDB put. If IDB fails, localStorage is still attempted as a degraded
backend, and `SaveStateResult` gains `degraded: true` so the UI can warn.

## 5. Failure modes & rollback

- New envelope unreadable by an *older* app version → old code sees an object without
  `invoices` and falls back to seed. Acceptable: the export file remains the recovery
  path, and `state` inside the envelope is the same v3 shape as before.
- Rollback of this phase = revert commit; the old code ignores envelope keys it does not
  know? No — it reads `primary_ledger_v3` expecting a bare state. Therefore the envelope
  is written under a **new key** (`ledger_envelope_v1`), and the legacy record is kept in
  sync for one release, so reverting code still finds the legacy record.

## 6. Verification (Definition of Done)

1. `src/storage/store.test.ts`: checksum round-trip + tamper rejection; migration
   fixtures v1→v3 with no document loss; counter reconciliation never lowers; backup
   overdue edge cases. All green in CI.
2. Load fallback chain unit-tested via injected sources (pure resolver function).
3. Existing 28 engine tests untouched and green; tsc, ESLint, build, bundle budget green.
