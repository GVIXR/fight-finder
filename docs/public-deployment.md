# Public deployment (single origin: API + static web, persistent SQLite, HTTPS)

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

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

## OCI Always Free — research & deployment preparation (Agents A/B/C, primary candidate)

Current Always Free (verified Dec 2026): Ampere A1 `VM.Standard.A1.Flex` **2 OCPU / 12 GB**
(1,500 OCPU-h + 9,000 GB-h per month, summed per tenancy; previously 4/24 until Jun 2026),
2 × AMD `E2.1.Micro` (1 GB), 200 GB block storage total, 10 TB/month egress, 5 volume backups.
Caveats: A1 can be reclaimed after **7 days idle** (<20% CPU/network/mem 95th percentile);
"out of host capacity" is common; signup may require verification (and sometimes a payment
method that must NOT be used to enable Pay As You Go). Keep the tenancy Always Free; do not
upgrade. ARM64 is compatible: the stack is Node 22/26 + Express + `node:sqlite` (built-in) +
pure-JS deps; the `node:22-bookworm-slim` image is multi-arch. The Dockerfile builds/serves
single-origin (`web/dist` + `/api/v1`) and persists SQLite in `/data`.

Free hostname (no purchase): **DuckDNS** (`<name>.duckdns.org`, on the Public Suffix List,
so each subdomain gets its own Let's Encrypt rate-limit bucket) + Caddy auto TLS; ports 80/443
must be reachable (HTTP-01). Avoid `sslip.io`/`nip.io`: Let's Encrypt rate-limits per
registrable domain and sslip.io's quota has been exhausted/exhausted-risk since ~Feb 2026.

Cloudflare Workers + D1 alternative: `node:sqlite` is **not available** in the Workers runtime,
so the DB layer must move to D1's async API (`prepare/bind/all/first/run`, `meta.changes`),
with `await` at every call site plus schema/migration handling — a real backend rewrite, not a
drop-in; it also does not preserve the current Express/node:sqlite architecture. Only prefer it
if Oracle is unavailable/unsuitable.

Firewall/ports: OCI security list + host firewall allow only **22 (restrict), 80, 443**; do not
publish app port 8080 (Caddy proxies internally). Caddy terminates TLS and the security headers
are now set (HSTS, nosniff, SAMEORIGIN, referrer, permissions).

Persistence/backup/restore: SQLite on the `/data` named volume (not tmp). Back up with
`sqlite3 /data/fight-finder.db ".backup '/data/backups/ff-$(date +%F).db'"` (or `VACUUM INTO`),
retention N days; Oracle keeps 5 free volume backups. Restore: stop app → replace the DB file
from a verified backup → start → smoke `/healthz` + login. Test persistence by restarting the
`app` container and confirming data/login still work.

Secrets: `.env` is git-ignored (`.env*`, `!.env.example`); `JWT_SECRET` >= 32 chars in prod;
SMTP optional. Never commit `.env`/keys. Non-root hardening is recommended (run as `node`,
own `/data`) — not applied yet to avoid an unverified image change without a Docker daemon;
track as a follow-up.

### PO action required (stop here for account signup/verification)

I cannot create OCI resources or sign up, and I will not create anything that could incur
charges. To proceed, the PO must: create/sign in to an Oracle Cloud account, choose the
**Always Free** (not Pay As You Go) tenancy, and either provide OCI CLI credentials/an API key
or perform the VM creation/SSH/DNS steps. Exact first steps:
1. Sign up at oracle.com/cloud/free; verify identity/email; add a verification method only if
   prompted (do not upgrade to PAYG).
2. Create a VM: Ubuntu 22.04/24.04, Ampere A1 2 OCPU/12 GB (or AMD micro if building elsewhere),
   boot volume ≤ 47–50 GB, attach your SSH public key, pick a home region with A1 capacity.
3. If "out of capacity", try another home region/time; if still unavailable, report alternatives
   (AMD micro, or another free persistent host) rather than silently choosing a paid provider.
4. Install Docker + Compose, clone the repo, create `.env` (DOMAIN = DuckDNS subdomain,
   PUBLIC_APP_URL=https://<domain>, JWT_SECRET=`openssl rand -base64 48`, optional SMTP),
   point DuckDNS at the VM IP, open 22/80/443 in the security list, then
   `docker compose up -d --build`.
5. Run `bash scripts/preflight.sh https://<domain>`, create the admin, and confirm persistence
   (restart `app`, re-login). Then trigger CI `emulator-smoke` with the public `PWA_URL`,
   verify, and rebuild the APK.

If any step requires account verification/credentials or could create cost, stop and report
back with the exact blocker rather than provisioning paid/upgrade resources.