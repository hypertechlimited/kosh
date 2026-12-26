# ADR 0004: Optional Client-Encrypted Self-Hosted Sync Server

- **Status:** Accepted
- **Scope:** `server.ts`, `src/core/serverSync.ts`, `src/storage/vaultCrypto.ts`, `docs/SYNC_SERVER.md`

## Context

Businesses operating on multiple devices occasionally want centralized backup and cross-device sync without surrendering plaintext financial books to a third-party SaaS database.

## Decision

1. Sync is **100% optional**. Static deployments (GitHub Pages, Cloudflare Pages, offline PWA) work without any backend.
2. When enabled, the client encrypts the workspace snapshot locally (AES-256-GCM with user passphrase via `src/storage/vaultCrypto.ts`) **before** uploading. The server stores only ciphertext envelopes and non-sensitive revision metadata.
3. `server.ts` enforces timing-safe Bearer token verification (`KOSH_SYNC_TOKEN`), strict workspace ID confinement against path traversal, base64/size/metadata envelope validation, optimistic concurrency (`ETag` / `expectedRevision` -> `409 Conflict`), atomic temp-file-and-rename history archiving, and per-IP sliding-window rate limiting (`429`).
4. Sync Bearer tokens are never stored inside `VITE_*` variables or bundled into client builds.

## Consequences

- **Positive:** Zero-knowledge server storage, safe rollback via revision history, and minimal operational footprint (`node server.ts`).
- **Trade-off:** Lost encryption passphrases cannot be recovered by the server operator; operators must back up passphrases offline (`docs/DISASTER_RECOVERY.md`).
