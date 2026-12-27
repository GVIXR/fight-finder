# Architecture — Fight Finder

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

## Overview

Fight Finder is a two-application monorepo: a REST API (Express + TypeScript) and a React PWA
(Vite). The API is the single source of truth: the web app talks to `/api/v1` only, and the API
also serves the built web app for single-origin deployment.

```
web/                     server/
├─ src/                  ├─ src/
│  ├─ pages/             │  ├─ routes/       (auth, fighters, matching, sparring, communities,
│  ├─ components.tsx     │  │                events, messages, moderation, notifications)
│  ├─ api.ts             │  ├─ auth/          (scrypt passwords, JWT/refresh rotation)
│  ├─ format.ts          │  ├─ db/            (migrations, seed)
│  └─ styles.css         │  ├─ lib/           (matching engine, weight classes, geo, http helpers)
│  └─ App.tsx            │  └─ middleware/    (auth guard, rate limit, error handler)
└─ public/               └─ test/             (unit + integration)
   manifest/sw/icons
```

## Data model (SQLite, versioned via `PRAGMA user_version`)

Core tables (`server/src/db/migrate.ts`, v1):

- `users` — credentials (password_hash via scrypt), profile fields, **coarse optional lat/lng**,
  birth_date (never returned to other users), organizer flag.
- `fighter_profiles` — 1:1 with user; disciplines/preferred_styles/training_types/availability as
  JSON arrays; looking_for_sparring flag; safety notes.
- `refresh_tokens` — opaque refresh tokens stored **hashed** (SHA-256), rotatable/revocable.
- `sparring_requests` — the consent artifact: requester/addressee, message, ruleset, venue,
  gear, safety_ack, status (pending/accepted/declined/cancelled/expired), timestamps, expiry.
- `sparring_matches` — created on acceptance (request_id unique), status active/ended.
- `communities`, `community_members` (roles), `forum_threads`, `forum_posts`.
- `events`, `event_registrations` (status registered/waitlist, weight) — capacity enforced at
  insert time; registration_status open/closed.
- `blocks` (pair), `reports` (moderation queue), `messages` (consent-gated by accepted request),
  `notifications`.

Relationships are enforced with foreign keys (`PRAGMA foreign_keys = ON`); deletes cascade where
appropriate. Users are never deleted automatically by the MVP (no account deletion endpoint yet —
documented as roadmap).

## Authentication & sessions

- Register/login: scrypt hash (node:crypto, N=16384, r=8, p=1, 16-byte salt, 64-byte key).
- Access token: HS256 JWT (`jose`), 15 min default, subject = user id.
- Refresh token: 256-bit opaque, stored hashed; rotation on use (old revoked); reuse → invalid.
- `requireAuth` middleware verifies the Bearer JWT and attaches `req.user`.
- Logout revokes all refresh tokens for the user (client also clears storage).
- In production, `FIGHT_FINDER_JWT_SECRET` must be set (>= 32 chars) or the server refuses to boot.

## Matching engine (`server/src/lib/matching.ts`)

Pure functions, no I/O:

- Inputs: two `MatchProfileInput` (disciplines, primary, skill level, weight, preferred styles,
  availability slots, coarse coords).
- Scoring: discipline overlap (35%), skill parity (25%), weight compatibility (20% — uses weight
  classes + 20% relative-gap guard), distance (12% — haversine, only when both have coords),
  schedule overlap (8%).
- Output: 0–100 total + normalized breakdown + flags (`skill-gap`, `weight-gap`, `far-away`,
  `no-schedule-overlap`) for explainability.
- `rankCandidates` sorts candidates; routes strip raw distance from API responses (privacy).

## Privacy & location rules

- Users may set city/region/country and optionally coarse lat/lng (rounded to ~0.01° ≈ 1 km on write).
- Public profiles never include coordinates, email, or birth date.
- Discovery/matching responses expose **distance bands**, not km; the server computes km internally.
- Exact coordinates are used only server-side for distance/filters and matching.
- Messaging/venue details are not exposed publicly; events/clubs may show a venue name (public info).

## Consent & safety flows (server-enforced)

- **Sparring request:** 18+ both sides; not blocked either way; no duplicate pending pair (both
  directions); safety ack required; expiry after 7 days (checked on accept).
- **Accept/decline/cancel:** only the addressee can accept/decline; only the requester can cancel
  while pending. Accept creates `sparring_matches`.
- **Messaging:** allowed only if an accepted request exists between the pair and neither blocked
  the other; blocked pairs also end active matches.
- **Events:** 18+ to create/register; capacity enforced (registered vs waitlist); registration
  lists organizer-only; unregister allowed.
- **Communities:** join/leave any member; thread/posts require membership; post deletion allowed
  for author or owner/moderator.
- **Block:** inserts both-direction effect (checks either way in queries) and ends active matches.
- **Report:** stored with reason/details for moderator review (MVP has no automated actioning).

## API surface (summary)

Auth: register/login/refresh/me. Fighters: discovery (filters, pagination, distance bands),
profile read/update (upsert), public fields. Matching: ranked candidates. Sparring: send/accept/
decline/cancel/list/matches/end. Messages: conversations, history (read-marking), send. Communities:
list/create/detail/join/leave/threads/posts + post deletion. Events: list/create/detail/register/
unregister/registrations (organizer). Moderation: blocks (add/list/unblock)/reports. Notifications:
list/read-all.

Full endpoint reference: `docs/api.md`.

## Deployment topology (MVP)

Single origin: Node process serves `/api/v1/*` and `web/dist` (SPA fallback) with SQLite on local
disk or a volume; reverse proxy optional (set `TRUST_PROXY=1`). Migrations run at boot. Production
notes (env, backups, reverse proxy, limitations incl. single-instance SQLite): `docs/deployment.md`.

## Android

MVP is a PWA (installable; service worker caches the shell; API/messages are network-backed).
Android packaging via Trusted Web Activity (Bubblewrap) is documented in
`docs/android-packaging.md`; no native Android app is produced in this MVP.