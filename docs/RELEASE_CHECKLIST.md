# Release Checklist

Run every step below before tagging a release or deploying a production build.

## 1. Automated Verification Gate

```bash
npm run verify
node --check server.ts
```

Confirm all checks exit `0`:
- TypeScript strict check (`npm run lint`)
- ESLint hooks, accessibility, and justified catch blocks (`npm run lint:eslint`)
- Design system anti-slop rules (`npm run design`)
- Documentation path, script, and changelog checks (`npm run check:docs`)
- Accounting, IRD, storage, core module, and sync server HTTP tests (`npm test`)
- Production Vite + PWA build (`npm run build`)
- Bundle budget (`npm run budget`: largest chunk <= 420 KB, JS total <= 1750 KB, fonts <= 250 KB, CSS <= 100 KB)

## 2. Manual Smoke Checks

- **Responsive viewports:** Open the built preview at `375px` (mobile bottom bar + stacked cards), `768px` (compact rail), and `1280px` (sidebar + full tables). Confirm zero horizontal overflow on Overview, Invoices, Purchases, Udharo, and Reports.
- **Bilingual check:** Toggle EN / NE and verify numbers stay `tabular-nums` and Nepali headings/labels remain crisp and legible.
- **Dark mode & print check:** Toggle dark mode and preview `InvoicePrintModal`, `PayslipModal`, `CashierZReportModal`, and `PartyStatementModal` — paper templates must stay crisp white.
- **Offline reload check:** Confirm Service Worker caches assets and reloading offline preserves IndexedDB data.
- **Sync server check (if deploying `server.ts`):** Verify `GET /api/health` returns `200`, missing token returns `401` on `/api/sync/*`, and `KOSH_SYNC_DATA_DIR` points to persistent storage with scheduled backups.

## 3. Versioning & Sign-Off

1. Move entries from `[Unreleased]` in `CHANGELOG.md` under the new semver version and date.
2. Refresh measured stats if significantly changed via `npm run metrics` and update `docs/ENGINEERING_CANVAS.md`.
3. Tag release (`vX.Y.Z`) and verify CI + Pages workflows pass.
