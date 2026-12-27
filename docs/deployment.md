# Deployment guide — Fight Finder (MVP)

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

Single-origin deployment: one Node process serves the API (`/api/v1`) and the built web app
(`web/dist`). SQLite on a local volume/disk. No paid services required. For production, run
behind a reverse proxy (nginx/Caddy) or a container platform with a persistent volume.

## Prerequisites

- Node.js ≥ 22.5 (`node:sqlite`)
- A built artifact: `npm run build` (server → `server/dist`, web → `web/dist`)
- A persistent volume for the SQLite file (backups)
- A strong `FIGHT_FINDER_JWT_SECRET` (>= 32 chars) — generate with `openssl rand -base64 48`

## Build

```bash
npm ci
npm run build        # server + web
```

## Run (production)

```bash
export FIGHT_FINDER_DB=/var/lib/fight-finder/fight-finder.db
export FIGHT_FINDER_JWT_SECRET='<long-random-secret>'
export PORT=8080
export TRUST_PROXY=1            # if behind a reverse proxy
node server/dist/index.js
```

The server applies pending migrations on boot (`server/src/db/migrate.ts`, transactional per
migration) and serves `web/dist` when it exists (SPA fallback for client routes). If
`web/dist` is absent, the API runs without the static frontend.

Systemd example (adjust paths):

```ini
[Unit]
Description=Fight Finder API
After=network.target

[Service]
WorkingDirectory=/opt/fight-finder
EnvironmentFile=/opt/fight-finder/server/.env.production
ExecStart=/usr/bin/node server/dist/index.js
Restart=always
User=fightfinder

[Install]
WantedBy=multi-user.target
```

`server/.env.production` (chmod 600, never in git):

```
FIGHT_FINDER_DB=/var/lib/fight-finder/fight-finder.db
FIGHT_FINDER_JWT_SECRET=<generate>
PORT=8080
TRUST_PROXY=1
```

## Reverse proxy (nginx sketch)

```nginx
server {
  listen 443 ssl http2;
  server_name fight-finder.example;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

With `TRUST_PROXY=1` the API trusts `X-Forwarded-For` for rate-limit keys (only enable behind a
proxy you control).

## Database & backups

- SQLite (WAL mode) on persistent storage. Back up consistently:
  `sqlite3 "$FIGHT_FINDER_DB" ".backup '/backups/fight-finder-$(date +%F).db'"` (safe while running)
  or stop the service and copy the file + `-wal`/`-shm`.
- Restore: stop service, replace the DB file, start service. Verify `/healthz` and login.
- Migrations run on every boot; they are additive in the MVP. Back up before deploying schema changes.
- Do NOT put the DB on ephemeral filesystems (lost on restart).

## Rate limiting & scale notes

- The built-in limiter is in-memory, per instance, fixed-window. Single instance: fine.
  Multiple instances/replicas: use a shared store (Redis) or a proxy-level limiter; otherwise
  limits are per instance (not a global limit).
- SQLite writes serialize (single writer). Fine for MVP/small deployments; for higher write
  concurrency, migrate to Postgres (schema is plain SQL; keep `node:sqlite`-specific code isolated
  in `server/src/db/`).

## Security checklist for deployment

- Set `FIGHT_FINDER_JWT_SECRET` (>= 32 chars); production refuses to boot without it.
- Serve over HTTPS; set cookies? (MVP uses Authorization headers, not cookies — no cookie flags needed.)
- Restrict DB file permissions (`chmod 600`); keep `.env` out of the repo (`.gitignore`).
- Keep dependencies patched (`npm audit`, periodic `npm ci` updates); pin `package-lock.json`.
- Monitor logs (the API logs errors server-side; no request bodies logged).
- Have an operational moderation process for reports/blocks; the API stores reports for review
  (no automated actioning in MVP).

## Docker (single image, API + static web)

```bash
docker build -t fight-finder .
docker run -p 8080:8080 -v fight-finder-data:/data \
  -e FIGHT_FINDER_JWT_SECRET='<32+ chars>' fight-finder
# http://localhost:8080  (put a TLS-terminating proxy in front for public/PWA use)
```

The image runs `server/dist` + `web/dist` on one origin, keeps SQLite in `/data` (volume),
and has a `/healthz` healthcheck. `node:sqlite` is built into Node 22+ (no native build steps).

## Free hosting (no cost) — with caveats

You can deploy the Docker image (or the repo) on a free tier of a Node/container host
(e.g. Render/Railway/Fly-style free services) and reach it over HTTPS, which is what PWA
installation requires. Caveats to know before relying on it:

- **Ephemeral filesystem:** many free instances reset their disk on restart/deploy, so SQLite
  data can be lost. For persistent data you need a persistent volume (often a paid feature)
  or a database (Postgres) — a roadmap item. For quick testing, ephemeral is fine.
- **Cold starts:** free services may sleep; the first request can be slow.
- **Single instance:** SQLite is single-writer; run one replica only.
- TLS/HTTPS is provided by the host platform; set `TRUST_PROXY=1` behind their proxy.
- No account deletion/email verification/password reset yet (deletion endpoint exists; a public
  deletion web link is still needed for store compliance).

Publishing to Google Play has a one-time registration fee (not free); an **APK via TWA
(Bubblewrap)** can be sideloaded without the store but still needs a public HTTPS PWA URL plus
Android tooling/signing — the PWA install path is simpler and free.

## What this deployment does NOT include

- No email verification/password reset; no public account-deletion web link (the delete endpoint
  exists); admin review queue UI; push/WebSockets; managed Postgres/failover; automated moderation.
- No push notifications or WebSockets (polling).
- No automated moderation or admin UI.
- No managed Postgres/automated failover.