# Deployment

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

Single origin: one Node process serves `/api/v1` and `web/dist` (SPA fallback) with SQLite on
persistent storage. No paid services required. For production, run behind a reverse proxy
(nginx/Caddy) or a container platform with a persistent volume.

## Prerequisites

- Node.js ≥ 22.5 (`node:sqlite`)
- Built artifacts: `npm ci && npm run build`
- Persistent volume for the SQLite file + backups
- `FIGHT_FINDER_JWT_SECRET` >= 32 chars (e.g. `openssl rand -base64 48`)

## Run (production)

```bash
export FIGHT_FINDER_DB=/var/lib/fight-finder/fight-finder.db
export FIGHT_FINDER_JWT_SECRET='<long-random-secret>'
export PORT=8080
export TRUST_PROXY=1            # behind a reverse proxy you control
node server/dist/index.js
```

Migrations run at boot (transactional per migration, tracked by `PRAGMA user_version`). The server
serves `web/dist` when present; without it the API runs without the static frontend.

Systemd sketch and an nginx reverse-proxy sketch are in `docs/deployment.md`.

## Backups / restore

- Consistent backup while running: `sqlite3 "$FIGHT_FINDER_DB" ".backup '/backups/fight-finder-$(date +%F).db'"`
  (or stop the service and copy the file plus `-wal`/`-shm`).
- Restore: stop service, replace the DB file, start, verify `/healthz` and a login.
- Back up before schema-changing deploys; migrations in the MVP are additive.

## Rate limiting & scale

- Built-in limiter is in-memory, per instance, fixed-window (global + stricter auth buckets).
  Single instance: fine. Multiple instances: use a shared store (Redis) or a proxy limiter,
  otherwise limits are per instance.
- SQLite single writer: fine for MVP/small deployments; migrate to Postgres for higher write
  concurrency (keep DB code isolated in `server/src/db/`).

## Security checklist

- Strong `FIGHT_FINDER_JWT_SECRET`; production refuses to boot without it.
- HTTPS only; DB file permissions `600`; `.env` never committed; keep `package-lock.json` pinned;
  run `npm audit` periodically.
- Monitor logs (no request bodies logged); have an operational moderation process for reports.
- Set `TRUST_PROXY=1` only behind a proxy you control (correct client IPs for rate limiting).

## What this deployment does NOT include

- Email verification/password reset; admin review queue UI; push/WebSockets; managed Postgres/
  failover; automated moderation. See `docs/deployment.md` and the Roadmap.