# Kosh — IRD Nepal Offline-First Accounting PWA

Kosh is an offline-first double-entry accounting, IRD-compliant 13% VAT e-billing, Bikram Sambat ledger, inventory (FEFO + weighted average cost), Udharo khata, TDS, Schedule 2 depreciation, and payroll engine built for Nepali businesses.

## Key Capabilities

- **IRD 13% VAT Billing & Credit Notes**: Sequential fiscal-year invoices (`INV-YYYY/YY-NNNN`), thermal 80mm printing (`ORIGINAL TAX INVOICE` / `COPY OF ORIGINAL`), partial & full Credit Notes, offline CBMS queue, and Annex 13 aggregation.
- **Double-Entry Accounting & Bikram Sambat Calendar**: Automatic balanced journal vouchers (`DR = CR`), BS/AD date conversion (`2080–2088 BS`), fiscal year rollover (`Shrawan 1` to `Ashadh End`), and SHA-256 tamper-evident audit chain.
- **Inventory, Udharo & Cash Drawer Recon**: Multi-UoM conversion, landed cost capitalization, FEFO expiry control, 30/60/90 Udharo aging, Fonepay/eSewa/ConnectIPS MDR reconciliation, and NPR denomination cash drawer reconciliation.
- **Nepal Statutory TDS & Payroll**: Purchase withholding TDS (excluding 13% VAT), debit note proportional TDS reversal, SSF/PF & Salary TDS slabs, and Schedule 2 block depreciation.
- **Built-in Encyclopedia & Offline Compliance Advisor**: Bilingual (EN/नेपाली) visual guide with interactive step-by-step walkthroughs and deterministic offline VAT/TDS checks.

## Local Development & Verification

```bash
npm install
npm test        # Run accounting, IRD & tax engine tests
npm run lint    # Run TypeScript check (tsc --noEmit)
npm run dev     # Start full-stack dev server on port 3000
```

## GitHub Pages Deployment

The workflow in `.github/workflows/deploy-pages.yml` automatically runs `npm test`, `npm run lint`, and builds the offline PWA configured for the repository subpath (`https://<owner>.github.io/<repo>/`) on every push to `main` or `master`.

1. Open repository **Settings -> Pages**.
2. Under **Build and deployment -> Source**, select **GitHub Actions**.
3. Push to `main` to trigger testing and deployment.

> Note: When hosted statically on GitHub Pages, all accounting, reporting, backup/restore, and deterministic Nepal tax checks run 100% locally in your browser via IndexedDB + localStorage and Service Worker offline caching. The optional Gemini-backed CA reasoning route (`/api/tax-advisor`) is only active when running the Node server (`npm run dev` / `npm start`) with `GEMINI_API_KEY` set.
