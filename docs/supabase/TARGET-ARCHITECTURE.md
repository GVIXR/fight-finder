# Target Architecture — Full Supabase Backend

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Agent B — Architecture & Migration Design**
**Status:** Stage 0 blueprint only. No DDL, migration, data import, auth change, deployment, release, or spend.
**Baseline:** `c10d101` (main), which includes Agent A's `docs/supabase/MIGRATION-INVENTORY.md`.
**Source of truth:** `MIGRATION-INVENTORY.md` (SQLite v1–v5, 15 tables, 125 query sites, scrypt/token audit, business rules).
**Target project:** `wtyrfguedysnuawqgnit` — PostgreSQL 17.12, read-only access. `public` currently has **0 application tables/views**; only Supabase-managed schemas exist. No app data or app migrations were observed.

---

## 1. Goals and non-goals

### Goals
- Move the product backend from Express + SQLite + custom HS256 JWT/scrypt to Supabase Auth, PostgreSQL, RLS, Storage (where scoped), Realtime (where scoped), PostgreSQL RPC for atomic workflows, and Edge Functions for a small set of server-side needs.
- Preserve every Fight Finder business rule and the current user-visible behavior, including 18+ gates, email verification for sparring/events, consent-based messaging, blocking/reporting, matching privacy, event capacity, community/forum rules, admin actions, and account deletion/transfer.
- Keep the React + TypeScript + Vite frontend and the Android WebView shell supported.
- Keep SQLite available as a rollback source and never delete/overwrite it before cutover acceptance.
- Make authorization and atomicity enforceable in the database where possible, with a small trusted-server surface for what genuinely needs it.

### Non-goals (Stage 0)
- No production cutover, migration execution, data import, auth changes, deployment, release, or paid resources.
- No assumption that the existing scrypt hashes are compatible with Supabase Auth.
- No new public API surface that the current app does not need; no unnecessary microservices.
- No replacement of the product's business rules with client-side checks.

---

## 2. Current architecture (as-is)

- React + TypeScript + Vite SPA; Android WebView shell loads the UI (currently bundled in the APK for the debug build, or a hosted URL).
- Express API (`server/`) with `better`-style SQLite via `node:sqlite`, migrations v1–v5 in `server/src/db/migrate.ts`, seed data in `dev.db`.
- Custom auth: scrypt password hashes (`scrypt$N$r$p$salt$hash`, N=16384/r=8/p=1/keylen 64/salt 16), HS256 short-lived access JWTs, opaque refresh tokens stored as SHA-256 hashes with rotation/reuse detection, separate single-use email-verification (24h) and password-reset (1h) token tables.
- Authorization is mostly route-level in Express plus explicit checks (`isBlocked`, `assertAdult`, email-verified, ownership, `is_admin`). There is no database-enforced authorization today.
- The APK build bundles the web UI; runtime data still requires the backend. The production hosting/URL is not established in the repository.

---

## 3. Target architecture

```text
                         ┌──────────────────────────────┐
                         │ PWA (HTTPS) / Android WebView │
                         │ React + TS + Vite, Supabase JS │
                         │ no secrets in bundle/APK      │
                         └───────────────┬──────────────┘
                                 │ Auth + PostgREST + Realtime + Storage
                         ┌───────┴────────┬───────────────┐
                         │ Supabase Auth  │   Postgres    │
                         │ identity/JWT   │ public schema │
                         │ sessions/email │ RLS + RPC +   │
                         │ verification   │ views/triggers│
                         └────────────────┴───────┬───────┘
                                                  │ privileged/server-only
                                                  ▼
                                         ┌─────────────────┐
                                         │ Edge Functions   │
                                         │ matching engine  │
                                         │ account deletion │
                                         │ email/webhooks   │
                                         │ (service role    │
                                         │  only here)      │
                                         └─────────────────┘

   Legacy Express + SQLite: read-only reference / rollback source (not product runtime after cutover)
```

### 3.1 Components

| Component | Responsibility | Notes |
|---|---|---|
| React/Vite PWA | UI, client-side validation for UX, Supabase Auth client, PostgREST/RPC/Realtime/Storage calls | Same-origin/HTTPS in production; no service-role or JWT signing secret |
| Android WebView | Hosts the same PWA/UI; Supabase session in web storage; deep links for email/OAuth | Must use HTTPS; cleartext only for loopback debug; APK has no secrets |
| Supabase Auth | Sign up/login, email verification, password recovery, session refresh/revocation, JWT issuance | Preserves verification/recovery; scrypt compatibility not assumed |
| Postgres `public` | App tables, RLS, views, RPC, triggers | All exposed tables have RLS; `auth` is managed |
| Postgres `private` | Owner-only sensitive fields (e.g. exact birth date/coarse coordinates/admin/suspension if not already in a public-safe table) | Not exposed via PostgREST; accessed through owner RLS or controlled RPC |
| Postgres `migration` | `legacy_id → uuid` mapping, run metadata | Not exposed; used for reconciliation/rollback |
| Supabase Storage | Private buckets for optional avatars/event media | Not in current app scope by default; policies owner/moderator, signed URLs |
| Supabase Realtime | Authorized row/channel updates for notifications/messages/live states | Authorization per table/row; no sensitive broadcast payloads |
| Edge Functions | Matching engine (exact existing algorithm), account deletion/admin workflows, third-party email/webhooks if needed | Server-side only; service role allowed only here; never in client/APK |
| Supabase control plane | Migrations, logs, analytics, backups, env separation | PO-approved; no paid resources without approval |
| Legacy Express/SQLite | Reference implementation, read-only audits, rollback source | Decommission only after cutover acceptance; no deletion |

### 3.2 Responsibility split (client vs trusted server vs RPC vs Edge Function)

| Operation | Client | PostgREST/RLS | RPC | Edge Function | Why |
|---|---|---|---|---|---|
| Sign up/login/logout/refresh/reset/verify | Yes (Auth client) | Auth handles | — | — | Auth is the trusted identity owner |
| Read own profile/private data | Yes | Own-row RLS | Optional `get_me` | — | Row ownership |
| Public fighter cards / discovery query | Yes | Public-safe view/table RLS; discovery requires authenticated | Optional `search_fighters` | — | Column/row privacy |
| Matching ranking | No (no raw coords/km) | Eligibility filters | — | Yes (`matching`) | Exact existing ranking algorithm is complex; keep it in a trusted server function, return bands only |
| Create community + owner membership | Yes | Insert policy | `create_community` (atomic owner/membership/notify) | — | Multi-table consistency |
| Join/leave community | Yes | Select membership; join/leave via RPC/trigger | `join_community` / `leave_community` | — | Idempotent membership, notifications |
| Create/update posts/threads | Yes | Insert/select RLS (membership) | — | — | Row ownership/membership |
| Sparring request create | Yes | Insert policy with checks | — | — | Single-row invariants |
| Accept/decline/cancel sparring | Yes | No direct update | `accept_sparring_request`, `decline_sparring_request`, `cancel_sparring_request` | — | Atomic status + match/notifications + concurrency |
| Create/end match | — | No direct insert | `end_sparring_match` | — | End match + request + messaging gate atomically |
| Send message | Yes | Insert policy (accepted sparring + no block) | Optional `send_message` | — | Consent gate; RPC if trigger/audit needed |
| Event create | Yes | Insert policy (organizer) or RPC | `create_event` (adult/organizer badge) | — | Multi-column invariants |
| Event register/cancel | Yes | No direct insert; cancel delete policy | `register_for_event` (atomic capacity/waitlist) | — | Capacity cannot be exceeded |
| Reports/blocks | Yes | Insert/select RLS | `create_block` (end matches), `resolve_report` (admin/suspend) | — | Multi-table/atomic + admin authorization |
| Admin resolve/suspend | — | No client update | `resolve_report` (security definer + admin check) | — | Privileged action, audit |
| Account deletion | Yes (re-auth) | Profile/data cascade via RPC | `delete_account_data` + Edge Function to delete Auth user | Yes (`delete-account`) | Auth user deletion requires admin/service role server-side; ownership transfer/cascade in DB |
| Storage upload | Yes | Storage policies | — | — | Owner/moderator path checks |
| Realtime subscriptions | Yes | RLS/channel authorization | — | — | Row/channel authorization |

**Rule:** the client never decides authorization. PostgREST/RLS and RPC enforce it; Edge Functions are trusted server code but must still verify the caller's JWT and re-check business rules. Service-role keys exist only in Edge Function/ server secrets, never in the APK/PWA.

---

## 4. Data architecture

- **Identity:** Supabase Auth `auth.users` is the credential/email/verification source. `public.profiles` is the app's 1:1 profile, with `id uuid` referencing `auth.users.id` (`on delete cascade`). Do not duplicate credentials in `public`.
- **Public vs private:** `public.profiles` and `public.fighter_profiles` contain non-secret display data. Sensitive fields (exact email if ever needed, birth date, precise/coarse coordinates, admin/suspension/verification flags that clients must not read) live in `private.profile_private` or are exposed only through owner-scoped RPC/views. Current public cards already exclude email, birth date, and exact coordinates; preserve that.
  - The app needs `/me` to return email/age/location/availability to the owner. Use an owner-scoped RPC/view, not a public table read.
  - Admin access to private data uses controlled `security definer` RPCs with an explicit `is_admin` check and audit; not blanket client access.
- **IDs:** UUID for public/aggregate IDs; `auth.users.id` is the identity anchor. `legacy_id`/mapping lives in `migration.legacy_ids` (not exposed). Do not expose sequential SQLite IDs as public identifiers after migration.
- **Timestamps:** `timestamptz` UTC. Legacy TEXT ISO and INTEGER epoch-ms tokens are converted during migration; target token tables are retired in favor of Auth.
- **JSON:** `jsonb` for disciplines/styles/training/availability/safety requirements/gear/notifications, with shape checks where useful. Discovery uses `@>`/GIN rather than text `LIKE`.
- **Booleans:** native `boolean`; no 0/1 integers in the target.
- **Token tables:** `refresh_tokens`, `email_verification_tokens`, and `password_reset_tokens` are **not** product tables in the target; Supabase Auth owns sessions, verification, and recovery. Legacy rows are migrated/retired per the auth plan and kept read-only in SQLite for reconciliation. If Auth cannot express a current rule (e.g. custom resend policy), use an Auth hook/Edge Function, not a parallel token table.
- **Storage:** private buckets by default; no public bucket unless a specific use case requires it. Current app has no Storage usage, so this is scoped/optional and needs PO confirmation.
- **Realtime:** `postgres_changes`/private channels authorized by RLS/channel rules; do not publish message bodies or private profiles to unauthorized channels.
- **Backups:** Supabase daily backups/point-in-time-recovery per plan; SQLite backup remains the pre-migration rollback source. No deletion of SQLite.

### 4.1 Provenance (mandatory)

| Source | Classification | Evidence / status |
|---|---|---|
| `dev.db` + `-wal`/`-shm` + `seed.ts` | **Local development fixtures** | 46 users/profiles, 79 refresh tokens, etc. Seed/dev data; not production. |
| Staging | **Staging data** | No staging project/connection identified. UNVERIFIED. |
| Production | **Production data** | Unknown. Supabase `public` is empty; no production SQLite/backup in repo. UNVERIFIED. |
| Other/unknown | **Unknown data sources** | Possible copied dev.db, backups, other environments; must be confirmed before any import. |

The 46 users must never be described or treated as production volume.

---

## 5. Auth and session architecture (summary)

- Supabase Auth is the only credential/session authority. Email/password remains; OAuth is optional/out of scope unless PO requests it.
- **No scrypt drop-in.** See `AUTH-MIGRATION-PLAN.md` for reset/invite (recommended) vs a reviewed temporary bridge vs parallel auth (not recommended).
- Auth handles email verification and password recovery, with configured templates/redirects/SMTP. The app's current gates (verified email for sparring/events) are enforced in RPC/RLS or Auth settings, not only client code.
- Sessions: short-lived access JWT + rotating refresh; Supabase manages revocation. Global sign-out, password-reset revocation, and account deletion are explicit.
- Client: Supabase JS session in WebView/PWA storage; deep links for email/OAuth; logout clears session; no secrets in bundle/APK. See §7.
- Admin: `profiles.is_admin` (or an equivalent server-side role) checked in RLS/RPC; not a client-supplied role. Custom claims are optional and must be kept consistent with the database; default to DB-backed checks.

---

## 6. Realtime and Storage authorization

- **Realtime:** enable only for tables/channels that need live updates (notifications, messages, presence/status if required). Use RLS on the underlying tables and Realtime authorization/channel rules; subscribe per user/conversation. Do not expose general broadcast of private data. Message bodies remain visible only to the two participants (accepted sparring/no block); notifications only to the recipient.
- **Storage:** private buckets; objects keyed by owner (`{uid}/...`) or community/event scope with explicit policies. Upload/download via signed URLs where appropriate. Validate MIME/size; no public bucket by default. Current app has no Storage use, so this is a design extension, not a claim of existing behavior.

---

## 7. Android WebView and PWA integration

- **Preferred target:** hosted HTTPS PWA, with the Android WebView loading that URL. Benefits: updates without APK republish, consistent origin/cookies/session, standard OAuth/email redirects. The APK remains a WebView shell, not a separate backend.
- **Bundled APK option:** ship the built UI in assets and point it at the Supabase project URL (HTTPS). This works offline for the bundle but still needs network for Auth/data. It complicates redirects/storage and is less preferred unless PO requires offline-first.
- **Environment:** production HTTPS only; loopback/cleartext only debug. Release build guard must reject non-HTTPS `PWA_URL`/Supabase URL. CORS/allowed origins must include the app origin (and the in-app asset origin if bundled), not wildcards with credentials.
- **Auth redirects:** Supabase redirect URLs/Allowlist must include the PWA origin and Android app link/custom scheme; email links must open the app/PWA. Deep-link handling and token exchange must be tested on Android 11+ and older supported versions.
- **Session persistence:** persist the Supabase session in WebView/PWA storage; refresh on foreground/load; handle expired/revoked sessions with a clear login state; logout clears storage and any local caches. WebView storage is not a hardware-backed secure store; mitigate with CSP, no secrets, clear on logout/suspend/delete, and OS device encryption. If stronger security is required, a native shell/BFF with httpOnly cookies would be a separate architecture decision (not Stage 0).
- **No fallback:** never substitute `example.com` or an unreachable host. A load failure shows an error/retry, not a blank screen or silent fallback.
- **Offline:** PWA cache can show cached shell/content, but auth/data must not be silently stale; define offline behavior and conflict handling. The APK bundle is not a database.

---

## 8. Complexity, regressions, and architecture risks

- **Complexity added:** RLS policies, RPC atomic workflows, Auth migration (password reset/invite), storage/realtime if enabled, and Android redirect/session testing. Mitigate by keeping CRUD simple in RLS and isolating multi-step atomicity in RPC; only the matching engine and account deletion need Edge Functions.
- **Regression risks:** exact matching score/order; event capacity/waitlist semantics; sparring request statuses/TTL; block symmetry/end-match behavior; community owner/leave/moderator inconsistencies; admin suspend; account deletion/community transfer; email verification/recovery; notifications; 18+ calculation; timezone/DST for event times; case sensitivity of email/nickname; JSON shapes; numeric precision.
- **Preservation approach:** encode invariants in DB constraints/RPC where possible; keep the existing algorithm/behaviors as the reference; port and test with the inventory's rules; keep the old Express/SQLite as a read-only reference until acceptance.
- **Over-engineering avoidance:** no separate microservices; no client-side trust; no custom token table if Auth covers it; no Storage/Realtime until a concrete need/PO approval; no edge function for simple CRUD.
- **Unverified assumptions:** Supabase Auth password hashing support/limits; whether custom IDs can be set on Auth users; exact behavior of RLS/Realtime/Storage in this project; email provider/plan limits; hosted URL/hosting choice; production data existence; admin role model; whether Storage/Realtime are in scope. These are labeled UNVERIFIED throughout.

---

## 9. Architecture decisions (summary)

| ADR | Decision | Rationale / evidence | Status |
|---|---|---|---|
| ADR-1 | Supabase Auth owns identity/sessions; app `profiles` references `auth.users` | Single credential/verification/recovery source; avoids duplicate identity | Proposed |
| ADR-2 | UUID public IDs; `migration.legacy_ids` for reconciliation | External references/URLs; no sequential disclosure; mapping for rollback | Proposed; PO approve |
| ADR-3 | RLS on every exposed table; private data in `private`/owner RPC | Current authorization is route-only; database enforcement | Proposed |
| ADR-4 | Atomic workflows in PostgreSQL RPC (sparring accept/end, event registration, block, report resolve, community join) | Check-then-act races; capacity/consent atomicity | Proposed |
| ADR-5 | Matching engine in Edge Function; account deletion in Edge Function (service role server-side) | Exact existing algorithm; Auth user deletion needs admin privileges | Proposed; matching port/review |
| ADR-6 | No custom refresh/email/reset token tables | Auth owns these; reduces duplicate logic/secret handling | Proposed; preserve gates |
| ADR-7 | Hosted HTTPS PWA preferred; APK WebView shell loads it | Updates/redirects/session consistency; bundled option remains | PO decision pending |
| ADR-8 | Storage/Realtime only if scoped/approved | Current app uses neither; avoid unused complexity | UNVERIFIED/PO |

---

## 10. Open PO questions

1. Is `wtyrfguedysnuawqgnit` production, staging, or a new project? Who owns it?
2. What is the authoritative data source (dev fixture vs production SQLite/backup)? Does production data exist?
3. Hosted PWA vs bundled APK for production; which URL/hosting? (No deploy in Stage 0.)
4. Password migration: forced reset/invite for all users, or a reviewed temporary scrypt bridge? (Recommended: reset/invite.)
5. Are Storage and Realtime in scope, and for which features? (Current app uses neither.)
6. Email/SMTP provider and cost; Supabase built-in email vs custom provider.
7. Admin role model: `profiles.is_admin` vs custom claims/separate role; who can grant it?
8. Migration window/downtime and cutover approval; rollback criteria.
9. Any legal/retention requirements for messages/reports/location data.
10. Confirm that no paid resources/projects will be created without separate approval.
