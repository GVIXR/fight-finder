# Fight Finder

Platform untuk mempertemukan orang-orang dengan minat di **combat sports / martial arts / sparring** — fighter discovery, sparring partner matching dengan **mutual consent**, komunitas (crew), dan event.

> Aplikasi untuk orang dewasa (18+). Kontak sport tidak diizinkan untuk minor.

## Fitur

- **Discover** — jelajah fighter dengan filter disiplin, level, jarak, dan skor kecocokan (discipline 35%, skill parity 25%, weight safety 20%, distance 12%, schedule overlap 8%)
- **Match** — kirim sparring request (ruleset, venue, gear), terima/tolak, dan lihat match aktif. Request baru jadi match **hanya jika partner menerima** — mutual consent dicatat di DB
- **Chat** — pesan dibatasi hanya untuk pasangan yang sparringnya sudah diterima (bukan cold outreach)
- **Crew (community)** — buat/gabung community, thread forum, dan balasan (hanya member)
- **Events** — jelajah/pasang event (open-mat, smoker, seminar), daftar dengan berat badan, waitlist otomatis jika penuh, daftar peserta hanya untuk organizer
- **Profile** — kelola profil publik (nickname, bio, kota) dan profil fighter (disiplin, level, pengalaman, berat/tinggi, gaya, ketersediaan, komitmen keamanan)
- **Keamanan** — auth JWT (access + refresh rotasi), validasi input di server (zod), kredensial di OS keyring (bukan DB), validasi 18+ di setiap kontak sport, lokasi dipetakan ke grid sebelum dihitung, posting/community moderatable

## Tech stack

- **Server:** Node.js + TypeScript, Express, SQLite via `node:sqlite`, zod untuk validasi, jose untuk JWT, vitest
- **Web:** React 18 + TypeScript + Vite, react-router-dom, design system custom (dark athletic)
- **Monorepo:** npm workspaces (`server`, `web`)

## Setup

Requirements: Node.js >= 22.5 (butuh `node:sqlite`).

```bash
npm install
npm run seed        # siapkan dev.db (sisa data sudah ada di repo)
npm run build       # build server + web
npm run dev:server  # server di :8080 (dev)
npm run dev:web     # frontend dev di :5173, proxy /api -> :8080
```

Atau production: `npm run build`, lalu jalankan server di :8080 dan sajikan `web/dist` lewat static host/nginx.

Variabel environment (server):

- `FIGHT_FINDER_DB` — path database SQLite (default `dev.db`)
- `PORT` — port server (default 8080)
- JWT secret & TTL disetel via config/env (lihat `server/src/config.ts`)

## API overview (prefix `/api/v1`)

| Method | Path | Fungsi |
|---|---|---|
| POST | `/auth/register`, `/auth/login`, `/auth/refresh` | auth |
| GET | `/auth/me` | data akun + profil (private) |
| GET | `/fighters` | discovery dengan filter |
| GET | `/fighters/:id` | profil fighter publik |
| PUT | `/fighters/me/profile` | simpan profil fighter |
| PATCH | `/fighters/me` | simpan field publik (nickname, bio, kota, lat/lng kasar) |
| GET/POST | `/sparring/requests` | inbox/outbox request / kirim request |
| POST | `/sparring/requests/:id/accept\|decline\|cancel` | kelola request (hanya pihak yang berhak) |
| GET | `/sparring/matches` | match aktif |
| POST | `/sparring/matches/:id/end` | akhiri match |
| GET/POST | `/messages/conversations` | daftar percakapan |
| GET/POST | `/messages/conversations/:partnerId`, `/messages` | chat (hanya partner match) |
| GET/POST | `/communities` | jelajah / buat community |
| POST | `/communities/:slug/join\|leave` | gabung/keluar |
| GET/POST | `/communities/:slug/threads` | thread |
| GET/POST | `/communities/threads/:id/posts` | balasan |
| GET/POST | `/events` | jelajah / pasang event |
| POST | `/events/:id/register\|unregister` | daftar/batal |
| GET | `/events/:id/registrations` | daftar peserta (organizer saja) |

## Test

```bash
npm run typecheck
npm run build
npm run test -w server     # unit test server (vitest)
```

Smoke test manual (butuh server di :8080 dengan dev.db ter-seed): register user baru, lalu uji `/auth/me`, `/fighters`, `/sparring/matches`, `/messages/conversations`, `/communities`, `/events`, PATCH/PUT profil, buat community/thread, buat event/register. Semua harus `2xx` dan rute terproteksi harus `401` tanpa token.

## Struktur

```
server/src/     routes/ (auth, fighters, matching, sparring, communities, events, messages),
                auth/, db/, lib/, middleware/
web/src/      pages/ (Discover, Fighter, Match, Communities, Community, Events, Event,
                Messages, Chat, Profile, Login), components.tsx, api.ts, format.ts, styles.css
```