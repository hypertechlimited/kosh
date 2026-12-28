# Kosh Security & Authentication Threat Model

This document records what Kosh's security layers **do** protect, what they **do not** protect, and the phased roadmap for multi-device staff authentication.

## 1. Local Offline PIN Lock (`src/core/security.ts`)

- **What it protects**: Shared-counter deterrence against casual misuse. Four roles (`OWNER`, `ACCOUNTANT`, `CASHIER`, `AUDITOR`) restrict navigation, settings tabs, and action-level ledger mutations (`useWorkspaceActions`, `usePurchaseComplianceActions`, `useUdharoPaymentActions`, and `commitState` in `src/App.tsx`). PINs use per-user 16-byte salted PBKDF2-SHA256 (`120,000` iterations), constant-time comparisons, progressive lockout cooldowns (`30s / 120s / 300s`), idle/tab-hide auto-lock, and a hashed 16-character Owner Recovery Key.
- **What it does NOT protect**: Cryptographic data-at-rest confidentiality on a compromised browser. `pinLockConfig` lives in `localStorage` and IndexedDB (`kosh_nepal_db`) stores plaintext ledger chunks so offline cold starts stay instant. An attacker with physical DevTools access on the browser can clear `localStorage` or inspect IndexedDB directly.
- **Mitigation today**: Use OS-level device passcodes on shop tablets/PCs, keep backups encrypted (`KOSH_ENCRYPTED_BACKUP`, AES-256-GCM with PBKDF2-SHA256 `210,000` iterations), and review the tamper-evident SHA-256 audit chain regularly. Plain JSON backups automatically strip `cbmsToken`.

## 2. Optional Self-Hosted Sync Server (`server.ts`)

- **What it protects**: Transport and storage of encrypted backup envelopes (`AES-256-GCM`) behind timing-safe SHA-256 Bearer token comparison (`KOSH_SYNC_TOKEN`), per-IP rate limits (`60/min` sync, `20/min` failed auth), strict `path.resolve` + `path.sep` confinement, `ETag` / `If-Match` `409` optimistic locking, atomic temp+rename writes, and corrupt-snapshot quarantine.
- **Current limitation**: Single shared Bearer token across devices — no per-staff server identity, no per-device token revocation, and no server-side actor attribution on revision history.
- **Phase 3 Multi-Device Auth Plan**: Introduce optional server-backed staff accounts when the sync server is enabled:
  1. Server-side salted `scrypt` password hashes (never sent to client).
  2. One-time Owner claim/setup route when no credentials exist (environment secret overrides claimed fallback).
  3. Per-user short-lived bearer sessions held in JS memory only (never in `localStorage`).
  4. Server-enforced RBAC checks on every `/api/sync/*` read/write/history route.
  5. Per-device revocation and actor-stamped revision snapshots.

## 3. Content Security Policy (CSP) & CI Lockfile Parity

- `server.ts` enforces `script-src 'self'` in production along with `HSTS`, `COOP`, `nosniff`, and `frame-ancestors 'none'`.
- `public/_headers` (static GitHub Pages hosting) keeps `script-src 'self' 'unsafe-inline'` only where static host injection requires it; keep all application scripts strictly bundled under `'self'`.
- Both `.github/workflows/ci.yml` and `.github/workflows/deploy-pages.yml` support locked installs (`package-lock.json` via `npm ci`, or `bun.lock` via `bun install --frozen-lockfile`). Commit one canonical lockfile (recommended: `package-lock.json`, since `bun.lock` is currently ignored in `.gitignore`) so every push verifies an exact dependency graph.
