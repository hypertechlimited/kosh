# Optional Self-Hosted Encrypted Sync Server (`server.ts`)

Kosh's core accounting engine runs **fully offline with no server required**. Running the optional sync server lets a business back up and synchronize **client-side AES-256-GCM encrypted** workspace envelopes across devices on a trusted LAN or private HTTPS host without handing plaintext books to the server.

## 1. Environment Configuration

Copy `.env.example` to `.env` (never commit `.env` or secrets):

```bash
KOSH_SYNC_TOKEN=<long-random-secret-at-least-32-chars>
KOSH_SYNC_DATA_DIR=/var/lib/kosh-sync-data
```

- **`KOSH_SYNC_TOKEN`**: Required to enable `/api/sync/*`. When unset or blank, sync endpoints fail closed with `503 Service Unavailable` and `/api/health` reports `syncEnabled: false`.
- **`KOSH_SYNC_DATA_DIR`**: Directory storing `<workspaceId>.enc.json` envelopes and archived `history/<workspaceId>/rev-<N>.enc.json` snapshots (defaults to `.kosh-sync-data/` next to `server.ts`).
- **`PORT`**: Listening port (defaults to `3000`, bound to `0.0.0.0`).

> **Ephemeral filesystem caveat:** On stateless/ephemeral containers where disk is wiped on restart or sleep, mount a persistent volume at `KOSH_SYNC_DATA_DIR` before relying on server-side sync for recovery.

## 2. Running in Production

```bash
npm run build
NODE_ENV=production node server.ts
```

Place `server.ts` behind a TLS-terminating reverse proxy (Caddy, Nginx, or Cloudflare Tunnel) whenever syncing outside `localhost` / `127.0.0.1`. The client validates sync URLs to allow same-origin `/api/sync`, HTTPS hosts, and (only when explicitly toggled) local LAN HTTP addresses.

## 3. API Contract

All `/api/sync/*` routes require `Authorization: Bearer <KOSH_SYNC_TOKEN>` (verified via SHA-256 + `crypto.timingSafeEqual`).

| Method & Path | Purpose |
|---|---|
| `GET /api/health` | Unauthenticated readiness check (`status`, `syncEnabled`, `historySupported`) |
| `GET /api/sync/:workspaceId` | Fetch current encrypted envelope + `ETag: "<revision>"` |
| `PUT /api/sync/:workspaceId` | Push encrypted envelope with `If-Match` / `baseRevision`; returns `409` on conflict |
| `GET /api/sync/:workspaceId/history` | List newest 10 archived revision snapshots (metadata only) |
| `GET /api/sync/:workspaceId/history/:revision` | Fetch a specific archived encrypted snapshot for rollback |

## 4. Security Properties

- **Zero-knowledge storage**: Payloads must match `KOSH_ENCRYPTED_BACKUP` v1 (`AES-256-GCM`) with bounded `salt`, `iv`, valid base64 ciphertext, and bounded metadata. The server never receives your backup passphrase or plaintext ledger.
- **Browser token hygiene**: The client keeps the sync Bearer token in memory for the active session rather than persisting it in `localStorage`.
- **Rate limiting**: Sync routes enforce a per-IP sliding-window limit to throttle token guessing and accidental retry storms (`429 Too Many Requests`).
- **Path confinement**: Workspace IDs are strictly validated against `/^[a-zA-Z0-9_-]{1,64}$/` and resolved with trailing-separator directory boundary checks.
- **Atomic writes**: Both current snapshots and archived history snapshots are written to a unique temporary file and atomically renamed into place.

## 5. Token Rotation & Recovery

1. Generate a new 32+ byte random token (`openssl rand -base64 32`).
2. Update `KOSH_SYNC_TOKEN` on the server and restart the process.
3. Back up `KOSH_SYNC_DATA_DIR` regularly (the files are already encrypted). Because the server cannot decrypt envelopes, **losing your backup passphrase makes server snapshots unrecoverable** — keep your passphrase in a password manager or printed safe sheet.
