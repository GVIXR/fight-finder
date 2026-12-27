# Architecture

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

```
Browser/PWA (React)  ──HTTP/JSON──►  API (Express + TypeScript, /api/v1)
                                        │
                        ┌───────────────┼────────────────┐
                        ▼               ▼                ▼
                   node:sqlite DB   Auth (JWT)     Matching engine (pure fns)
                   (migrations)     scrypt hashes   consent + validation
```

## Applications

- `web/` — React 19 + TypeScript + Vite PWA (mobile-first, custom design system, no UI framework).
- `server/` — Express 4 + TypeScript API, `node:sqlite` (WAL, FKs, migrations via `PRAGMA user_version`).
- `packages/shared` — none in this MVP; shared concerns live in `server/src/lib` and are imported by
  the web app only where trivial (formatting).

## Data model (v1, `server/src/db/migrate.ts`)

- `users` — credentials (scrypt hash), profile fields, **coarse optional lat/lng**, birth_date
  (never returned to other users), organizer flag.
- `fighter_profiles` — 1:1 with user; disciplines/styles/training types/availability as JSON.
- `refresh_tokens` — opaque tokens stored **hashed** (SHA-256), rotatable/revocable.
- `sparring_requests` — the consent artifact (requester/addressee, message, ruleset, venue, gear,
  safety_ack, status pending/accepted/declined/cancelled/expired, expiry).
- `sparring_matches` — created on acceptance (request_id unique), active/ended.
- `communities`, `community_members` (roles), `forum_threads`, `forum_posts`.
- `events`, `event_registrations` (registered/waitlist, weight) — capacity enforced atomically
  (single `INSERT … SELECT … CASE … RETURNING`), UNIQUE(event_id, user_id).
- `blocks` (pair), `reports`, `messages` (consent-gated), `notifications`.

FK behavior on user deletion: most user-referencing tables cascade (tokens, requests, matches,
messages, reports, memberships, threads/posts, organized events, notifications). Communities owned
by a deleted user are transferred to the oldest member (or removed if empty) before the user row
is deleted.

## Authentication & sessions

- Register/login: scrypt (N=16384, r=8, p=1, 16-byte salt, 64-byte key).
- Access token: HS256 JWT (`jose`), 15 min default, subject = user id; `requireAuth` verifies and
  attaches the caller; object-level authz happens per route/owner.
- Refresh token: 256-bit opaque, stored hashed; rotation on use (old revoked); reuse → invalid.
- Logout revokes all refresh tokens for the user. Account deletion revokes everything by removal.

## Consent & safety flows (server-enforced)

- **Sparring request:** 18+ both sides; not blocked either way; no duplicate pending pair (both
  directions); safety ack required; expiry after 7 days (checked on accept).
- **Accept/decline/cancel:** only the addressee can accept/decline; only the requester can cancel
  while pending. Accept creates `sparring_matches`.
- **Messaging:** allowed only if an accepted request exists between the pair and neither blocked
  the other; blocked pairs also end active matches.
- **Events:** 18+ to create/register; capacity enforced atomically (waitlist beyond capacity);
  registration lists organizer-only; unregister allowed.
- **Communities:** join/leave any member; thread/posts require membership; post deletion allowed
  for author or owner/moderator; deleting an account hands ownership to the oldest member.
- **Block:** symmetric effect in queries and ends active matches.
- **Report:** stored with reason/details for moderator review (MVP has no automated actioning).

## Privacy & location rules

- Public profiles never include email, birth date, or coordinates.
- Discovery/matching responses expose **distance bands**, not km/coords; the server computes km
  internally. Coordinates are rounded (~1 km) on write and used server-side only.
- Request bodies bounded (128 kb JSON); no request bodies logged.

## API surface

Auth (`/auth`): register/login/refresh/me/delete-account. Fighters: discovery (filters,
pagination, distance bands), profile read/update, public card. Matching: ranked candidates.
Sparring: send/accept/decline/cancel/list/matches/end. Messages: conversations/history/send.
Communities: list/create/detail/join/leave/threads/posts + post deletion. Events: list/create/
detail/register/unregister/registrations (organizer). Moderation: blocks/reports. Notifications:
list/read-all. Full reference: `docs/api.md` and the [API](API.md) page.

## Deployment topology (MVP)

Single origin: Node serves `/api/v1/*` and `web/dist` (SPA fallback) with SQLite on persistent
storage; reverse proxy optional (`TRUST_PROXY=1`). Migrations run at boot. See
[Deployment](Deployment.md) and `docs/deployment.md`.