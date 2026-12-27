# Fight Finder — Supabase Migration Inventory (Stage 0)

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Agent A — Repository & Data Research**
**Status:** blueprint only. No application code, database, Supabase project, or deployment was changed.
**Baseline:** `ff5b837` (main), 2026-12-24.
**Source of truth:** `dev.db` (SQLite, `PRAGMA user_version = 5`) and the schema/migration definitions in `server/src/db/migrate.ts`.
**Target project:** `wtyrfguedysnuawqgnit` (`https://wtyrfguedysnuawqgnit.supabase.co`), PostgreSQL 17.12, read-only role `supabase_read_only_user`.

> **Target project state (verified read-only):** the `public` schema currently contains **0 application tables/views**. Only Supabase-managed schemas exist (`auth`, `storage`, `realtime`, `vault`, `extensions`). There are no app migrations or app rows in this project. The schema below is therefore the current application schema to be re-created in Supabase; it is not a description of existing Supabase data.

---

## 1. Scope and method

- Read-only audit of the repository and the Supabase project. No SQL writes, no migrations, no project changes.
- 125 `db.prepare(...)` call sites were inventoried across 19 files: 96 in route files, 16 in auth/lib, 1 notification insert in `routes/context.ts`, 1 migration helper, 1 admin seed script, and 10 seed queries.
- Route files were read in full. `server/src/db/seed.ts` and `server/src/bin/make-admin.ts` are fixtures/operators, not product paths.
- The runtime enables `PRAGMA foreign_keys = ON` and WAL in `server/src/db/client.ts`. A raw read-only connection reports `foreign_keys = 0` because that pragma is per-connection; cascade behavior must be tested through the app or with the pragma enabled.

### 1.1 Data volume observed in `dev.db` (local fixture, not proof of production)

| Table | Rows | Table | Rows |
|---|---:|---|---:|
| users | 46 | messages | 0 |
| fighter_profiles | 46 | notifications | 1 |
| refresh_tokens | 79 | reports | 2 |
| password_reset_tokens | 14 | communities | 1 |
| email_verification_tokens | 2 | community_members | 5 |
| events | 2 | forum_threads | 1 |
| event_registrations | 1 | forum_posts | 0 |
| sparring_requests | 0 | sparring_matches | 0 |
| blocks | 0 | | |

This looks like seeded development data. The production source (if any) is not identified in the repository.

---

## 2. SQLite schema inventory

### 2.1 Table summary

| Table | Primary key | Foreign keys | Explicit indexes | Dev rows |
|---|---|---|---|---|
| `users` | `id` | — | `sqlite_autoindex_users_1` (email), `_2` (nickname), `idx_users_city` | 46 |
| `fighter_profiles` | `user_id` → `users.id` CASCADE | `users` | `idx_fighter_discipline` | 46 |
| `refresh_tokens` | `id` | `users.id` CASCADE | `idx_refresh_user` | 79 |
| `sparring_requests` | `id` | `requester_id`, `addressee_id` → `users.id` CASCADE | `idx_sparring_addressee`, `idx_sparring_requester` | 0 |
| `sparring_matches` | `id` | `request_id` → `sparring_requests.id` CASCADE UNIQUE; `a_id`, `b_id` → `users.id` CASCADE | autoindex on `request_id` | 0 |
| `communities` | `id` | `owner_id` → `users.id` SET NULL | autoindex on `slug` | 1 |
| `community_members` | (`community_id`, `user_id`) | both → parents CASCADE | autoindex | 5 |
| `forum_threads` | `id` | `community_id` → `communities.id` CASCADE; `author_id` → `users.id` CASCADE | — | 1 |
| `forum_posts` | `id` | `thread_id` → `forum_threads.id` CASCADE; `author_id` → `users.id` CASCADE | — | 0 |
| `events` | `id` | `organizer_id` → `users.id` CASCADE; `community_id` → `communities.id` SET NULL | `idx_events_city_start` | 2 |
| `event_registrations` | `id` | `event_id` → `events.id` CASCADE; `user_id` → `users.id` CASCADE | autoindex (`event_id`,`user_id`) | 1 |
| `blocks` | (`blocker_id`, `blocked_id`) | both → `users.id` CASCADE | autoindex | 0 |
| `reports` | `id` | `reporter_id` → `users.id` CASCADE; `resolved_by` has **no FK** | — | 2 |
| `messages` | `id` | `sender_id`, `recipient_id` → `users.id` CASCADE | `idx_messages_sender`, `idx_messages_recipient` | 0 |
| `notifications` | `id` | `user_id` → `users.id` CASCADE | `idx_notifications_user` | 1 |

`sqlite_sequence` exists because of `AUTOINCREMENT`; it is internal, not an entity.

### 2.2 Columns

**users** — `id` INTEGER PK AUTOINCREMENT; `email` TEXT NOT NULL UNIQUE; `password_hash` TEXT NOT NULL; `nickname` TEXT NOT NULL UNIQUE; `bio` TEXT NOT NULL DEFAULT ''; `city`, `region`, `country` TEXT NOT NULL DEFAULT ''; `lat`, `lng` REAL nullable (coarse, user-supplied); `birth_date` TEXT NOT NULL (YYYY-MM-DD); `is_organizer` INTEGER NOT NULL DEFAULT 0; `created_at`, `updated_at` TEXT NOT NULL DEFAULT datetime('now'); `is_admin` INTEGER NOT NULL DEFAULT 0 (v3); `suspended_until` TEXT nullable (v3); `email_verified_at` TEXT nullable (v5).

**fighter_profiles** — `user_id` INTEGER PK FK `users.id` ON DELETE CASCADE; `primary_discipline` TEXT NOT NULL; `disciplines` TEXT NOT NULL DEFAULT '[]'; `skill_level` TEXT NOT NULL; `experience_years` INTEGER NOT NULL DEFAULT 0; `weight_kg`, `height_cm` REAL nullable; `preferred_styles`, `training_types`, `availability` TEXT NOT NULL DEFAULT '[]' (JSON arrays as text); `looking_for_sparring` INTEGER NOT NULL DEFAULT 1; `about_safety` TEXT NOT NULL DEFAULT ''; `updated_at` TEXT NOT NULL DEFAULT datetime('now').

**refresh_tokens** — `id` INTEGER PK AUTOINCREMENT; `user_id` INTEGER NOT NULL FK `users.id` CASCADE; `token_hash` TEXT NOT NULL (**no UNIQUE constraint**); `expires_at` TEXT NOT NULL (ISO UTC); `revoked` INTEGER NOT NULL DEFAULT 0; `created_at` TEXT NOT NULL DEFAULT datetime('now'). Index `idx_refresh_user(user_id, revoked)`.

**sparring_requests** — `id` INTEGER PK AUTOINCREMENT; `requester_id`, `addressee_id` INTEGER NOT NULL FK `users.id` CASCADE; `message` TEXT NOT NULL DEFAULT ''; `ruleset` TEXT NOT NULL DEFAULT 'light-contact'; `gear_required` TEXT NOT NULL DEFAULT '[]'; `venue_type` TEXT NOT NULL DEFAULT 'gym'; `safety_ack` INTEGER NOT NULL DEFAULT 0; `status` TEXT NOT NULL DEFAULT 'pending'; `created_at`, `expires_at` TEXT NOT NULL; `responded_at` TEXT nullable. Indexes `(addressee_id, status)`, `(requester_id, status)`.

**sparring_matches** — `id` INTEGER PK AUTOINCREMENT; `request_id` INTEGER NOT NULL UNIQUE FK `sparring_requests.id` ON DELETE CASCADE; `a_id`, `b_id` INTEGER NOT NULL FK `users.id` CASCADE; `status` TEXT NOT NULL DEFAULT 'active'; `created_at` TEXT NOT NULL DEFAULT datetime('now'). No `a_id <> b_id` check.

**communities** — `id` INTEGER PK AUTOINCREMENT; `slug` TEXT NOT NULL UNIQUE; `name` TEXT NOT NULL; `description` TEXT NOT NULL DEFAULT ''; `city`, `region`, `country` TEXT NOT NULL DEFAULT ''; `disciplines` TEXT NOT NULL DEFAULT '[]'; `owner_id` INTEGER nullable FK `users.id` ON DELETE SET NULL; `created_at` TEXT NOT NULL DEFAULT datetime('now').

**community_members** — `community_id` INTEGER NOT NULL FK `communities.id` CASCADE; `user_id` INTEGER NOT NULL FK `users.id` CASCADE; `role` TEXT NOT NULL DEFAULT 'member'; `joined_at` TEXT NOT NULL DEFAULT datetime('now'); PK (`community_id`, `user_id`).

**forum_threads** — `id` INTEGER PK AUTOINCREMENT; `community_id` INTEGER NOT NULL FK `communities.id` CASCADE; `author_id` INTEGER NOT NULL FK `users.id` CASCADE; `title` TEXT NOT NULL; `body` TEXT NOT NULL DEFAULT ''; `created_at` TEXT NOT NULL DEFAULT datetime('now').

**forum_posts** — `id` INTEGER PK AUTOINCREMENT; `thread_id` INTEGER NOT NULL FK `forum_threads.id` CASCADE; `author_id` INTEGER NOT NULL FK `users.id` CASCADE; `body` TEXT NOT NULL; `created_at` TEXT NOT NULL DEFAULT datetime('now').

**events** — `id` INTEGER PK AUTOINCREMENT; `organizer_id` INTEGER NOT NULL FK `users.id` CASCADE; `community_id` INTEGER nullable FK `communities.id` ON DELETE SET NULL; `title`, `description`, `discipline`, `format`, `ruleset`, `venue_name`, `city`, `region`, `country` TEXT (description/ruleset/venue/city-region default '' where applicable); `lat`, `lng` REAL nullable; `starts_at` TEXT NOT NULL; `ends_at` TEXT nullable; `capacity` INTEGER NOT NULL DEFAULT 50; `registration_status` TEXT NOT NULL DEFAULT 'open'; `safety_requirements` TEXT NOT NULL DEFAULT '[]'; `created_at` TEXT NOT NULL DEFAULT datetime('now'). Index `(city, starts_at)`.

**event_registrations** — `id` INTEGER PK AUTOINCREMENT; `event_id` INTEGER NOT NULL FK `events.id` CASCADE; `user_id` INTEGER NOT NULL FK `users.id` CASCADE; `weight_kg` REAL nullable; `status` TEXT NOT NULL DEFAULT 'registered'; `created_at` TEXT NOT NULL DEFAULT datetime('now'); UNIQUE (`event_id`, `user_id`).

**blocks** — `blocker_id`, `blocked_id` INTEGER NOT NULL FK `users.id` CASCADE; `created_at` TEXT NOT NULL DEFAULT datetime('now'); PK (`blocker_id`, `blocked_id`). No `blocker_id <> blocked_id` check.

**reports** — `id` INTEGER PK AUTOINCREMENT; `reporter_id` INTEGER NOT NULL FK `users.id` CASCADE; `target_kind` TEXT NOT NULL; `target_id` INTEGER NOT NULL (**no FK; polymorphic**); `reason` TEXT NOT NULL; `details` TEXT NOT NULL DEFAULT ''; `status` TEXT NOT NULL DEFAULT 'open'; `created_at` TEXT NOT NULL DEFAULT datetime('now'); `resolved_by` INTEGER nullable (**no FK**); `resolved_at` TEXT nullable.

**messages** — `id` INTEGER PK AUTOINCREMENT; `sender_id`, `recipient_id` INTEGER NOT NULL FK `users.id` CASCADE; `body` TEXT NOT NULL; `read_at` TEXT nullable; `created_at` TEXT NOT NULL DEFAULT datetime('now'). Indexes `(sender_id, recipient_id)`, `(recipient_id, read_at)`. No `sender_id <> recipient_id` check (app enforces).

**notifications** — `id` INTEGER PK AUTOINCREMENT; `user_id` INTEGER NOT NULL FK `users.id` CASCADE; `type` TEXT NOT NULL; `payload` TEXT NOT NULL DEFAULT '{}'; `read_at` TEXT nullable; `created_at` TEXT NOT NULL DEFAULT datetime('now'). Index `(user_id, read_at)`.

### 2.3 Timestamp and encoding notes

- `created_at` / `updated_at` / `responded_at` / `expires_at` (sparring) / `suspended_until` / `email_verified_at` / `resolved_at`: TEXT ISO-8601 UTC produced by SQLite `datetime('now')` (format `YYYY-MM-DD HH:MM:SS`, no timezone suffix).
- `password_reset_tokens.expires_at` and `email_verification_tokens.expires_at`: INTEGER epoch **milliseconds** (`Date.now() + TTL`), despite the column type being INTEGER. TTLs: reset 1 hour, email verification 24 hours.
- `refresh_tokens.expires_at`: TEXT ISO UTC (`new Date(...).toISOString()`).
- Boolean-ish state is INTEGER 0/1: `is_organizer`, `is_admin`, `safety_ack`, `looking_for_sparring`, `revoked`, `event_registrations.status` is a text status, not boolean.
- JSON is stored as text in `fighter_profiles.disciplines/preferred_styles/training_types/availability`, `communities.disciplines`, `events.safety_requirements`, `sparring_requests.gear_required`, `notifications.payload`. The app parses defensively and falls back to defaults.

---

## 3. Relations, constraints, and integrity gaps

### 3.1 Relationship map

- `users` 1–1 `fighter_profiles`.
- `users` 1–N `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `sparring_requests` (as requester and addressee), `sparring_matches` (as a_id/b_id), `communities` (owner), `community_members`, `forum_threads`, `forum_posts`, `events` (organizer), `event_registrations`, `blocks` (both sides), `reports` (reporter; `resolved_by` optional), `messages` (sender/recipient), `notifications`.
- `communities` 1–N `community_members`, `forum_threads`, `events` (community).
- `forum_threads` 1–N `forum_posts`.
- `events` 1–N `event_registrations`.
- `sparring_requests` 1–0/1 `sparring_matches` (one match per request via UNIQUE).
- `sparring_matches` is the messaging gate together with an accepted `sparring_requests` row.

### 3.2 Integrity gaps to carry into the target design (or explicitly decide to fix)

1. `reports.target_id` is polymorphic with no FK; `reports.resolved_by` has no FK. Target needs a clear policy: separate report targets, composite checks, or a validated target reference.
2. No `check (blocker_id <> blocked_id)` on `blocks`, no `check (a_id <> b_id)` on `sparring_matches`, no `check (sender_id <> recipient_id)` on `messages`; the app enforces some of these, but the database does not.
3. `refresh_tokens.token_hash` is NOT NULL but not UNIQUE and has no index on the lookup column. Rotation/reuse logic depends on a hash lookup; a unique constraint and index are appropriate in the target.
4. No constraint that `events.ends_at > starts_at`, `capacity > 0`, or a constrained `registration_status` domain; the app validates some of this.
5. No constraint that `event_registrations.weight_kg` is positive/within a range; the app validates on write.
6. No constraint on `users.birth_date` format or age; the app validates registration and 18+ for contact-sport actions. The target should enforce a valid date and consider an age check in RPC/trigger if required.
7. `communities.owner_id` can be NULL (SET NULL) while the owner membership may remain; deleting an owner does not automatically transfer ownership in the schema (the app handles transfer on account deletion). Clarify target behavior.
8. `community_members.role` is free text; the app writes `owner`/`member`, while moderation code checks `moderator`, but no flow grants `moderator`. Either remove the role or add a grant/permission model.
9. No uniqueness on `refresh_tokens.token_hash`; no uniqueness on `reports` dedupe; no rate-limit tables (rate limiting appears to be middleware-level).
10. SQLite `AUTOINCREMENT` avoids rowid reuse; Postgres identity/uuid behavior differs. Do not assume ID monotonicity or reuse semantics.

### 3.3 Delete/cascade behavior (runtime, with `foreign_keys = ON`)

- Deleting a user cascades: profile, refresh tokens, email/reset tokens, sparring requests and matches (both sides), community memberships, forum threads/posts, events organized, event registrations, blocks (both sides), reports reported (reporter), messages (both sides), notifications. Communities owned by the user are **not** cascaded by the schema; the app transfers ownership to the oldest member or deletes the community if none.
- Deleting a community cascades memberships/threads/posts and sets `events.community_id` NULL.
- Deleting an event cascades registrations.
- Deleting a sparring request cascades its match (and vice versa via request FK).
- Deleting a report is not performed by the app; resolving changes status.
- `ON DELETE SET NULL` applies to `communities.owner_id` and `events.community_id`.

---

## 4. SQLite-specific SQL and target mapping

| SQLite construct | Where used | PostgreSQL target |
|---|---|---|
| `datetime('now')` | defaults/events/sparring/messages/notifications | `timestamptz NOT NULL DEFAULT now()` (store UTC) |
| `datetime('now','+7 days')` | sparring request expiry | `now() + interval '7 days'` |
| `INTEGER PRIMARY KEY AUTOINCREMENT` | all single-column IDs | `uuid` PK (recommended for public/aggregate IDs) or `GENERATED ALWAYS AS IDENTITY`; decide per table |
| `lastInsertRowid` | all inserts | `RETURNING id` |
| `INSERT OR IGNORE` | community join | `ON CONFLICT DO NOTHING` |
| `ON CONFLICT(user_id) DO UPDATE SET ... excluded.*` | fighter profile upsert | native `ON CONFLICT ... DO UPDATE` |
| `rowid` | account-deletion community heir selection | use `joined_at, user_id` ordering (rowid is not a stable business key) |
| JSON text + `LIKE '%\"discipline\"%'` | fighter discovery | `jsonb` with `@>` / `?`, or GIN index; avoid text matching |
| INTEGER booleans | many | `boolean` with `NOT NULL DEFAULT false`, or keep smallint with check |
| TEXT ISO timestamps | most timestamps | `timestamptz` |
| INTEGER epoch ms | token expiry | `timestamptz` (convert) or bigint epoch with explicit unit |
| `PRAGMA user_version` | migration tracking | Supabase migrations table / a versioned migration tool |
| `LIKE` for search | communities/fighters | `ILIKE` or `lower()` indexes; note case sensitivity |
| `REAL` | weight/height/coordinates | `double precision` (or `numeric` for weight); keep coarse coordinates |

---

## 5. Query inventory

### 5.1 Call sites by file

| File | `.prepare` sites | Purpose / tables |
|---|---:|---|
| `auth/tokens.ts` | 4 | insert refresh token; lookup by hash; revoke by id; revoke all by user |
| `lib/email-verification.ts` | 4 | insert token; lookup by hash; mark used; set `email_verified_at` |
| `lib/password-reset.ts` | 4 | insert token; lookup; mark used; delete refresh tokens |
| `lib/users.ts` | 4 | get user; get profile; check suspension; check block |
| `routes/admin.routes.ts` | 5 | list reports; get report; suspend user; resolve report |
| `routes/auth.routes.ts` | 13 | register/login/refresh/me/account; email/nickname checks; profile creation; token issuance; community transfer/delete |
| `routes/communities.routes.ts` | 25 | list/search/create/get community; join/leave; threads/posts; counts; moderation delete; notifications |
| `routes/events.routes.ts` | 13 | list/create/get/register/unregister/registrations; capacity count; organizer lookup |
| `routes/fighters.routes.ts` | 4 | discovery query; profile upsert; public profile; update me; nickname check |
| `routes/matching.routes.ts` | 1 | candidate IDs (`looking_for_sparring`, discipline, not self) |
| `routes/messages.routes.ts` | 7 | conversations; last message; unread count; mark read; send; accepted-match check |
| `routes/moderation.routes.ts` | 6 | list blocks; block; unblock; report; match ending on block |
| `routes/notifications.routes.ts` | 2 | list notifications; read all |
| `routes/password-reset.routes.ts` | 3 | forgot/reset/verify/resend; user lookup; token create/consume |
| `routes/sparring.routes.ts` | 17 | request create/list/accept/decline/cancel; matches/end; lookup; notifications |
| `routes/context.ts` | 1 | insert notification |
| `db/client.ts` | 1 | migration apply / `user_version` |
| `bin/make-admin.ts` | 1 | operator script |
| `db/seed.ts` | 10 | seed fixture |

### 5.2 Route → domain coverage

- **Auth:** register, login, refresh, `/me`, delete account, forgot/reset password, verify email, resend verification.
- **Fighters/discovery:** filtered list, public profile, upsert profile, patch profile/location; distance bands only.
- **Matching:** candidate list by discipline/availability/looking-for; ranking in `lib/matching.ts`.
- **Sparring:** request, inbox/outbox, accept/decline/cancel, active matches, end match; consent/adult/email-verified/blocked/TTL checks.
- **Messages:** conversations, thread, unread, mark read, send (accepted sparring only).
- **Events:** list/create/get/register/unregister/registrations; atomic capacity insert with waitlist.
- **Communities/forum:** list/search/create/get, join/leave, threads/posts, moderation delete.
- **Moderation:** blocks/unblocks, reports.
- **Admin:** list reports, resolve/dismiss/suspend.
- **Notifications:** list/read-all.

### 5.3 Authorization pattern

Most product routes use `requireUser` (JWT subject → DB user) plus explicit checks in the route: `isBlocked`, `assertAdult`, `email_verified_at`, ownership (`organizer_id`, `addressee_id`, `requester_id`, community membership/role), `is_admin` for admin routes. There is no database-enforced authorization today; the target must move these rules into RLS/RPC or keep a thin API layer with equivalent invariants.

---

## 6. SQLite → PostgreSQL mapping

| SQLite entity | Target guidance | Notes |
|---|---|---|
| `users.id` (INTEGER) | `uuid` PK; Supabase Auth identity is the natural key | Keep `legacy_id bigint UNIQUE` during migration if external references exist. Decide whether app users table becomes `profiles` 1:1 with `auth.users` or a separate `users` table. |
| `fighter_profiles.user_id` | `uuid` FK → users/profiles CASCADE | 1:1; PK becomes `user_id`. |
| `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens` | `uuid` user FK; token hashes as `text`/`bytea`; unique indexes | Token tables may be replaced by Supabase Auth for email verification/reset; refresh may be Supabase session or a custom table. Do not delete legacy rows until cutover acceptance. |
| `sparring_requests` / `sparring_matches` | `uuid` IDs and FKs; `request_id` UNIQUE | Preserve status transitions and TTL semantics; `expires_at timestamptz`. |
| `communities.id`, `community_members` | uuid / composite uuid FKs | Slug unique; owner FK `on delete set null` vs app transfer behavior. |
| `forum_threads` / `forum_posts` | uuid FKs CASCADE | — |
| `events.id`, `event_registrations` | uuid; unique `(event_id, user_id)`; status text/check | Capacity/registration status constraints. |
| `blocks` | composite `(blocker_id, blocked_id)` uuid FKs; check `<>` | Symmetric lookups via OR; consider a unique normalized pair or a view. |
| `reports` | uuid reporter; polymorphic target needs design | No FK on `target_id`/`resolved_by`; resolve with target tables or separate report types. |
| `messages` | uuid sender/recipient FKs; `read_at timestamptz` | Add `sender <> recipient` check; consider message window/retention. |
| `notifications` | uuid user FK; `payload jsonb` | Index `(user_id, read_at)`. |
| All single-column integer IDs | `uuid` or identity | If UUID, all FKs and JSON payloads referencing IDs change; client types must be updated. |
| Integer booleans | `boolean` | Keep app mapping or update queries. |
| JSON text | `jsonb` | Validate shape; indexes for discovery filters. |
| TEXT timestamps | `timestamptz` | Normalize ISO UTC; token expiry milliseconds converted. |
| TEXT enum-ish status/ruleset | `text` + CHECK/enum | Preserve existing values; add constraints only after migration compatibility. |

---

## 7. UUID migration strategy (proposed, requires PO approval)

1. **Freeze and backup.** Snapshot `dev.db`/production SQLite, record table counts, max IDs, and `user_version`; do not delete or modify the old database.
2. **Create target schema** with UUID public keys and `legacy_id bigint NULL UNIQUE` on every migrated table (or a central `id_map(entity, legacy_id, new_id)`). The mapping preserves any external/URL references and lets reconciliation compare old vs new.
3. **Create Supabase Auth users** for each app user (email/nickname mapping). Supabase issues UUIDs; store `legacy_id → auth user id`. This step is constrained by passwords (see §8).
4. **Migrate in FK order:** users/profiles → communities/members → forum → events/registrations → sparring requests/matches → blocks/reports → messages → notifications → tokens (or retire token tables in favor of Auth sessions).
5. **Reconcile:** row counts per table, foreign-key orphan checks, unique violations, timestamp/JSON parse checks, and business-rule spot checks (18+, blocked, capacity, accepted matches). Compare hashes/counts where possible.
6. **Dual-run/read-only comparison** before cutover; keep SQLite read-only as rollback source. Cutover is out of scope for Stage 0.
7. **Rollback:** restore the SQLite backup and keep the target schema; do not drop old data. Because IDs change, client/API compatibility (URLs, cached IDs) must be handled; `legacy_id`/redirect mapping is the mitigation.

**Key constraint:** you cannot reliably import the app's scrypt hash into Supabase Auth as a drop-in. The compatible paths are (a) force password reset/invite for all users, or (b) a temporary verification bridge that never stores plaintext and is security-reviewed. This is a PO/security decision, not a migration-script detail.

---

## 8. Custom authentication and scrypt audit

### 8.1 Password hashing

- Implementation: `server/src/auth/passwords.ts`.
- Format: `scrypt$N$r$p$salt$hash` with base64 salt/hash, six `$` parts.
- Parameters: `N = 16384`, `r = 8`, `p = 1`, `KEY_LEN = 64`, salt = 16 random bytes (`randomBytes(16)`).
- Input normalization: NFKC on the password before hashing/verification.
- Verification: parses parameters from the stored string, runs `scryptSync` with `maxmem = 128 * 1024 * 1024`, compares lengths and uses `timingSafeEqual`.
- Observations: parameters are encoded in the hash, so future parameter changes can coexist; verify uses stored parameters. The hash function itself does not set `maxmem` (Node default applies). No password policy beyond 10–128 chars in Zod; no breached-password check; no per-account lockout (rate limiting is separate).
- Supabase Auth does not consume this exact string as a guaranteed drop-in. Verify against the target Auth version before any attempt; if unsupported, use reset/invite or a reviewed bridge. Never store plaintext or weaken the KDF.

### 8.2 Sessions and tokens

- Access tokens: HS256 JWT, subject = numeric user id, claims `email`, `typ: 'access'`, issued/expiry from `JWT_SECRET` and `ACCESS_TTL` (config). Stateless; no server revocation of access tokens.
- Refresh tokens: opaque 32-byte base64url, stored only as SHA-256 hex; rotated on use; old token revoked; reuse of a revoked token revokes all refresh tokens for the user; expiry checked.
- Refresh endpoint requires both `userId` and the token and checks they match.
- Password reset: single-use token, SHA-256 hash, 1-hour TTL; consuming it deletes all refresh tokens (session reset).
- Email verification: single-use token, SHA-256 hash, 24-hour TTL; consuming it sets `email_verified_at`.
- There is no logout/revoke-access endpoint, no “delete all sessions” beyond reset/account delete, and no refresh-token cleanup job observed.
- Account deletion requires the password and cascades data; owned communities are transferred or deleted.

### 8.3 Auth flows and gaps

- Register: 18+ and ≤120, email/nickname uniqueness, creates `fighter_profiles` with empty discipline and `beginner`, issues tokens. Email verification is not required to register/log in.
- Login: same credentials; no email-verified gate; generic invalid-credentials response.
- `/me`: returns private email, age, exact coarse coordinates, availability, `isAdmin`, `emailVerified`.
- Forgot password: generic response, sends reset only if the email exists; reset updates password and deletes refresh tokens.
- Verify email: token-only; resend requires auth and is generic.
- Suspended users are rejected by `requireUser` on subsequent requests; login itself is not explicitly suspended-checked (the login query does not check `suspended_until`). Confirm intended behavior.
- Rate limiting: middleware with per-route limits; verify storage/backend and whether it is shared across instances.
- Email delivery: custom mailer/SMTP; no provider configured in the repository. Supabase Auth can send its own emails, but templates/redirects/domains must be configured; no paid provider without PO approval.

---

## 9. Business rules that must be preserved

1. **18+:** registration rejects under 18 or over 120; sparring requests and event registration require 18+; contact-sport features are adult-only.
2. **Email verification:** required to send sparring requests and register for events; not required to register/log in. Verification tokens are single-use, 24h.
3. **Uniqueness:** email and nickname unique; nickname format 3–24 `[A-Za-z0-9_-]`; email lowercased/trimmed on register/login.
4. **Blocks:** one row per ordered pair but lookups are symmetric; blocking ends active matches; blocked users are excluded from discovery/matching/sparring/messaging; blocked user is not told; unblocking is explicit; self-block invalid.
5. **Reports:** any user can report a user/thread/post/event/message; reports are stored, not auto-actioned; admins list/resolve; suspend 1–365 days (default 7); resolve only from `open`; no report dedupe/rate limit observed.
6. **Sparring consent:** requester must be verified and adult; addressee must exist/be adult and not have blocked the requester; no self-request; no duplicate pending; 7-day expiry; only the addressee accepts/declines; only the requester cancels a pending request; acceptance creates a match (one per request); either party can end an active match, which also ends the accepted request and messaging.
7. **Messaging:** only between users with an accepted sparring request and no block in either direction; self-message invalid; last-200 read; mark incoming read; conversations from active matches; ending a match ends the request and therefore messaging.
8. **Matching:** candidates must have a profile, `looking_for_sparring = 1`, and a non-empty primary discipline; exclude self/blocked; rank by `lib/matching.ts`; limit 1–50; distance filter 1–500 km; only distance bands are returned, never raw km/coordinates; discovery requires auth, max 300 rows before pagination, filters by text/discipline/skill/weight.
9. **Privacy:** public fighter cards exclude email, birth date, and exact coordinates; `/me` is owner-only; event participant lists are organizer-only and show nicknames/status/weight; admin reports show reporter/target nicknames; notifications payload may contain nicknames.
10. **Events:** organizer must be adult; create sets `is_organizer = 1`; list excludes `registration_status = 'deleted'` and (oddly) includes events within the last 24h; registration requires verified email, 18+, `open`, and no existing row; the insert atomically chooses `registered` while registered count < capacity, otherwise `waitlist`; cancel deletes the row; only the organizer can list registrations; waitlist is not auto-promoted.
11. **Communities/forum:** create sets owner and an `owner` membership; join is idempotent and notifies the owner; leave deletes membership (including owner, leaving `owner_id` dangling); threads/posts require membership; post/thread deletion by author or owner/moderator; no moderator-grant flow; community detail is public with yourRole.
12. **Admin:** `is_admin` is read from the DB on every admin request; reports list (max 200) and resolve; suspend sets `suspended_until`; dismiss only changes status; no audit beyond resolver/time.
13. **Notifications:** per-user list (max 50), unread count, read-all; notifications are created best-effort on events/requests/matches/messages/joins; no per-item read endpoint, no realtime delivery today.
14. **Account deletion:** password re-confirmation; transfer owned communities to the oldest member (rowid order) or delete the community if none; cascades the rest; no soft delete/legal hold.

---

## 10. Target project observations and blockers

- **Read-only access works:** `supabase_read_only_user`, PostgreSQL 17.12, catalogs visible. The project responds; no credentials were printed or stored.
- **No application schema yet:** `public` has 0 tables/views; only `auth`, `storage`, `realtime`, `vault`, `extensions` internals. No app migration rows. The target schema must be created before any app data can live there.
- **No existing Supabase app data observed.** The only observed rows are the local SQLite fixture (`dev.db`). Confirm whether production data exists elsewhere and what the authoritative source is.
- **Repo artifacts:** no `supabase/` folder, `config.toml`, `project-ref`, migrations, or Supabase workflow. The connection observed here is project/connector access, not repo files. If the goal is migrations deployed from the repo, a `supabase/migrations` set and CLI link are still required.
- **Read-only role grants:** future `public` tables will need appropriate grants for the read-only role (or a different audit role) if schema/data inspection is to continue programmatically.
- **Not done in Stage 0:** no schema creation, no data migration, no cutover, no release/deploy, no paid resources, no secret handling.

## 11. Open questions for PO

1. Is `wtyrfguedysnuawqgnit` production, staging, or a new project? Who owns it?
2. What is the authoritative SQLite source (dev fixture vs production backup), and does production data exist?
3. UUID policy: all public IDs UUID, or hybrid UUID/identity? Keep `legacy_id`?
4. Password migration: reset/invite for all users, or a temporary scrypt verification bridge? Who approves the bridge and its security review?
5. Should `public.users` be replaced by `profiles` referencing `auth.users`, or keep a users table?
6. Which flows move to PostgreSQL RPC vs remain in an API/Edge Function? Matching, event capacity, sparring acceptance, block/report, account deletion.
7. Which business-rule gaps should be fixed in the target (block/self/match checks, token hash uniqueness, moderator role, waitlist promotion, owner-leave, suspended login, past-event listing)?
8. Storage scope: current app has no Storage usage; is avatar/event-media storage in scope, and what are the bucket/policy requirements?
9. Realtime scope: current app has no Realtime; is it required for notifications/messages/live updates, and which tables/channels are authorized?
10. Email/SMTP: Supabase Auth emails vs existing provider; domain/templates; cost/PO approval.
11. Android WebView/PWA session persistence: Supabase session storage, OAuth/email redirect deep links, logout/clear-on-suspend.
12. Data retention/privacy: message retention, report retention, account deletion/legal hold, location precision.
