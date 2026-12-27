# Deploy checklist (single-origin, MVP)

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

Target: satu origin (API + `web/dist`), SQLite di volume persistent, single replica (MVP).
HTTPS wajib (PWA install + secure context). Checklist ini untuk ops/self-host; butuh akun/izin
host+dominan kamu (guа tidak punya akses eksternal).

> Catatan jujur: mailer sekarang support SMTP lewat env (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
> `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`). Kalau `SMTP_HOST` kosong, link di-log (dev). Untuk
> produksi set `SMTP_HOST`+kredensial (dan domain auth SPF/DKIM/DMARC) supaya link sampai user.

## 0. Sebelum mulai (butuh keputusan/akun kamu)
- [ ] Domain + DNS (A/AAAA ke host), HTTPS via reverse proxy (Caddy/nginx/TLS).
- [ ] Email/SMTP provider untuk verifikasi + reset password (dan wire mailer-nya).
- [ ] Volume persistent untuk file SQLite (bukan filesystem ephemeral container).
- [ ] Email admin pertama (nanti di-`make-admin`).
- [ ] Tidak ada secret di repo; secret di env host.

## 1. Build
- [ ] Node sesuai repo (Node 26), `npm ci`.
- [ ] `npm run build` → `server/dist` + `web/dist` (satu origin).
- [ ] (opsional) Docker build/image; pastikan runtime punya Node 26 dan volume DB.
- [ ] Simpan artifact/build yang akan di-deploy (untuk rollback).

## 2. Environment (di host, bukan repo)
- [ ] `NODE_ENV=production`
- [ ] `PUBLIC_APP_URL=https://domain-asli` (dipakai link verifikasi/reset)
- [ ] `DATABASE_PATH=/data/fight-finder.db` (di volume persistent; jangan `/tmp`)
- [ ] `JWT_SECRET=` random kuat (mis. `openssl rand -hex 32`), simpan di secret manager/env
- [ ] `TRUST_PROXY=1` (di belakang proxy TLS, supaya IP/rate-limit benar)
- [ ] (opsional) `ACCESS_TTL` / `REFRESH_TTL` sesuai kebutuhan
- [ ] **Jangan** set `SEED_DEMO` di production (seed diblokir kecuali `SEED_DEMO=1`)

## 3. Database & migrasi
- [ ] Backup DB sebelum deploy/migrasi pertama.
- [ ] Migrasi otomatis saat boot (check `user_version`); pastikan volume writable.
- [ ] Pastikan seed tidak berjalan di production (guard).

## 4. Jalankan & admin pertama
- [ ] Mulai server (mis. `node server/dist/index.js`, `PORT=8080` di belakang proxy) atau container.
- [ ] Buat admin: `npm run make-admin -- admin@domain` (set `is_admin`).
- [ ] Simpan kredensial admin aman; jangan commit.
- [ ] Cek: admin list/reports 200; non-admin 403.

## 5. Reverse proxy / HTTPS / PWA
- [ ] Proxy `/` → `web/dist` (static + SPA fallback ke `index.html` untuk route), `/api` → API.
- [ ] HTTPS valid (PWA butuh secure context). HSTS opsional.
- [ ] `TRUST_PROXY=1` aktif (IP asli/rate-limit).
- [ ] PWA: manifest + service worker; uji install di Android (install) & iOS (Share → Home Screen).
- [ ] Setelah deploy: hard refresh / update service worker; cek offline shell (offline reload).

## 6. Smoke test
Otomatis:
- [ ] `bash scripts/preflight.sh https://domain` → healthz 200, /login 200, noauth /auth/me 401, noauth /admin/reports 401.

Manual (browser incognito, mobile 390×844 juga):
- [ ] Register (centang 18+) → login → banner verify → Resend → buka link email → `/login?verify=...` → "Email verified" → login.
- [ ] Forgot password → link (email/log) → reset → login lama 401, login baru 200.
- [ ] Profil + set open to sparring; user lain invite → accept → match → chat.
- [ ] Unverified: sparring request 403 `verify_email`; event register 403 `verify_email`.
- [ ] Report → admin resolve (dismiss/suspend) → audit resolved_by/at; suspend memblokir data route (403).
- [ ] Event create + register (capacity/waitlist) untuk user verified.
- [ ] Mobile: tanpa horizontal overflow; PWA criteria; offline shell.

## 7. Email/reset/verify production
- [ ] Mailer terhubung ke SMTP/provider; `PUBLIC_APP_URL` benar (link https).
- [ ] Uji verifikasi + reset end-to-end (link sampai user), cek spam/domain auth (SPF/DKIM/DMARC kalau bisa).
- [ ] Kalau mailer belum terhubung: link hanya di log → **belum production-ready** untuk user.

## 8. Backup / persistence
- [ ] Cron backup: `sqlite3 "$DATABASE_PATH" ".backup '/backups/ff-$(date +%F-%H%M).db'"` (atau `VACUUM INTO`), retensi N hari.
- [ ] Uji restore ke scratch DB + cek data/healthz.
- [ ] Monitor disk; single replica + SQLite = tidak horizontal scaling (kalau perlu, pindah ke Postgres — di luar MVP).

## 9. Operasi/moderasi
- [ ] Uptime check healthz; kumpulkan log (stdout); error tracking opsional.
- [ ] Rate limit auth aktif di belakang proxy.
- [ ] Antrean laporan admin; suspend memblokir route data (403). Catat batas: tidak ada hapus konten/eskalasi lanjutan di luar suspend (docs api.md).
- [ ] Rencana insiden/rollback.

## 10. Batas yang harus diketahui user/ops
- SQLite single-file, single replica; tanpa multi-instance.
- Email provider wajib untuk produksi (sekarang dev log).
- Tidak ada hapus konten/eskalasi UI di luar suspend; audit terbatas pada `resolved_by/resolved_at`.
- APK/TWA sideload butuh HTTPS + toolchain/signing; Play berbayar (di luar checklist gratis ini).

## 11. Rollback
- [ ] Stop versi baru → restore backup/volume DB (kalau perlu) → revert build/image → start → smoke (healthz/login).
- [ ] Simpan artifact versi sebelumnya untuk cepat rollback.
- [ ] Migrasi saat ini aditif; kalau ada yang destructive, restore backup.

## 12. Post-launch
- [ ] Monitor log/error, laporan/mod, signup/verify/reset, backup sukses, disk.
- [ ] Ulangi smoke tiap deploy; cek update PWA/service worker.

## Preflight
`scripts/preflight.sh <BASE_URL>` — cek healthz, halaman login, dan auth 401 tanpa token.
Lihat `docs/deployment.md` untuk arsitektur/deploy umum.