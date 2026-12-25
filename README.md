# Kosh — IRD Nepal Offline-First Accounting & Automation PWA

Kosh is a 100% free, zero-AI, offline-first double-entry accounting, IRD-compliant 13% VAT e-billing, Bikram Sambat ledger, inventory (FEFO + weighted average cost), Udharo khata, TDS, Schedule 2 depreciation, and payroll automation workspace built for Nepali businesses.

## Key Capabilities

- **IRD 13% VAT Billing & Credit Notes**: Sequential fiscal-year invoices (`INV-YYYY/YY-NNNN`), thermal 80mm printing (`ORIGINAL TAX INVOICE` / `COPY OF ORIGINAL`), partial & full Credit Notes, offline CBMS queue, validation firewall, and portal-ready Manual Fallback Sheet.
- **Multi-Company & Branch Workspaces**: Run unlimited isolated business or branch books locally in IndexedDB—each with independent PAN/VAT, FY counters, audit chain, and rotating backup snapshots.
- **Automation & Compliance Hub (Zero AI, 100% Offline)**: Live deterministic audit checks with one-click actions, recurring bills & auto-scheduled vouchers (rent, utilities, retainers, journals), automatic bank/eSewa/Fonepay/ConnectIPS CSV reconciliation with MDR fee splits, low-stock supplier reorder drafts, FEFO expiry write-offs, Daybook closing snapshots, and automated local backup vault.
- **One-Click IRD Excel Filing Pack & Tally XML Import**: Export a UTF-8 multi-sheet Excel workbook (`.xls`) with VAT Maskebari, Sales Book, Purchase Book, Annex 13, TDS Schedule, Trial Balance, and P&L—or migrate historical books from Tally XML with explicit GL mapping and Trial Balance parity verification.
- **Bilingual Offline Workspace**: English / नेपाली UI with self-hosted Noto Sans Devanagari fonts, responsive ledger tables (desktop tables + mobile stacked cards), and SHA-256 tamper-evident audit trails.

## Local Development & Verification

```bash
npm install
npm test          # Run accounting, IRD, automation, export & storage tests
npm run lint      # Run TypeScript check (tsc --noEmit)
npm run lint:eslint # Run ESLint (React hooks + accessibility)
npm run build     # Build offline-first PWA bundle
npm run budget    # Verify JS chunk & total asset budgets
npm run design    # Run design-rules check (checks accessibility + layout)
npm run dev       # Start local preview server on port 3000
```

## Zero-Server Freedom (static core)

Kosh's **core accounting engine runs entirely offline** — no backend server, no API keys, no account signup, and no subscription fees are required to install and use the application. All accounting, automation, Excel/CSV exports, Tally XML imports, and rotating backups run 100% locally inside your browser via IndexedDB and Service Worker caching. You can deploy the static `dist/` folder anywhere (GitHub Pages, Cloudflare Pages, Netlify) or use it offline after the first load.

**Optional self-hosted sync:** For multi-device or collaborative use, Kosh can run an optional encrypted sync server (`server.ts`, `KOSH_SYNC_TOKEN`). See `docs/SYNC_SERVER.md` for run‑book details. The static core mode described above remains completely server‑free.
