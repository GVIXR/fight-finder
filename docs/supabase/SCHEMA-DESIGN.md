# Target Schema Design — Full Supabase Backend

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Agent B — Architecture & Migration Design**
**Status:** Stage 0 blueprint only. No DDL/migration executed; this is a design, not applied schema.
**Baseline:** `c10d101`; source: `MIGRATION-INVENTORY.md` (SQLite v1–v5, 15 tables).
**Target project:** `wtyrfguedysnuawqgnit` (PostgreSQL 17.12); `public` currently has 0 app tables.

---

## 1. Design principles

- **Database-first authorization:** every table exposed through PostgREST has RLS enabled; policies use `auth.uid()` and database roles. The client cannot grant itself access.
- **Preserve behavior, tighten integrity:** keep the current rules/values where they exist; add constraints for invariants the app already enforces (or explicitly propose fixes as PO decisions). Do not silently change matching/capacity/consent semantics.
- **UUID public identities:** UUID for user/aggregate IDs; `auth.users.id` anchors identity. Legacy IDs live only in the non-exposed `migration.legacy_ids` map.
- **Separate public and private columns/rows:** display tables contain no secrets; sensitive fields live in `private` or are returned only by owner-scoped RPCs. RLS is row-level; column-level exposure is handled with grants/views/private tables.
- **Atomic multi-step writes in RPC:** accept/end sparring, event registration/capacity, block/match ending, report resolution/suspension, community ownership transfer. Use transactions and row locks; avoid check-then-act.
- **Auth owns tokens/verification/recovery:** no custom refresh/email/reset token tables in the target. Supabase Auth handles sessions and recovery; legacy token tables are retired after migration.
- **Explicit trusted server:** Edge Functions only for the exact matching engine and account deletion (and any third-party webhook/email need). Service role is server-side only, never in client/APK.
- **No silent fallback / no secrets:** HTTPS in release; loopback/cleartext debug only; no `example.com` fallback; no keys in the APK/PWA.

---

## 2. Schema layout

| Schema | Purpose | PostgREST exposed? |
|---|---|---|
| `public` | App tables, public-safe views, RPC functions | Yes (RLS required) |
| `private` | Owner-only/private fields and admin-only data | No (no grants/exposure) |
| `migration` | `legacy_id → uuid` map, run metadata | No |
| `auth` | Supabase Auth managed tables | Not by app; managed |
| `storage` / `realtime` / `vault` / `extensions` | Supabase managed | Managed |

- Extensions: use built-in `gen_random_uuid()` (PostgreSQL 13+); `pgcrypto` only if a specific function needs it. `citext` optional; prefer `unique index on lower(email)` to avoid extension assumptions.
- Enable RLS on every table in `public` and `private`, including tables that look public. `migration` has no anon/authenticated grants.
- Use `security_invoker = true` for views so RLS of the caller applies; do not create views that bypass RLS by default.
- Set `search_path` explicitly on functions; `security definer` functions must be tightly scoped, `auth.uid()`-checked, and `revoke execute from public/anon` with explicit `grant to authenticated`.

---

## 3. Target tables

### 3.1 Identity and profiles

**`public.profiles`** — replaces source `users` for app profile data; identity is `auth.users`.

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK, `references auth.users(id) on delete cascade` |
| `nickname` | text | NOT NULL, UNIQUE; exact case (preserve current nickname semantics); format 3–24 `[A-Za-z0-9_-]` enforced by app/RPC and optionally a check |
| `bio` | text | NOT NULL DEFAULT ''; max 500 (app) |
| `city`, `region`, `country` | text | NOT NULL DEFAULT ''; max 60 where applicable |
| `is_organizer` | boolean | NOT NULL DEFAULT false |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT now(); `updated_at` trigger |

Email is **not** stored here: Supabase Auth is the source of truth. Current `/me` returns email via an owner-scoped RPC (or Auth user lookup), not a public column.

**`private.profile_private`** — one row per profile; owner-only (and controlled admin RPC).

| Column | Type | Constraints / notes |
|---|---|---|
| `user_id` | uuid | PK, `references public.profiles(id) on delete cascade` |
| `birth_date` | date | NOT NULL; valid date; 18+ gates in RPC/auth |
| `lat` | numeric(5,2) | NULL; coarse, rounded to ~1 km; check `-90..90` |
| `lng` | numeric(6,2) | NULL; coarse; check `-180..180` |
| `email_verified_at` | timestamptz | NULL; synced from Auth verification state (trigger/hook/Edge; UNVERIFIED mechanism) |
| `is_admin` | boolean | NOT NULL DEFAULT false; RLS/admin checks via helper |
| `suspended_until` | timestamptz | NULL; past/nil = active |

Do not expose `profile_private` directly. `is_current_admin()`/`is_suspended()` helper functions (security definer, stable, `auth.uid()`-scoped) support RLS/RPC; revoke from anon.

**`public.fighter_profiles`** — source `fighter_profiles`, 1:1 with profiles.

| Column | Type | Constraints / notes |
|---|---|---|
| `user_id` | uuid | PK, `references public.profiles(id) on delete cascade` |
| `primary_discipline` | text | NOT NULL; max 40; non-empty for matching candidates |
| `disciplines` | jsonb | NOT NULL DEFAULT '[]'; array of strings, max 8 |
| `skill_level` | text | NOT NULL; check in (`beginner`,`intermediate`,`advanced`,`pro`) |
| `experience_years` | integer | NOT NULL DEFAULT 0; check 0..80 |
| `weight_kg` | numeric(6,2) | NULL; check >0 and ≤300 |
| `height_cm` | integer | NULL; check 100..250 |
| `preferred_styles` | jsonb | NOT NULL DEFAULT '[]'; max 6 |
| `training_types` | jsonb | NOT NULL DEFAULT '[]'; enum sparring/drillpad/conditioning/competition (preserve app values) |
| `availability` | jsonb | NOT NULL DEFAULT '[]'; array of `{day,from,to}`, max 28 |
| `looking_for_sparring` | boolean | NOT NULL DEFAULT true |
| `about_safety` | text | NOT NULL DEFAULT ''; max 500 |
| `updated_at` | timestamptz | NOT NULL DEFAULT now(); trigger |

### 3.2 Sparring and messaging

**`public.sparring_requests`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `requester_id`, `addressee_id` | uuid | NOT NULL, references profiles `on delete cascade`; CHECK `requester_id <> addressee_id` |
| `message` | text | NOT NULL DEFAULT ''; max 500 |
| `ruleset` | text | NOT NULL DEFAULT 'light-contact'; check in the four app rulesets |
| `gear_required` | jsonb | NOT NULL DEFAULT '[]'; max 10 strings |
| `venue_type` | text | NOT NULL DEFAULT 'gym'; check in app venue types |
| `safety_ack` | boolean | NOT NULL; require true for new requests (RPC/insert policy); legacy false rows reviewed |
| `status` | text | NOT NULL DEFAULT 'pending'; check pending/accepted/declined/cancelled/expired/ended |
| `created_at`, `expires_at`, `responded_at` | timestamptz | `expires_at` NOT NULL (now + 7 days); `responded_at` nullable |
| — | — | Indexes: `(addressee_id, status)`, `(requester_id, status)`, `(expires_at)`; unique expression index on pending pair `(least(requester_id,addressee_id), greatest(...)) WHERE status='pending'` to prevent duplicates in either direction |

**`public.sparring_matches`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `request_id` | uuid | NOT NULL, UNIQUE, references requests `on delete cascade` |
| `a_id`, `b_id` | uuid | NOT NULL, references profiles `on delete cascade`; CHECK `a_id <> b_id` |
| `status` | text | NOT NULL DEFAULT 'active'; check active/ended |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

Indexes: `(a_id,status)`, `(b_id,status)`, `request_id` (unique).

**`public.messages`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `sender_id`, `recipient_id` | uuid | NOT NULL, references profiles `on delete cascade`; CHECK `sender_id <> recipient_id` |
| `body` | text | NOT NULL; max 2000 (app) |
| `read_at` | timestamptz | NULL |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

Indexes: `(sender_id, recipient_id, created_at)`, `(recipient_id, sender_id, created_at)` for conversations/read state; consider `(recipient_id) where read_at is null` for unread counts.

### 3.3 Communities and forum

**`public.communities`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `slug` | text | NOT NULL, UNIQUE; lowercase/hyphen check (app generates suffix); max 48 core + suffix |
| `name` | text | NOT NULL; 3–60 |
| `description` | text | NOT NULL DEFAULT ''; max 1000 |
| `city`, `region`, `country` | text | NOT NULL DEFAULT ''; max 60 |
| `disciplines` | jsonb | NOT NULL DEFAULT '[]'; max 6 |
| `owner_id` | uuid | NULL, references profiles `on delete set null` |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

**`public.community_members`**

| Column | Type | Constraints / notes |
|---|---|---|
| `community_id` | uuid | NOT NULL, references communities `on delete cascade` |
| `user_id` | uuid | NOT NULL, references profiles `on delete cascade` |
| `role` | text | NOT NULL DEFAULT 'member'; check owner/member/moderator (moderator is in current code but no grant flow — UNVERIFIED) |
| `joined_at` | timestamptz | NOT NULL DEFAULT now() |
| — | — | PK (`community_id`, `user_id`) |

**`public.forum_threads` / `public.forum_posts`** — source schema; uuid IDs; `community_id`/`thread_id` and `author_id` FKs `on delete cascade`; `title`/`body` text with app length limits; `created_at timestamptz`; indexes on `(community_id, created_at desc)` and `(thread_id, created_at asc)`.

### 3.4 Events and registrations

**`public.events`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `organizer_id` | uuid | NOT NULL, references profiles `on delete cascade` |
| `community_id` | uuid | NULL, references communities `on delete set null` |
| `title`, `description`, `discipline`, `format`, `ruleset`, `venue_name`, `city`, `region`, `country` | text | app limits; description/ruleset/venue defaults '' |
| `lat`, `lng` | numeric(5,2)/numeric(6,2) | NULL; coarse |
| `starts_at`, `ends_at` | timestamptz | `starts_at` NOT NULL; `ends_at` nullable; CHECK `ends_at is null or ends_at > starts_at` |
| `capacity` | integer | NOT NULL DEFAULT 50; CHECK 1..1000 |
| `registration_status` | text | NOT NULL DEFAULT 'open'; check open/deleted (preserve; adding closed is a change) |
| `safety_requirements` | jsonb | NOT NULL DEFAULT '[]'; max 10 |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

Indexes: `(city, starts_at)`, `(organizer_id)`, `(starts_at)`; maybe `(registration_status, starts_at)`.

**`public.event_registrations`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `event_id` | uuid | NOT NULL, references events `on delete cascade` |
| `user_id` | uuid | NOT NULL, references profiles `on delete cascade` |
| `weight_kg` | numeric(6,2) | NULL; check >0/≤300 |
| `status` | text | NOT NULL DEFAULT 'registered'; check registered/waitlist (current cancel deletes) |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |
| — | — | UNIQUE (`event_id`, `user_id`); indexes `(event_id, status)`, `(user_id)` |

### 3.5 Moderation and notifications

**`public.blocks`**

| Column | Type | Constraints / notes |
|---|---|---|
| `blocker_id`, `blocked_id` | uuid | NOT NULL, references profiles `on delete cascade`; CHECK `blocker_id <> blocked_id` |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |
| — | — | PK (`blocker_id`, `blocked_id`); indexes `(blocked_id, blocker_id)` for symmetric checks |

**`public.reports`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `reporter_id` | uuid | NOT NULL, references profiles `on delete cascade` |
| `target_kind` | text | NOT NULL; check user/thread/post/event/message |
| `target_id` | uuid | NOT NULL; **no FK (polymorphic)**; design must validate/resolve via RPC or separate target tables |
| `reason` | text | NOT NULL; check the five app reasons |
| `details` | text | NOT NULL DEFAULT ''; max 1000 |
| `status` | text | NOT NULL DEFAULT 'open'; check open/dismissed/resolved |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |
| `resolved_by` | uuid | NULL, references profiles `on delete set null` |
| `resolved_at` | timestamptz | NULL; CHECK (`status='resolved'`) = (`resolved_at` IS NOT NULL) and resolver present when resolved |

Indexes: `(status, created_at desc)`, `(target_kind, target_id)`, `(reporter_id, created_at)`.

**`public.notifications`**

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | uuid | PK |
| `user_id` | uuid | NOT NULL, references profiles `on delete cascade` |
| `type` | text | NOT NULL; app types (message, sparring_request, sparring_accepted, match_ended, event_registration, member_joined, ...) |
| `payload` | jsonb | NOT NULL DEFAULT '{}'; validate shape per type |
| `read_at` | timestamptz | NULL |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

Index: `(user_id, read_at, created_at desc)`.

### 3.6 Tables intentionally not in the target

- `public.users` (replaced by `profiles` + Auth), `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens` — Supabase Auth owns credentials/sessions/tokens. Legacy rows stay in SQLite for reconciliation; do not expose them.
- If an audit requirement demands legacy token data, put it in `migration.legacy_audit` (not exposed) or retain only in SQLite; do not build a parallel auth path.

### 3.7 Private/migration schemas

**`private.profile_private`** as above; RLS owner-only; admin access only through controlled `security definer` functions/RPC.
**`migration.legacy_ids`** — `entity text`, `legacy_id bigint`, `new_id uuid`, PK (`entity`, `legacy_id`), UNIQUE (`new_id`); `migration.run(id, started_at, finished_at, status, notes)`; no grants to anon/authenticated.
**`private`/migration RLS**: enable; deny all by default; owner/admin only where needed.

---

## 4. ID strategy and mapping

- Public/aggregate IDs: UUID. `profiles.id = auth.users.id`; child tables reference profiles.
- `sparring_matches`/requests/events/etc. use UUID PKs; `request_id` remains unique.
- `legacy_id bigint` is not stored on public tables; the `migration.legacy_ids` map preserves reconciliation and any external references. If an external URL/ID must remain stable, use a separate public alias table (PO decision).
- Migration order: auth users → profiles/fighter_profiles → communities/members → forum → events/registrations → sparring requests/matches → blocks → reports → messages → notifications. Token tables are not migrated as product rows; legacy sessions are invalidated/reset per auth plan.
- Every migrated row gets a mapping entry; counts/orphans/uniques checked. `legacy_id` is never exposed.

---

## 5. Integrity, triggers, and indexes

- `updated_at` trigger on profiles/fighter_profiles (and any mutable table that needs it); set `now()` in a `security invoker` trigger function with a fixed `search_path`.
- Notifications: insert via the same RPC/trigger as the event that creates them (message, sparring request/accept/end, event registration, community join) so the notification and state change are atomic. Avoid client-side notification inserts.
- `updated_at`/status transitions: enforce via RPC/constraints where multi-step; direct client updates are limited to safe columns/rows.
- Indexes: support discovery (discipline, looking_for_sparring, location/city/time), conversation lookups, unread counts, admin report lists, block symmetric checks, and unique constraints. Do not index every column.
- Check constraints: domain enums/values, non-empty IDs, capacity/date/weight/height ranges, `a<>b`, `blocker<>blocked`, sender<>recipient, resolved consistency, pending pair uniqueness. Add constraints only after migration data is clean; otherwise use validation/RPC and a documented data-fix pass.
- Case sensitivity: email normalized/lowercased by Auth/app; use a unique index on `lower(email)` if email remains in app tables (it should not). Nickname exact-case uniqueness preserves current behavior; if case-insensitive is desired, that is a deliberate change (PO).

---

## 6. RPC design (atomicity/authorization)

All RPCs are invoked by authenticated clients where user-scoped; `security invoker` is preferred, `security definer` only for privileged/controlled logic with explicit `auth.uid()`/admin checks.

| RPC | Purpose | Authorization / atomicity |
|---|---|---|
| `get_me` | Own profile + private fields/email/age/location | `auth.uid()`; security invoker or definer with own-row check; no bulk data |
| `create_community` | Community + owner membership + notification | `auth.uid()` as owner; insert both rows in one transaction; validate adult? (community creation has no 18+ gate currently; preserve unless PO) |
| `create_sparring_request` | Create request + notify | Caller = requester; not self; target exists; both email-verified/adult; no block either way; no duplicate pending; insert with 7-day expiry; atomic |
| `join_community` / `leave_community` | Idempotent membership/leave; notify owner | Membership/role checks; owner-leave behavior needs a decision (current leaves `owner_id` dangling — propose transfer/delete) |
| `accept_sparring_request` | Accept, create match, notify | Caller = addressee; status pending; not expired; both adult; not blocked; update request + insert match (unique request) + notification; row locks/transaction; one match |
| `decline_sparring_request` | Addressee declines | Caller = addressee; pending; update status; optional notification (current does not notify) |
| `cancel_sparring_request` | Requester cancels | Caller = requester; pending; update; notify addressee |
| `end_sparring_match` | End active match | Caller = a/b; status active; update match ended + request ended + notify; transaction |
| `register_for_event` | Register/waitlist atomically | Caller verified/adult; event open; no existing row; lock event row/count; insert registered/waitlist; notify organizer; return status |
| `create_block` | Block + end active matches | Caller ≠ target; insert; end active matches between; (preserve no notification) |
| `create_report` | Report with validation/rate limit | Caller; target exists/kind; insert; optional dedupe/rate limit |
| `resolve_report` | Dismiss/suspend + resolve | Admin (`is_current_admin()`), target user for suspend, days 1–365, open only; update report + user suspension + audit; transaction |
| `admin_list_reports` | Admin report list | Admin; limit/pagination; return safe fields |
| `delete_account_data` | Transfer owned communities/cascade profile data | Caller re-authenticated (outside RPC); admin? no; own account; transfer/delete communities; delete profile/private/fighter data; Edge Function then deletes Auth user |
| `search_fighters` (optional) | Eligibility/filter query if not using Edge | Caller authenticated; exclude self/blocked/suspended; safe columns only; bounded pagination; distance bands if SQL does distance |

RPC rules: `set search_path = ''`/explicit schema; no dynamic SQL; `auth.uid()` checked; return minimal DTOs; use `security definer` only when RLS/insufficient privileges require it, with the same checks; `revoke ... from public, anon`; grant to authenticated.

---

## 7. Edge Functions (trusted server)

- **`matching` / `discover`**: verifies the caller's JWT, queries eligibility/filters (or uses a SQL RPC), applies the existing ranking algorithm exactly, returns public cards + distance bands only. No raw km/coordinates; bounded limit/offset; block/self/suspended filters; deterministic tests. If the algorithm cannot be safely ported, this is the reason to keep it server-side.
- **`delete-account`**: verifies recent re-auth/session, calls `delete_account_data`, deletes the Auth user via Admin API with service role (server-side only), revokes sessions, transfers/creates community ownership per rule. Never expose the service key to the client/APK; log no secrets/PII.
- **Third-party email/webhooks/push** only if a concrete need appears; Supabase Auth handles standard verification/recovery. No Edge Function for simple CRUD.

---

## 8. Views, grants, and column exposure

- Public-safe data: `profiles` + `fighter_profiles` (no email/birth_date/coords/admin/suspension). Discovery requires authenticated; public profile cards may be readable by anonymous only if the product requires it (current `GET /fighters/:id` allows optional auth; preserve or tighten via PO).
- `private.profile_private`: no PostgREST exposure; owner-scoped RPC/views; admin via security-definer RPC.
- `get_me` returns owner-only email/age/location/availability/admin/verified flags; do not expose a public view for the same columns.
- Column privileges/views: where a table mixes public/private fields, expose a view with `security_invoker=true` and grant only the view; revoke direct table select from authenticated for sensitive tables. RLS is not a substitute for column-level exposure.
- `service_role` bypasses RLS by design; it must not be used in client/APK and only in Edge Functions/server code with explicit authorization.

---

## 9. Storage and Realtime schema

- Storage: private buckets (e.g. `avatars`, optional `event-media`); paths scoped to owner/community/event; policies for upload/read based on ownership/membership; signed URLs for reads; MIME/size limits; no public bucket unless approved. Current app has no Storage usage; scope/PO required.
- Realtime: enable only for selected tables/channels (notifications/messages/live status). Use RLS and Realtime authorization; per-user/conversation channels; no broadcast of private payloads; test unauthorized subscriptions/row filters. Current app has no Realtime; scope/PO required.

---

## 10. Rollout and schema operations (Stage 0 only)

- Supabase migration files in `supabase/migrations` (repo artifact still missing); versioned, reviewed, idempotent; separate environments; no DDL in Stage 0.
- Create schema in staging/non-production first; apply after PO approval; seed/migrate data with the data plan; verify counts/orphans/uniques/business rules; keep SQLite read-only.
- PostgREST schema cache/preferences; expose only `public`; revoke `public` by default; manage `private`/`migration` grants.
- Backups/PITR per plan; test restore; no deletion of SQLite/Supabase data before cutover acceptance.

## 11. UNVERIFIED / PO decisions

- Whether custom IDs can be set on Supabase Auth users (assumed no; generated UUID + mapping).
- Exact Auth password hashing/limits and whether reset/invite is acceptable for all users.
- Mechanism to sync `email_verified_at` from Auth to `private.profile_private` (trigger/hook/Edge).
- Owner-leave/transfer semantics (current leaves dangling owner_id) and moderator role (no grant flow).
- Whether `registration_status` needs `closed`; whether waitlist promotion is required (current none).
- Storage/Realtime scope and buckets/channels.
- Whether public profile cards are anonymous-readable or authenticated-only.
- Admin role source (`profiles.is_admin` vs custom claims) and who can grant it.
- Matching algorithm port/testing ownership and whether an Edge Function is acceptable to PO.
