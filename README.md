# Kosh — IRD Nepal Offline-First Accounting & Automation PWA

Kosh is a 100% free, zero-AI, offline-first double-entry accounting, IRD-format 13% VAT e-billing (CBMS live transmission pending IRD sandbox certification), Bikram Sambat ledger, inventory (FEFO + weighted average cost), Udharo khata, TDS, Schedule 2 depreciation, and payroll automation workspace built for Nepali businesses.

## Key Capabilities

- **IRD 13% VAT Billing & Credit Notes**: Sequential fiscal-year invoices (`INV-YYYY/YY-NNNN`), thermal 80mm printing (`ORIGINAL TAX INVOICE` / `COPY OF ORIGINAL`), partial & full Credit Notes, offline CBMS queue (persisted in IndexedDB), validation firewall, and portal-ready Manual Fallback Sheet.
- **Multi-Company & Branch Workspaces**: Run unlimited isolated business or branch books locally in IndexedDB—each with independent PAN/VAT, FY counters, audit chain, and rotating backup snapshots.
- **Automation & Compliance Hub (Zero AI, 100% Offline)**: Live deterministic audit checks with one-click actions, recurring bills & auto-scheduled vouchers (rent, utilities, retainers, journals), automatic bank/eSewa/Fonepay/ConnectIPS CSV reconciliation with MDR fee splits, low-stock supplier reorder drafts, FEFO expiry write-offs, Daybook closing snapshots, and automated local backup vault.
- **One-Click IRD Excel Filing Pack & Tally XML Import**: Export a UTF-8 multi-sheet Excel workbook (`.xls`) with VAT Maskebari, Sales Book, Purchase Book, Annex 13, TDS Schedule, Trial Balance, and P&L—or migrate historical books from Tally XML with explicit GL mapping and Trial Balance parity verification.
- **Bilingual Offline Workspace**: English / नेपाली UI with self-hosted Bricolage Grotesque, DM Sans, JetBrains Mono, and Noto Sans Devanagari fonts, responsive ledger tables (desktop tables + mobile stacked cards), and SHA-256 tamper-evident audit trails.

## Deployment Modes: Offline Static Core vs Optional Sync Server

| Capability | Offline Static Core (`dist/`) | Optional Sync Server (`server.ts`) |
|---|---|---|
| Backend required | None (GitHub Pages / Cloudflare / local PWA) | Node 22 + Express (`node server.ts`) |
| Ledger storage | Authoritative IndexedDB (`kosh_nepal_db` v6) | IndexedDB + AES-256-GCM ciphertext backup |
| API keys / AI | Zero API keys, zero AI | Bearer `KOSH_SYNC_TOKEN` (env only) |
| Multi-tab safety | Web Locks + revision guard + BroadcastChannel | Same + `ETag` / `409` optimistic locking |
| Rollback & DR | Checksummed `last_good` + JSON backup exports | Same + server revision `history/` snapshots |

## Local Development & Verification

```bash
npm install
npm test             # Run accounting, IRD, storage, core module & sync HTTP tests
npm run lint         # Run TypeScript check (tsc --noEmit)
npm run lint:eslint  # Run ESLint (hooks + a11y + catch-justification rule)
npm run design       # Run anti-slop design-rules check
npm run check:docs   # Verify doc paths, npm script references & changelog hygiene
npm run build        # Build offline-first PWA bundle
npm run budget       # Verify JS chunk, font, image & CSS budgets
npm run verify       # Run the full gate (lint + eslint + design + docs + test + build + budget)
npm run metrics      # Print live codebase metrics from source tree
npm run dev          # Start local preview server on port 3000
```

## Documentation & Runbooks

- `docs/DESIGN.md` — Visual identity, typography, primitives, and anti-slop contract
- `docs/ENGINEERING_CANVAS.md` — Evidence log, risk register, and roadmap
- `docs/STORAGE_RFC.md` — Storage durability RFC (implemented; 5 MB mirror retired)
- `docs/SYNC_SERVER.md` — Optional self-hosted encrypted sync server runbook
- `docs/CBMS_READINESS.md` — IRD / CBMS Gate G readiness checklist & sign-off log
- `docs/RELEASE_CHECKLIST.md` — Pre-release automated and manual smoke checklist
- `docs/DISASTER_RECOVERY.md` — Operational recovery playbooks
- `docs/adr/` — Architecture Decision Records (`0001`–`0005`)
- `public/_headers` — Static PWA security headers (CSP, HSTS, framing, referrer, COOP)
- `CHANGELOG.md` — Semantic release history
