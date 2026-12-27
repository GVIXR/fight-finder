# RLS Policy Matrix — Full Supabase Backend

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Agent B — Architecture & Migration Design**
**Status:** Stage 0 blueprint only. No policies applied; no database changes.
**Baseline:** `c10d101`; source: `MIGRATION-INVENTORY.md`, `SCHEMA-DESIGN.md`.
**Target project:** `wtyrfguedysnuawqgnit` (empty `public` app schema; read-only audit only).

---

## 1. Principles

- **Deny by default:** RLS enabled on every table in `public` and `private`; no policy = no access. `anon` gets only explicitly public reads (if any).
- **Identity:** `auth.uid()` is the caller. Roles are `anon`, `authenticated`, and `service_role` (server-only). Never trust a client-supplied user id/role.
- **Rows vs columns:** RLS filters rows. Sensitive columns are in `private.profile_private` or exposed only through owner-scoped RPCs/views; column grants/revokes supplement RLS. A public table must not contain email, birth date, exact coordinates, admin/suspension flags if clients must not read them.
- **Consent/blocking in the database:** messaging and sparring acceptance must be enforceable by RLS/RPC, not only Express. Use `security definer` helper functions (`is_current_admin`, `has_blocked`, `is_suspended`) with fixed `search_path` and `auth.uid()`; revoke from `anon`/`public`.
- **Atomic writes:** RPCs own multi-row/status transitions; RLS policies handle single-row invariants. Edge Functions are trusted server code but re-check authorization and never use the client's claim of identity.
- **Service role:** bypasses RLS by design; only Edge Functions/server code with explicit checks. Never in client/APK/chat/repo.
- **Views:** `security_invoker = true` unless a controlled owner/admin view is explicitly required; do not create a view that silently bypasses RLS.
- **Test negative paths:** every policy needs at least one non-owner/forbidden test, not just owner success.

Helpers:

```text
auth.uid()                        -- caller's uuid from the JWT
public.is_current_admin()         -- security definer, stable; private.profile_private.is_admin for auth.uid()
public.has_blocked(a uuid, b uuid) -- security definer; symmetric blocks check
public.is_suspended()             -- security definer; suspended_until > now()
auth.role() / auth.jwt()          -- role/claims; not used for authorization decisions alone
```

Helpers must be `security definer` with `set search_path = ''`, `revoke execute from public, anon`, `grant to authenticated`; they must not accept a user id from the client.

---

## 2. Matrix — profiles and fight data

| Table | Operation | Policy / rule | Notes |
|---|---|---|---|
| `public.profiles` | SELECT | `true` for `authenticated` (public-safe columns); `anon` only if public profiles are approved (currently discovery requires auth; `GET /fighters/:id` allows optional auth — decide) | Safe columns only: nickname, bio, city/region/country, is_organizer, timestamps. No email/birthdate/coords/admin/suspension. |
| `public.profiles` | INSERT | No client insert (profile created by Auth trigger/RPC) | Prevent self-promotion/extra rows |
| `public.profiles` | UPDATE | `id = auth.uid()`; column-level restrictions for fields like `is_organizer` (use trigger/RPC; clients may set nickname/bio/location) | Do not let clients set admin/suspension/verified |
| `public.profiles` | DELETE | No client delete (cascade from Auth/user deletion RPC) | Account deletion via RPC/Edge |
| `private.profile_private` | SELECT/UPDATE/DELETE | `user_id = auth.uid()` only; no anon; admin via controlled `security definer` RPC, not direct table access | Birth date, coordinates, verified timestamp, admin, suspension |
| `public.fighter_profiles` | SELECT | `authenticated` (and anon if public cards approved) | Fight/display data; no secrets |
| `public.fighter_profiles` | INSERT/UPDATE | `user_id = auth.uid()` (upsert own profile) | No admin/client changes to others |
| `public.fighter_profiles` | DELETE | No client delete (cascade) | — |

**Public/private split:** if `profiles` ever includes sensitive columns, move them to `private.profile_private` or use a `security_invoker` view with column grants. Do not rely on “the app doesn't select them” — PostgREST can select `*`.

---

## 3. Matrix — sparring and messages

| Table | Operation | Policy / rule | Notes |
|---|---|---|---|
| `public.sparring_requests` | SELECT | `requester_id = auth.uid() OR addressee_id = auth.uid()` | Only participants; no listing all requests |
| `public.sparring_requests` | INSERT | No direct client insert; `create_sparring_request` RPC (or policy with `requester_id = auth.uid()`, not self, both verified/adult, no block either way, no pending duplicate) | Consents/TTL/blocks; RPC recommended for atomicity and clear errors |
| `public.sparring_requests` | UPDATE | No direct client update; accept/decline/cancel RPCs enforce caller role/status/expiry | Prevent requester accepting or addressee cancelling |
| `public.sparring_requests` | DELETE | No client delete | — |
| `public.sparring_matches` | SELECT | `a_id = auth.uid() OR b_id = auth.uid()` | Participants only |
| `public.sparring_matches` | INSERT/UPDATE/DELETE | No client writes; `accept_sparring_request`/`end_sparring_match` RPCs | Atomic status/request/match/notification |
| `public.messages` | SELECT | `sender_id = auth.uid() OR recipient_id = auth.uid()` | Participants only; no conversation history for non-matches |
| `public.messages` | INSERT | `sender_id = auth.uid()` AND an accepted sparring request exists between sender/recipient AND no block either way (RPC `send_message` or policy with subqueries) | Consent gate; self-message blocked; block symmetric |
| `public.messages` | UPDATE | `recipient_id = auth.uid()` AND `read_at IS NULL` (set read_at only); sender cannot update | No edit/delete in current app; if added, new authorization |
| `public.messages` | DELETE | No client delete (current behavior) | Retention/legal hold separately |

**Notification writes:** no client INSERT; server/trigger/RPC only. `notifications` SELECT `user_id = auth.uid()`; UPDATE `user_id = auth.uid() AND read_at IS NULL` (or read-all RPC); no client DELETE (or scoped cleanup).

---

## 4. Matrix — communities and forum

| Table | Operation | Policy / rule | Notes |
|---|---|---|---|
| `public.communities` | SELECT | Public read for safe community fields (or authenticated only; current list/detail are public) | Slug/name/description/location/disciplines/owner public card; no private data |
| `public.communities` | INSERT | No direct insert; `create_community` RPC (`owner_id = auth.uid()`, owner membership, notification) | Atomic community+owner |
| `public.communities` | UPDATE | No client update in current app; if added, owner/moderator with explicit column checks | Avoid ownership transfer bugs |
| `public.communities` | DELETE | No client delete; owner/admin only if added | Current app has no delete route |
| `public.community_members` | SELECT | Members of communities the caller belongs to, or own rows; aggregate member counts via safe view/RPC | Do not expose full member lists unless needed |
| `public.community_members` | INSERT | No direct insert; `join_community` RPC (idempotent, role member, notify owner) | Prevent self-elevation to owner/moderator |
| `public.community_members` | UPDATE | No direct update; role changes only by owner/moderator via RPC if feature exists | Current app has no role grant; moderator is unused |
| `public.community_members` | DELETE | `user_id = auth.uid()` (leave) or owner/moderator removal RPC if added; owner-leave semantics require PO decision | Current leave allows owner, leaving `owner_id` dangling — propose transfer/delete |
| `public.forum_threads` | SELECT | Public read (current thread list is public) | Safe thread fields |
| `public.forum_threads` | INSERT | `author_id = auth.uid()` AND caller is a member of `community_id` | Membership check; no anonymous posting |
| `public.forum_threads` | UPDATE/DELETE | Author or community owner/moderator if feature exists; current app has no update/thread delete | Preserve current scope |
| `public.forum_posts` | SELECT | Public read (current posts read is public) | — |
| `public.forum_posts` | INSERT | `author_id = auth.uid()` AND caller is a member of the thread's community | Membership check |
| `public.forum_posts` | UPDATE | Author only if edits are added; current app has no edit | — |
| `public.forum_posts` | DELETE | Author OR community owner/moderator (current moderation rule) | Use helper for membership/role; no client deletion by random mods |

---

## 5. Matrix — events and registrations

| Table | Operation | Policy / rule | Notes |
|---|---|---|---|
| `public.events` | SELECT | Non-deleted events public (current list/detail are public); authenticated can see own registration via separate query/RPC | Do not expose registrant lists in this table |
| `public.events` | INSERT | No direct insert; `create_event` RPC (`organizer_id = auth.uid()`, adult check, set organizer flag/notification) | Current app requires adult, not email verification |
| `public.events` | UPDATE | No client update in current app; if added, organizer only and validated fields/capacity/status | Prevent capacity/status abuse |
| `public.events` | DELETE | No client delete; organizer/admin if added | Current app has no delete |
| `public.event_registrations` | SELECT | `user_id = auth.uid()` OR event organizer (roster: nickname/status/weight only) | Roster organizer-only; no public participant list |
| `public.event_registrations` | INSERT | No direct insert; `register_for_event` RPC (verified/adult/open/no duplicate/capacity/waitlist/event lock) | Capacity cannot be exceeded; concurrency safe |
| `public.event_registrations` | UPDATE | No client update (waitlist promotion server-side if added) | Avoid self-promotion/status changes |
| `public.event_registrations` | DELETE | `user_id = auth.uid()` (cancel own) | Organizer cancellation not current; define if added |

---

## 6. Matrix — moderation, blocks, reports, notifications

| Table | Operation | Policy / rule | Notes |
|---|---|---|---|
| `public.blocks` | SELECT | `blocker_id = auth.uid()` (current list); symmetric checks via `has_blocked()` helper | Do not expose a list of users who blocked you |
| `public.blocks` | INSERT | No direct insert; `create_block` RPC (`blocker_id = auth.uid()`, target exists, not self, end active matches, no notification per current) | Atomic block+match ending |
| `public.blocks` | UPDATE | No client updates | — |
| `public.blocks` | DELETE | `blocker_id = auth.uid()` (unblock) | — |
| `public.reports` | SELECT | `reporter_id = auth.uid()` OR `is_current_admin()` | Users see own reports; admin sees all |
| `public.reports` | INSERT | No direct insert; `create_report` RPC (caller, target kind/id exists/valid, rate limit/dedupe) | Polymorphic target has no FK; validate |
| `public.reports` | UPDATE/DELETE | No client writes; `resolve_report` RPC (admin; open→dismissed/resolved; suspend user only; days 1–365) | Privileged, audited; no arbitrary suspension |
| `public.notifications` | SELECT | `user_id = auth.uid()` | — |
| `public.notifications` | INSERT | No client insert; server/trigger/RPC only | — |
| `public.notifications` | UPDATE | `user_id = auth.uid()` AND `read_at IS NULL` (read-all RPC optional) | Cannot read others' or forge notifications |
| `public.notifications` | DELETE | No client delete (or cleanup by system) | — |

**Admin authorization:** `is_current_admin()` reads `private.profile_private.is_admin` via a security-definer helper; RLS/RPC check it. Do not use a client JWT custom claim alone unless it is reliably signed and kept in sync; default to DB-backed. Admin actions must be audited (resolver id/timestamps already in `reports`).

---

## 7. Private/migration schemas and functions

- `private.profile_private`: RLS enabled; owner-only policies; no anon/authenticated table grants; access via owner RPC or `security definer` admin functions with explicit checks.
- `migration.legacy_ids` / `migration.run`: no grants to anon/authenticated; RLS enabled with deny-all; migration tooling uses a privileged role outside PostgREST.
- Helper functions: `security definer` only where needed; `set search_path = ''`; `auth.uid()`-scoped; `revoke execute from public, anon`; grant to authenticated. Do not let helpers accept arbitrary user ids from clients.
- RPCs: `security invoker` where RLS suffices; `security definer` for admin/multi-table workflows with explicit checks. All are `revoke ... from public, anon` and granted to authenticated as appropriate.
- `service_role`: bypasses RLS; Edge Functions/server only. Never in client/APK.

---

## 8. Storage and Realtime

### Storage
- Buckets private by default; no public bucket unless approved.
- Avatars (if in scope): path `{auth.uid()}/...`; upload policy: owner folder; read policy: owner or approved public/avatar viewers; use signed URLs for private reads.
- Event/community media (if in scope): path scoped to event/community; upload by organizer/moderator/member per policy; read by authorized participants/public per product decision.
- Validate MIME/size; avoid path traversal/guessable keys; policies check `storage.foldername(name)` and owner metadata; no service-key client uploads.

### Realtime
- Enable only selected tables/channels (notifications, messages, live status). Realtime authorization must enforce the same row/channel rules; test unauthorized subscriptions and row filters.
- Per-user/conversation channels; no general broadcast of private messages/profiles. Notifications only to recipient; messages only to participants (accepted sparring/no block).
- If Realtime is not in scope, do not enable it; current app has no Realtime.

---

## 9. Negative-test matrix (design expectations)

| Area | Negative scenario | Expected / enforced by |
|---|---|---|
| RLS escalation | User A selects/updates/deletes B's row through an exposed table/API | 403/0 rows/constraint violation; RLS; no service key in client/APK |
| Profile/18+ | Public profile request; owner-only fields; under-18 registration/contact-sport/event registration; invalid/future birth date | Sensitive fields absent; 18+ gates reject with stable codes (RPC/RLS/Auth) |
| Block/report | Block hides from discovery/matching/request/chat; blocked user is told; unblock restores; invalid report target; resolve non-open; suspend non-user; non-admin | No exposure/notification; 403/409/404; only admins resolve; RPC/RLS |
| Sparring | Requester accepts; addressee cancels; duplicate pending; expired request; self-request; blocked either direction; accept creates two matches; end does not end messaging; message without accepted request | One match or 409/410; authorization rejects; messaging stays gated; RPC/RLS |
| Matching | Filters; blocked/self included; raw km/coords exposed; bad limit/offset; suspended user causes 500; ranking unstable | Filters correct; only bands; bounded pagination; no 500; deterministic/testable ranking; Edge/RLS |
| Events | Concurrent registrations past capacity; duplicate/closed/unregistered; non-organizer roster; cancel; waitlist promotion | Capacity not exceeded; waitlist as designed; organizer-only roster; documented promotion behavior; RPC |
| Messages | Chat outside accepted sparring; block/self; read receipts for sender; edit/delete if absent; conversations include non-matches | 403/404; only recipient read state; no unauthorized history; RLS/RPC |
| Admin | Non-admin access; resolve dismiss/suspend; days outside 1–365; already-resolved report; arbitrary user suspension | 403/400/409; only allowed transitions; no unintended suspension; RPC/definer |
| Password/session | Wrong password; refresh reuse; reset after use; expired/used token; logout/revoke; account delete without re-auth | Generic invalid credentials; reuse revokes sessions; used tokens rejected; re-auth required; Auth/RPC/Edge |
| Storage/Realtime | Anonymous/foreign user access; path/ownership bypass; unauthorized channel; secret in client/APK | Denied; ownership checks; no secrets; Storage/Realtime policies |
| Android/PWA | Cleartext/HTTPS; CORS/origins; OAuth/email redirect/deep links; session persistence/logout; secret in APK | Policy enforced; redirects work; session clears; no secrets; build/CI/manual |

---

## 10. Verification plan (not run in Stage 0)

- Automated RLS tests with two+ users: owner/non-owner, anon/authenticated, blocked/suspended/admin fixtures; SELECT/INSERT/UPDATE/DELETE per table; expect 0 rows/403/constraint violations.
- RPC concurrency tests: simultaneous event registrations at capacity; simultaneous accept/decline; duplicate pending; block during pending; end/message gating.
- Edge Function tests with revoked/expired/wrong JWT; service-role not exposed; account deletion transfer/cascade.
- Storage/Realtime negative tests; Android WebView redirect/session/logout tests; release HTTPS/CORS checks.
- Evidence labels: automated/manual/not run/blocked. A design document is not runtime proof.

## 11. UNVERIFIED / decisions

- Whether profiles are anonymous-readable or authenticated-only (current public profile route allows optional auth; discovery requires auth).
- Exact helper-function/RLS performance and whether `security definer` helpers are acceptable under Supabase policy.
- Owner-leave/transfer and moderator role semantics.
- Whether notifications/messages need Realtime and which channels.
- Storage buckets/use cases.
- Admin role source and grant process.
- RPC vs Edge for message creation/notifications (recommend RLS + trigger/RPC; finalize with implementation review).
