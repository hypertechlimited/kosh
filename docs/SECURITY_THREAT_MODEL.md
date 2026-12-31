# Kosh Security & Authentication Threat Model

This document records what Kosh's security layers **do** protect, what they **do not** protect, and the phased roadmap for multi-device staff authentication.

## 1. Local Offline PIN Lock, WebAuthn PRF & Multi-User DEK Vault (`src/core/security.ts`, `src/core/biometricVault.ts`, `src/storage/ledgerCrypto.ts`, `src/storage/koshStore.ts`)

- **What it protects**: Shared-counter RBAC (`OWNER`, `ACCOUNTANT`, `CASHIER`, `AUDITOR`) and at-rest AES-256-GCM encryption of IndexedDB ledger snapshots (`SEALED_IDB_FORMAT`) plus backup snapshots (`last_good`). A random 256-bit workspace Data Encryption Key (DEK) is wrapped independently per authorized user (Owner, staff PINs, Owner Recovery Key, and optional hardware-bound WebAuthn `PRF` Face/Fingerprint slots under `bio_<userId>`) using per-user salted PBKDF2-SHA256 (`KOSH_DEK_BUNDLE_V1`), so staff changes, PIN resets, and biometric revocations re-wrap or remove individual slots without re-encrypting the ledger. Non-PRF browsers and restricted iframes degrade honestly to PIN + Recovery Key with zero simulated biometric encryption.
- **What it does NOT protect**: Extraction against active XSS or memory inspection while the workspace is unlocked in the browser session (the unwrapped `CryptoKey` stays in JS memory until lock). Clearing browser storage deletes local encrypted state unless exported or synced.
- **Mitigation**: Keep OS/device passcodes enabled, rotate recovery keys if compromised, use encrypted backups (`KOSH_ENCRYPTED_BACKUP`, AES-256-GCM with PBKDF2-SHA256 `210,000` iterations), and review the tamper-evident SHA-256 audit chain regularly. Plain JSON backups automatically strip `cbmsToken`.

## 2. Optional Self-Hosted Sync Server (`server.ts`, `serverOps.ts`)

- **What it protects**: Transport and storage of encrypted backup envelopes (`AES-256-GCM`) behind timing-safe SHA-256 Bearer token comparison (`KOSH_SYNC_TOKEN`) **and** per-device scoped Bearer tokens stored strictly as SHA-256 hashes (`serverOps.ts`: `GET/POST /api/sync/:workspaceId/devices`, `DELETE /api/sync/:workspaceId/devices/:deviceId`), instant revocation, idempotent encrypted delta op-log JSONL (`GET/POST /api/sync/:workspaceId/ops`), per-IP rate limits (`60/min` sync, `20/min` failed auth), strict `path.resolve` + `path.sep` confinement, `ETag` / `If-Match` `409` optimistic locking, non-blocking async file I/O (`fs/promises`) with atomic temp+rename writes, and corrupt-snapshot quarantine.
- **Current limitation**: Master `KOSH_SYNC_TOKEN` remains available for initial setup and device pairing; per-staff RBAC roles on server routes and automated CA key rotation remain future server-hardening work.
- **Next Multi-Device Auth Plan**:
  1. Server-side salted `scrypt` staff password hashes (never sent to client).
  2. One-time Owner claim/setup route when no credentials exist (environment secret overrides claimed fallback).
  3. Server-enforced RBAC checks on every `/api/sync/*` read/write/history route.

## 3. Content Security Policy (CSP), Plugin Revocation, Offline OCR & CI Lockfile Parity

- `server.ts` enforces `script-src 'self'` in production along with `HSTS`, `COOP`, `nosniff`, `frame-ancestors 'none'`, and `Permissions-Policy` permitting `publickey-credentials-get=(self), publickey-credentials-create=(self)` for WebAuthn PRF unlock — no third-party script or CDN origins.
- Plugin governance (`src/core/plugins/packGovernance.ts`) enforces semver host compatibility (`minKoshVersion`), offline CRL publisher key revocation (`KOSH_PLUGIN_CRL`), and dry-run capability/version upgrade diff previews before installation.
- Offline OCR (`src/core/ocrEngine.ts`) uses strict local/bundled `/ocr/` worker, core, and `eng.traineddata` asset paths (`checkOfflineOcrAssets`, `OfflineOcrUnavailableError`) and never downloads binaries or language data from external CDNs.
- `public/_headers` (static GitHub Pages hosting) mirrors baseline CSP headers while `vite.config.ts` bundles all application scripts under `'self'`.
- `package-lock.json` is the single canonical lockfile committed for both `.github/workflows/ci.yml` and `.github/workflows/deploy-pages.yml` (`npm ci`).
