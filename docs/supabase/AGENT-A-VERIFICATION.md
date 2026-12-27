# Agent A Verification — Design vs Inventory

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Role:** Agent A (Repository & Data Research) verification of Agent B's Stage 0 design.
**Baseline:** `2492a84` (Agent B docs) plus the `create_sparring_request` RPC row added during verification; source inventory `c10d101`.
**Status:** Blueprint-only consistency check. No DDL, migration, data import, auth change, deployment, or spend. This is not Agent C/2's independent review and is not runtime proof.

---

## 1. Method

- Re-read `MIGRATION-INVENTORY.md` (15 SQLite tables, 125 `.prepare` sites, scrypt/token audit, business rules, data-quality gaps) and compare with `TARGET-ARCHITECTURE.md`, `SCHEMA-DESIGN.md`, `RLS-POLICY-MATRIX.md`, `AUTH-MIGRATION-PLAN.md`, `DATA-MIGRATION-PLAN.md`.
- Checked table coverage, ID/mapping strategy, auth assumptions, atomicity/RLS coverage, data provenance, and preserved business rules.
- Did not re-run the full SQLite audit or query the Supabase project for this verification; prior read-only evidence stands (`public` 0 app tables, PostgreSQL 17.12).
- Labels: **verified by document comparison**, **UNVERIFIED**, **design decision/PO**, **blocker**.

---

## 2. Source table coverage

| Source table | Target | Status |
|---|---|---|
| `users` | `public.profiles` + `private.profile_private` (email via Auth) | Covered; split is a design decision; email not duplicated |
| `fighter_profiles` | `public.fighter_profiles` | Covered; JSON/boolean/numeric conversions specified |
| `refresh_tokens` | Not migrated; Supabase Auth sessions | Covered by auth/data plan; legacy rows read-only |
| `email_verification_tokens` | Not migrated; Supabase Auth verification | Covered |
| `password_reset_tokens` | Not migrated; Supabase Auth recovery | Covered |
| `sparring_requests` | `public.sparring_requests` | Covered; `create_sparring_request` RPC added to schema design |
| `sparring_matches` | `public.sparring_matches` | Covered; request_id unique/a<>b |
| `communities` | `public.communities` | Covered; owner FK/leave semantics flagged |
| `community_members` | `public.community_members` | Covered; role/leave/moderator flagged |
| `forum_threads` | `public.forum_threads` | Covered |
| `forum_posts` | `public.forum_posts` | Covered |
| `events` | `public.events` | Covered; date/capacity/status checks |
| `event_registrations` | `public.event_registrations` | Covered; unique/waitlist/RPC capacity |
| `blocks` | `public.blocks` | Covered; pair/check/symmetric helper |
| `reports` | `public.reports` | Covered; polymorphic target/resolved_by flagged |
| `messages` | `public.messages` | Covered; sender<>recipient/consent gate |
| `notifications` | `public.notifications` | Covered; server/trigger writes, user RLS |

No source table is unmapped. Three token tables are intentionally retired in favor of Auth; this is documented, not omitted.

---

## 3. Query inventory and authorization

- 125 `.prepare` sites (96 route, 16 auth/lib, 1 context notification, 1 migration helper, 1 make-admin, 10 seed) are inventoried. The target does not keep a 1:1 query count; behavior is reassigned to RLS, RPC, Edge Functions, or Auth.
- Covered: register/login/refresh/me/account, reset/verify/resend, discovery/public profile/upsert/patch, matching candidates, sparring request/accept/decline/cancel/matches/end, messages/conversations/send, blocks/unblock/reports, events/list/create/register/unregister/roster, communities/forum/join/leave/moderation, notifications/read-all, admin reports/resolve.
- Authorization is no longer route-only: the design moves ownership/membership/consent/blocking/admin checks into RLS/RPC/Edge, with helpers. This addresses the inventory's main gap (no DB-enforced authorization).
- Atomicity: accept/end match, event registration capacity, block+match ending, report resolution/suspension, community creation/ownership, account deletion/transfer are assigned to RPC/Edge transactions/locks.
- Remaining route-only behavior: matching ranking (Edge, exact algorithm), notification creation (trigger/RPC), some reads (PostgREST/RLS). This is a deliberate split, not an omission.

---

## 4. Auth and scrypt

- Inventory format/parameters (N=16384/r=8/p=1/keylen 64/salt 16, NFKC, timingSafeEqual) and token TTLs (reset 1h, verification 24h, refresh rotation/reuse) are reflected in `AUTH-MIGRATION-PLAN.md`.
- The plan does **not** assume scrypt compatibility; it recommends reset/invite, describes a high-risk temporary bridge, and discourages parallel auth. This satisfies the non-negotiable requirement.
- Legacy token tables are not migrated as active auth data; sessions are invalidated. This matches the inventory's token audit.
- Unverified: Auth hashing/limits, custom ID support, verification-preserving policy, email/SMTP/redirects, WebView session storage. Labeled in the auth plan.

---

## 5. UUID/migration and provenance

- UUID public IDs, `auth.users` anchor, `migration.legacy_ids`, FK-order migration, reconciliation/rollback, and no deletion of SQLite are consistent across schema/data/auth docs.
- Data provenance is explicitly classified: local dev fixtures (`dev.db`, counts 46/79/14/2/etc.), staging unknown, production unknown, other/unknown. The docs repeatedly warn that 46 users are not production. This satisfies the PO's data-provenance requirement.
- Target project state (empty `public`, no app tables/migrations) is recorded; the schema is to be created, not described as existing.
- Unknown data sources and production-source questions are listed.

---

## 6. Business rules and known gaps

Preserved/covered: 18+ registration/contact-sport/event registration; email verification for sparring/events; uniqueness/format; block symmetry/end-match/no-exposure; report/admin resolution/suspension; sparring consent/TTL/roles/one match; messaging only after accepted sparring/no block; matching filters/self/blocked/distance bands/no raw coords; event capacity/waitlist/organizer roster; community membership/forum moderation; notifications; account deletion/transfer.

Flagged as design decisions/PO or likely fixes (not silently changed):
- owner leave leaving `owner_id` dangling; moderator role referenced but no grant flow; waitlist not promoted; suspended users can still log in (login does not check suspension); list includes events within last 24h; polymorphic report targets/no FK; `refresh_tokens.token_hash` not unique/indexed; missing DB checks (`blocker<>blocked`, `a<>b`, `sender<>recipient`); case sensitivity of email/nickname.
- These are documented in the inventory and carried into schema/RLS/auth/data docs; implementation must decide/fix with PO, not inherit silently.

---

## 7. Consistency findings

1. **Fixed (minor):** `SCHEMA-DESIGN.md` RPC table omitted `create_sparring_request`; RLS matrix assumed it. Added the RPC row with caller/status/duplicate/block/expiry/atomicity requirements.
2. **Open decision:** public profile readability (anonymous vs authenticated) — current `GET /fighters/:id` allows optional auth, discovery requires auth; RLS matrix flags it.
3. **Open decision:** owner-leave/moderator/waitlist/suspended-login behavior; proposed fixes need PO acceptance because they change current behavior.
4. **No structural mismatch** found between the inventory's 15 tables, 125 sites, auth/token audit, UUID strategy, and the five B deliverables.

---

## 8. Handoff to Noesis

- Design is consistent with Agent A's inventory at the document level.
- Agent C (security/functional, negative-test matrix) and Agent 2 (independent architecture) reviews are in progress; their findings must be incorporated and the design re-reviewed if changed.
- Critical findings must be fixed or recorded as blockers with an owner/PO decision before Stage 1.
- No runtime/DDL/migration/data/deploy/spend was performed. All Supabase/security items remain UNVERIFIED until tested in a non-production environment with PO approval.
