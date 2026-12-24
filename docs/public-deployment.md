# Public deployment (single origin: API + static web, persistent SQLite, HTTPS)

The app is designed for **one origin**: the Node server serves `web/dist` and `/api/v1`,
so the Android WebView and the browser use the same origin (no CORS, no mixed content).
SQLite lives in `/data` (persistent volume). HTTPS is terminated by Caddy (automatic TLS).

## Hosting options (Agent A comparison)

| Option | HTTPS | Persistent SQLite | Always-on | Free/low-cost notes |
|---|---|---|---|---|
| Oracle Cloud Always Free VM (ARM) | Caddy auto TLS | Yes (block volume) | Yes | Free within limits; needs an Oracle account (often card verification); verify current limits/egress. |
| Low-cost VPS (~$4-5/mo) + disk | Caddy auto TLS | Yes (disk/volume) | Yes | Predictable low cost; needs a host + domain; not free. |
| Render free web service | Yes | **No** (ephemeral disk on free; persistent disk is a paid feature) | **No** (sleeps after inactivity) | Unsuitable for SQLite persistence/always-on on free. |
| Railway | Yes | Volume (paid/trial) | Usually | No perpetual free tier; trial/paid. |
| Fly.io | Yes (app TLS) | Volume (paid) | Yes | Pay-as-you-go; needs account/card; not free perpetual. |
| Koyeb / similar PaaS | Yes | Depends on plan | Depends | Check free/sleep/volume limits per plan. |
| Vercel/Netlify/Cloudflare Pages | Yes | **No** (serverless/ephemeral; not node:sqlite file) | N/A | Static/edge only; not a fit for the existing Node + SQLite server. Cloudflare D1 is SQLite but a different runtime/DB (would need backend changes). |

Recommendation: **free VM with a persistent disk + Docker Compose + Caddy** (e.g., Oracle
Always Free if the PO can create the account) for $0; otherwise a **low-cost VPS (~$4-5/mo)**
for predictable reliability. Avoid free PaaS tiers that sleep or use ephemeral disks for
SQLite. Free-tier limits change — verify before committing.

## Deploy (Compose + Caddy)

1. Provision a Linux VM (Ubuntu), install Docker + Compose plugin.
2. DNS: `A`/`AAAA` for `DOMAIN` → host IP. (Or a free DuckDNS subdomain.)
3. On the server: clone this repo, create `.env` from `.env.example`:
   - `DOMAIN` and `PUBLIC_APP_URL=https://<DOMAIN>`
   - `JWT_SECRET`: `openssl rand -base64 48` (keep it secret; never commit).
   - Optional SMTP for verification/reset emails (production needs a real provider).
4. `docker compose up -d --build`
5. Verify: `https://<DOMAIN>/healthz` → `{"ok":true}`; `/login` returns the app; `/api/v1/...`
   is same-origin (no CORS preflight from the app).
6. Create the first admin (example):
   `docker compose exec app node server/dist/bin/make-admin.js admin@example.com`
   (check the CLI's expected args in `server/src/bin/make-admin.ts`).
7. Backups: cron `sqlite3 /data/fight-finder.db ".backup '/data/backups/ff-$(date +%F).db'"`
   (or `VACUUM INTO`), with retention. Keep the volume writable and backed up.
8. Preflight: `bash scripts/preflight.sh https://<DOMAIN>` (healthz/login/noauth 401s).

## Security / QA notes (Agent C)

- Secrets (`JWT_SECRET`, SMTP) only in the server-side `.env`; never in the repo/images.
- Same-origin `/api/v1` → no CORS needed; do not add permissive CORS.
- Caddy terminates TLS; the app should stay on the internal network (no public port 8080).
- SQLite file in a persistent volume; backups/retention; single replica (MVP).
- Harden: run the container as a non-root user (the current Dockerfile runs as root;
  consider `USER node` + ownership of `/data`), keep the image patched, and rate-limit
  at the proxy/app as already configured.
- Android WebView suitability: HTTPS + same-origin + no mixed content; the PWA
  `start_url`/`/api/v1` work; the debug APK's `10.0.2.2:8080` is emulator-only — for a
  device use the public HTTPS `PWA_URL`.

## What is needed from the PO to go public

- An Oracle Cloud account (Always Free) or a host with a free/persistent disk + a domain
  (or approval for a low-cost VPS + domain), **or** an existing cloud CLI/token if you
  already have one (note the free-tier persistence caveat).
- A domain/subdomain DNS target (or approval for a free subdomain).
- Once a host/URL exists: I will deploy, run preflight, trigger the CI `emulator-smoke`
  with the public `PWA_URL`, verify loading/navigation/API, and only then rebuild the APK.