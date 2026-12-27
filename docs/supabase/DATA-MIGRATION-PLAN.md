# Data Migration Plan — Full Supabase Backend

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Agent B — Architecture & Migration Design**
**Status:** Stage 0 blueprint only. No extraction, import, DDL, or Supabase changes; no production cutover.
**Baseline:** `c10d101`; source: `MIGRATION-INVENTORY.md` (SQLite v1–v5), `SCHEMA-DESIGN.md`, `AUTH-MIGRATION-PLAN.md`.
**Target project:** `wtyrfguedysnuawqgnit` (PostgreSQL 17.12; `public` has 0 app tables). No app data was observed in Supabase.

---

## 1. Data provenance (mandatory)

| Source | Classification | Evidence / status |
|---|---|---|
| `dev.db` (+ `-wal`, `-shm`) and `server/src/db/seed.ts` | **Local development fixtures** | 46 users/profiles, 79 refresh tokens, 14 reset tokens, 2 email-verification tokens, 1 community/5 memberships, 1 thread, 2 events/1 registration, 2 reports, 1 notification; sparring/messages/blocks 0. `user_version = 5`. Seed/dev data; **not production**. |
| Staging | **Staging data** | No staging project/connection identified. UNVERIFIED. |
| Production | **Production data** | Unknown. Supabase `public` is empty; no production SQLite/backup in repo. UNVERIFIED. |
| Other/unknown | **Unknown data sources** | Possible copies/backups of `dev.db`, other environments, device exports, operator scripts. Must be identified before any import. |

**Rule:** the 46 users and other `dev.db` rows must never be treated as production volume or used to estimate production migration size. The authoritative production source (if any) is not established.

---

## 2. Source inventory and integrity

- SQLite `dev.db`, `PRAGMA user_version = 5` (migrations v1–v5), 15 entity tables + `sqlite_sequence`.
- Runtime enables `PRAGMA foreign_keys = ON` and WAL (`server/src/db/client.ts`); a raw read-only connection reports `foreign_keys = 0` (per-connection pragma). Test cascades with the pragma ON or through the app.
- Row counts are fixture counts; they are not production metrics.
- `dev.db-wal`/`-shm` indicate recent writes; a backup must include the WAL or use a consistent backup/vacuum into, not a raw copy of only the main file.
- No application migration files exist in the repo; schema is defined in `server/src/db/migrate.ts`. The Supabase project has no app migrations/tables.
- The legacy Express/SQLite implementation remains the behavioral reference; do not delete or overwrite it.

**Known data-quality/integrity items from the inventory:** polymorphic `reports.target_id`/no FK on `resolved_by`; no `blocker<>blocked`, `a<>b`, or `sender<>recipient` checks; `refresh_tokens.token_hash` not unique/indexed; free-text status/rulesets; TEXT timestamps and INTEGER epoch-ms token expiry; JSON text; `reports.resolved_by` nullable. These affect mapping/validation and may require data fixes or explicit legacy allowances.

---

## 3. Extraction and backup (no execution in Stage 0)

1. **Identify/authorize the source** with PO; confirm whether `dev.db` is the only source or a production backup exists.
2. **Freeze writes** (or use a consistent snapshot) and record `user_version`, schema SQL, table counts, max/min keys, and checksums. Include WAL/SHM or use `VACUUM INTO`/backup API.
3. **Make a read-only working copy**; never modify the original. Store it outside the repo/chat with access controls.
4. **Validate the copy:** schema version, table counts, row counts per table, JSON/timestamp parse, foreign-key/orphan checks (with pragma ON), duplicate emails/nicknames/hashes, and a sample.
5. **Do not extract password hashes** unless an approved bridge requires them; keep them in the locked source. For the recommended reset/invite path, password material is not needed.
6. **Record provenance** for every file/bucket/backup (source, environment, date, owner, checksum, classification). Unknown sources stay unknown until confirmed.

---

## 4. Target mapping

| Source | Target | Transform / notes |
|---|---|---|
| `users` | `public.profiles` (`id = auth.users.id`) + `private.profile_private` | UUID from Auth; nickname/bio/city/region/country/is_organizer; private birth_date/coarse coords/verified/admin/suspension; email from Auth (normalized); no password hash |
| `fighter_profiles` | `public.fighter_profiles` | UUID FK; JSON text→jsonb; integer booleans→boolean; numeric ranges/validations; `looking_for_sparring` |
| `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens` | Not migrated as product tables | Supabase Auth owns sessions/verification/recovery; legacy rows stay in SQLite/read-only. Existing sessions invalidated; users re-authenticate/reset per auth plan. |
| `sparring_requests` | `public.sparring_requests` | UUID; requester/addressee UUIDs; TEXT→timestamptz; status mapping; `safety_ack` boolean (review false/legacy); pending duplicate constraint; `expires_at` |
| `sparring_matches` | `public.sparring_matches` | UUID; request unique; a/b UUIDs; status; preserve accepted/active pairs that gate messaging |
| `messages` | `public.messages` | UUID sender/recipient; check sender<>recipient; read_at timestamptz; body; preserve conversation/consent pairs |
| `communities` | `public.communities` | UUID; slug unique; owner UUID; JSON disciplines; preserve owner/membership |
| `community_members` | `public.community_members` | Composite UUID keys; role; joined_at; owner/membership consistency |
| `forum_threads` / `forum_posts` | `public.forum_threads` / `forum_posts` | UUID FKs/cascade; text/limits; preserve authorship/community |
| `events` | `public.events` | UUID; organizer/community UUID; timestamptz; capacity/status/date checks; JSON safety requirements; coarse coords |
| `event_registrations` | `public.event_registrations` | UUID; unique event/user; status registered/waitlist; weight numeric; preserve counts/waitlist |
| `blocks` | `public.blocks` | Composite UUID pair; check blocker<>blocked; preserve symmetry semantics (one row per pair) |
| `reports` | `public.reports` | UUID reporter/resolved_by; target_kind/target_id UUID (polymorphic, no FK); status/details/resolved timestamps; validate targets or allow legacy |
| `notifications` | `public.notifications` | UUID user; payload jsonb; read_at; preserve unread/read |
| `sqlite_sequence` | Internal only | Not migrated; UUID/identity replaces AUTOINCREMENT |

**ID mapping:** UUID public IDs; `migration.legacy_ids(entity, legacy_id, new_id)` for every migrated row; no sequential IDs exposed. Auth user UUIDs come from the auth migration, not a custom ID (assumed; UNVERIFIED). `legacy_id` remains in the non-exposed migration schema for reconciliation/rollback.

**Timestamp/encoding:** TEXT ISO UTC → timestamptz; INTEGER epoch-ms token expiry → not migrated (Auth) or converted if retained; integer booleans → boolean; JSON text → jsonb with parse/validation; REAL → numeric/double with ranges; nullable fields preserved.

**Consent/messaging state:** preserve accepted sparring requests/matches so the messaging gate remains valid. If a pair has an accepted request but no match (or vice versa), flag for review; do not silently convert statuses. Blocks are preserved (one row per ordered pair as stored; lookups symmetric).

**Community ownership:** preserve `owner_id`/membership. If an owner is missing/deleted, apply the documented transfer/delete rule and report exceptions; do not silently orphan.

**Reports:** polymorphic targets must resolve to existing rows where possible; orphan targets are flagged, not deleted. Resolved reports preserve resolver/time; unresolved remain open.

---

## 5. Migration order and steps

1. **Preflight:** source/target access, PO approval, environment (staging/non-prod first), backup, provenance, freeze/downtime plan, rollback owner.
2. **Create target schema** (after approval; not Stage 0) with RLS/constraints; baseline counts.
3. **Auth identities** (per `AUTH-MIGRATION-PLAN.md`): create/link users, capture UUIDs, decide verification state; do not import scrypt hashes without a reviewed path.
4. **Profiles/fight profiles** in FK order; map IDs; validate 1:1, JSON, ranges, 18+/birth dates.
5. **Communities/members/forum**; preserve ownership/membership; validate roles and cascades.
6. **Events/registrations**; preserve capacity counts/waitlist; validate dates/status.
7. **Sparring requests/matches/messages**; preserve consent/messaging state; validate pairs/expiry/status.
8. **Blocks/reports/notifications**; preserve moderation/notifications; validate polymorphic targets.
9. **Token/session tables:** not migrated; ensure old sessions invalidated; no product use.
10. **Reconcile:** counts, mapping coverage, orphans, uniques, JSON/time parses, business rules, samples/checksums; fix/flag exceptions; do not “fix” source silently.
11. **Application-level checks:** login/reset/verify, sparring accept/end, event capacity/waitlist, messaging gate, blocks/reports, admin, community/forum, account deletion/transfer (on test accounts).
12. **Cutover (not Stage 0):** freeze writes, final delta, switch clients, monitor, keep rollback ready. No deployment/release in Stage 0.

---

## 6. Reconciliation and acceptance

- **Counts:** source vs target per table; mapping coverage 100% for migrated rows (or documented exclusions); no unexpected duplicates/missing.
- **Referential integrity:** no orphan FKs (or approved exceptions); unique constraints; profile/fighter 1:1; community ownership/membership; event registration uniqueness; block pair uniqueness; pending request uniqueness.
- **Values:** timestamps normalized/timezone correct; JSON valid and shape-correct; booleans/enums/statuses mapped; numeric ranges; text limits; nullable semantics.
- **Business rules:** 18+ (birth dates), verified-email gates (legacy state), block symmetry/hiding, sparring consent/status/expiry, event capacity/waitlist, message consent, admin/audit, community ownership/leave, account deletion/transfer.
- **Samples/checksums:** per-table row counts and deterministic checksums (e.g. ordered hash of key columns) where feasible; sampled records compared; report diffs.
- **Performance:** query/RLS plan sanity for discovery/conversations/admin lists; no unbounded queries.
- **Acceptance sign-off:** PO/engineering/security; blockers listed. Design/tests are not production proof.

---

## 7. Rollback and cutover safety

- **Before cutover:** keep SQLite read-only and backups; target schema/data can be discarded/restored from a snapshot; no deletion of old data.
- **If cutover is approved later:** freeze source writes, final delta, switch, monitor; rollback = restore SQLite/old backend and reverse-map any post-cutover UUID writes (export first). Document downtime/data-loss windows and reconciliation.
- **After cutover:** keep the old database available for a defined period; do not delete; export new data before any rollback; reconcile writes made after cutover.
- **Failed import:** stop, preserve target/source, fix mapping, re-run from a consistent snapshot; avoid partial production cuts.
- **Secrets/PII:** no production data/keys in chat/repo; secure storage/transfer; redact logs; least privilege; no service-role keys outside server/Edge.

---

## 8. Test plan (positive/negative; not run)

- Dry run on a non-production copy/subset: counts, mapping, FKs, uniques, JSON/time, business rules.
- Auth: login/reset/verification after migration; legacy tokens/sessions rejected; password path per decision.
- Sparring: accept/decline/cancel/expiry/duplicate/block/end/messaging; concurrent accept/register.
- Events: capacity/waitlist/concurrent registration/duplicate/closed/unregistered/roster authorization.
- Messages: consent/block/self/read state/conversations.
- Moderation/admin: blocks/reports/suspend/non-admin/resolved transitions.
- Communities/forum: ownership/membership/join/leave/moderation.
- Account deletion: re-auth, community transfer/delete, cascade, Auth deletion/revocation.
- Android/PWA: session/redirect/logout/HTTPS; no secrets in APK.
- Negative/edge: orphans, duplicates, invalid dates/JSON, suspended/deleted users, missing profiles/communities, polymorphic orphan reports.

## 9. Open PO questions

1. Is the Supabase project production/staging/new, and who owns it?
2. What is the authoritative source (dev fixture vs production backup)? Does production data exist? Are there unknown copies/backups?
3. Migration window/downtime and cutover approval; rollback criteria/owner.
4. Password path (reset/invite vs approved bridge) and whether verified status is preserved.
5. Which legacy data may be excluded/redacted (e.g. tokens, reports, messages) and retention/legal rules.
6. Storage/Realtime scope (current app uses neither) and any media/data to migrate.
7. Admin/community ownership edge cases and desired fixes (owner leave/moderator/waitlist promotion).
8. Who signs off reconciliation and cutover; what evidence is required.
