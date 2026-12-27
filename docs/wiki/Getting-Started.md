# Getting Started

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

Requirements: Node.js ≥ 22.5 (uses `node:sqlite`), npm ≥ 10.

## Run locally (development)

```bash
git clone https://github.com/GVIXR/fight-finder.git
cd fight-finder
npm install
npm run seed            # optional: demo users/communities/events (password: password123)
npm run dev:server      # API on http://localhost:8080
npm run dev:web         # web on http://localhost:5173 (proxies /api -> :8080)
```

## Run locally (production build, single origin)

```bash
npm ci
npm run build
npm run start           # serves API + web/dist on http://localhost:8080
```

Set `FIGHT_FINDER_JWT_SECRET` (>= 32 chars) for anything beyond local dev. The dev fallback exists
but is refused in production (see `docs/deployment.md`).

## First steps (as a new user)

1. **Sign up** with email, password (>= 10 chars), nickname, and birth date (18+ enforced).
2. **Complete your fighter profile** (primary discipline, level, weight, availability) — this
   unlocks matching and discovery relevance.
3. **Discover** fighters with filters; open a profile; use **Invite to spar** to send a structured
   request (message, ruleset, venue, gear) and acknowledge the safety agreement.
4. The invited fighter **accepts** (creates a match) or declines/cancels. Accepted pairs can chat.
5. **Crews** for club/community feel: create/join, discuss threads.
6. **Events** for organized activity: browse, register (waitlist when full), cancel.
7. Use **block/report** anytime; blocks are immediate and effective across discovery, requests,
   chat and matches.
8. **Delete your account** anytime (`DELETE /api/v1/auth/account` with password re-confirmation).

## Demo data (seed)

`npm run seed` creates demo users (e.g. `bagas@example.com` / `password123`), communities, and
upcoming events. It is dev-only; never run it against production data.

## Common commands

| Script | What |
|---|---|
| `npm run dev:server` / `npm run dev:web` | dev servers (API + web with proxy) |
| `npm run build` | build server + web |
| `npm run start` | run built server (serves web/dist if present) |
| `npm run test -w server` | Vitest unit + integration tests |
| `npm run typecheck` / `npm run lint` | typecheck / lint (must be green) |

See `docs/setup.md`-style details in `docs/deployment.md` and `README.md`.