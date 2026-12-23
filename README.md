# Fight Finder

**Find the right rounds, agreed before you arrive.**

Fight Finder is a web platform for adult combat-sports practitioners to discover fighters,
find sparring partners with structured, mutually-consented terms, join crews/clubs, and explore
organized combat-sports events. Built as a real, testable MVP: a Node/TypeScript API with a
relational database, a mobile-first React PWA, and a matching engine with full unit + integration
test coverage.

> **18+ only.** Contact sport cannot be offered to minors. Sparring requires mutual consent,
> an agreed ruleset/gear/venue, and a supervised venue. Fight Finder never sanctions bouts,
> provides medical clearance, or facilitates unsupervised or street fights.

## Screenshots

| Discover (filters + fighters) | Match (ranked candidates + scores) |
|---|---|
| ![Discover](docs/screenshots/01-discover.png) | ![Match](docs/screenshots/02-match.png) |

| Communities | Events |
|---|---|
| ![Communities](docs/screenshots/03-communities.png) | ![Events](docs/screenshots/04-events.png) |

Profile & account settings: `docs/screenshots/05-profile.png`

> Screenshots were captured from a local seeded instance. Note: the screenshot pixels were not
> re-inspected by an automated vision pass at capture time (see report); the pages were verified
> live via DOM/automated checks.

## Project overview

Fight Finder solves a real, everyday problem: finding a *suitable* sparring partner outside your
immediate gym is usually scattered across group chats, gym walls and word of mouth. Fight Finder
makes the key facts explicit — discipline, level, weight safety, availability, venue — and makes
the agreement explicit before any chat opens.

**What it is:** a discovery + consent + community + events platform with a transparent matching
engine, server-side authorization everywhere, and a safety architecture (block/report, 18+ gate,
coarse location, match-only messaging).

**What it is not:** not a sanctioning body, not a booking/payment system, not a tournament bracket
tool, not a social feed, and not for under-18 users or unsupervised contact.

## Core features (implemented in this MVP)

1. **Fighter discovery** — filter by discipline, skill level, weight range, and distance band
   (exact coordinates never leave the server; clients receive bands only).
2. **Fighter profiles** — nickname, bio, city/region/country, primary + secondary disciplines,
   skill level, experience, weight/height, preferred styles, training types, weekly availability,
   safety notes, open-to-sparring toggle. Coarse, rounded coordinates optional.
3. **Sparring matching with mutual consent** — structured request (message, ruleset, venue, gear),
   7-day expiry, accept/decline/cancel with strict role permissions, duplicate prevention in both
   directions, active matches, end-match. A request becomes a match **only on the addressee's
   explicit accept**.
4. **Matching engine** — weighted scoring (discipline 35%, skill parity 25%, weight safety 20%,
   distance 12%, schedule overlap 8%) with explicit flags (skill-gap, weight-gap, far-away,
   no-schedule-overlap) so scores are explainable.
5. **Messaging** — chat restricted to accepted sparring partners and blocked users, polling-based
   for the MVP, read receipts, notifications table.
6. **Crews / communities** — create/join/leave communities, forum threads and replies, moderation
   (author or owner/moderator can delete posts), join notifications.
7. **Events** — create events (format, discipline, ruleset, venue, capacity, safety requirements),
   browse/filter, register with weight (auto waitlist when full), unregister, organizer-only
   participant lists, 18+ enforcement, capacity/waitlist logic.
8. **Safety & trust** — JWT access + rotating refresh tokens, scrypt password hashing, server-side
   authz on every object, block (symmetric effect across discovery/requests/chat/messages),
   report, rate limiting, input validation (zod), 18+ gate on all contact-sport paths, coarse location.
9. **PWA** — installable on Android/desktop, offline shell via service worker (private chat and
   map tiles are deliberately not cached offline).

## Tech stack

- **Monorepo:** npm workspaces (`server`, `web`)
- **Server:** Node.js ≥ 22.5 (uses `node:sqlite`), TypeScript, Express 4, zod, jose (JWT),
  node:crypto scrypt for passwords, Vitest + Supertest
- **Web:** React 18, TypeScript, Vite, react-router-dom, custom design system (no UI framework)
- **Database:** SQLite (`node:sqlite`) with versioned migrations; documented path to Postgres
- **Android:** PWA (installable) + optional Trusted Web Activity packaging via Bubblewrap (see
  `docs/android-packaging.md`). No native Android app in this MVP.

## Architecture overview

```
Browser/PWA (React)  ──HTTP/JSON──►  API (Express + TypeScript)
                                        │
                        ┌───────────────┼────────────────┐
                        ▼               ▼                ▼
                   node:sqlite DB   Auth (JWT)     Matching engine (pure fns)
                   (migrations)     scrypt hashes   consent + validation
```

Key design decisions:

- **Server-authoritative everything.** All authorization happens server-side per object; the
  client never decides "can I accept this?".
- **Consent as data.** A sparring request has a status and roles; acceptance is explicit and only
  the addressee can accept; ending a match is allowed by either party.
- **Privacy by construction.** Profiles never return email/birth date/coordinates; discovery
  returns distance bands; matching scores strip raw distance before the API response; coordinates
  are rounded (~1 km) and stored only for distance computation.
- **Matching engine is pure and unit-tested** (`server/src/lib/matching.ts`), so it can be
  reasoned about and replaced without touching routes.
- **Migrations on boot** (`PRAGMA user_version`), WAL mode, foreign keys on.
- **Single-origin deployment:** the server also serves `web/dist` when present (see `docs/deployment.md`).

See `docs/architecture.md` for the full design and `docs/api.md` for the endpoint reference.

## Installation

Requirements: Node.js ≥ 22.5 (for `node:sqlite`), npm ≥ 10.

```bash
git clone <this-repo> fight-finder
cd fight-finder
npm install
```

Development:

```bash
npm run seed            # optional: demo users/communities/events (password: password123)
npm run dev:server      # API on http://localhost:8080
npm run dev:web         # web on http://localhost:5173 (proxies /api -> :8080)
```

Production build & run (serves API + built web on one origin):

```bash
npm run build
npm run start           # http://localhost:8080
```

Or run the server alone and host `web/dist` behind your static server/nginx (see
`docs/deployment.md`).

## Development setup

- Configure via `server/.env.example` (copy to `.env`; gitignored).
- Set `FIGHT_FINDER_JWT_SECRET` (>= 32 chars) in any non-local environment.
- Commands:

| Script | What |
|---|---|
| `npm run dev:server` | tsx watch, API with hot reload |
| `npm run dev:web` | Vite dev server with /api proxy |
| `npm run build` | build server + web |
| `npm run start` | run built server (serves web/dist if present) |
| `npm run test -w server` | Vitest unit + integration tests |
| `npm run typecheck` | tsc --noEmit for server + web |
| `npm run lint` | ESLint (flat config) |
| `npm run seed` | seed dev database |

## Environment variables

Server (`server/.env.example`):

- `PORT` (default 8080)
- `FIGHT_FINDER_DB` — SQLite path (default `./fight-finder.db`)
- `FIGHT_FINDER_JWT_SECRET` — **required in production**, >= 32 chars (dev fallback exists but is refused in prod)
- `FIGHT_FINDER_ACCESS_TTL` (default `15m`), `FIGHT_FINDER_REFRESH_TTL_SEC` (default 30 days)
- `FIGHT_FINDER_RATE_WINDOW_MS` / `FIGHT_FINDER_RATE_MAX` — global per-IP rate limit
- `TRUST_PROXY=1` when behind a reverse proxy (correct client IPs for rate limiting)

Web: no required env vars (relative `/api/v1` base URL; dev proxy in `vite.config.ts`).

## Usage

1. **Sign up** with email, password (>= 10 chars), nickname and birth date (18+ enforced).
2. **Complete your fighter profile** (primary discipline, level, weight, availability) — this
   unlocks matching and discovery relevance.
3. **Discover** fighters with filters; open a profile; use **Invite to spar** to send a structured
   request (message, ruleset, venue, gear) and acknowledge the safety agreement.
4. The invited fighter **accepts** (creates a match) or declines/cancels. Accepted pairs can chat.
5. **Crews** for club/community feel: create/join, discuss threads.
6. **Events** for organized activity: browse, register (waitlist when full), cancel.
7. Use **block/report** anytime; blocks are immediate and effective across discovery, requests,
   chat and matches.
8. **Delete your account** anytime (API: `DELETE /api/v1/auth/account` with password
   re-confirmation). Tokens are revoked, your email is freed, and communities you own are handed
   to the oldest member (or removed if you're the only member).

## Roadmap

- **Now (0.1.x):** this MVP (auth, discovery with distance bands, matching engine, consent-based
  sparring, chat, crews/forum, events + registrations, moderation/blocks/reports, notifications, PWA).
- **Next:** map view for clubs/events (list view stays primary), women-only visibility,
  post-session private feedback, reconfirmation reminders, push notifications, admin review queue for reports, participation stats/reliability.
- **Later:** competition opponent-interest listings (with "not sanctioned" notice), club
  verification/announcement tools, external registration links, calendar export, native WebView
  packaging only if a PWA is insufficient.

## Contributing

See `CONTRIBUTING.md`. By participating you agree to the code of conduct and safety rules:
contact sport only for adults; never use the platform to arrange unsupervised fights; harassment,
doxxing and intimidation are not allowed and are reportable. Reports are reviewed by moderators
(staffed operationally; the MVP stores reports and blocks for review).

## Documentation & wiki

- In-repo docs: `docs/architecture.md`, `docs/api.md`, `docs/design-system.md`, `docs/security.md`,
  `docs/deployment.md`, `docs/android-packaging.md`, `docs/research.md`.
- GitHub Wiki (`/wiki`): guided walkthrough (Home, Getting Started, Architecture, API, Matching
  Engine, Safety & Consent, Deployment, Android & PWA, Contributing, Roadmap, FAQ), mirrored in
  `docs/wiki/`. To publish it once: open the repo's **Wiki** tab → create the first page (Home),
  then run `bash scripts/publish-wiki.sh` (clones the wiki repo, copies pages, commits, pushes).

## License

MIT — see `LICENSE`. © 2026 GVIXR and Fight Finder contributors.

## Disclaimer

This software is provided "as is", without warranty of any kind. It is a coordination tool, not an
authority on safety, legality, sanctions or medical clearance. You are responsible for the venue,
supervision, ruleset and equipment of any sparring or event. Combat sports carry injury risk; train
responsibly with qualified supervision. Before any public deployment or commercial use, obtain
legal review (liability, privacy/age assurance, local combat-sports rules) and implement the
operational safety process (moderation staffing, review SLAs, incident handling). Research and
priorities are documented in `docs/research.md` (including its "not verified" list).