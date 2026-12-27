# Stage 0 Final Report — Full Supabase Migration Blueprint

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Status:** Blueprint and reviews complete enough for PO decision; **independent Agent C/2 reviews were not performed** because both delegated subagents failed with HTTP 402 (daily usage used up; resets 2026-12-25 01:47 UTC). The two review docs are Noesis self-reviews, explicitly not independent. The work order's acceptance criterion "Agent C and Agent 2 have provided review" is therefore **not fully met**.
**Baseline:** `2492a84` + Agent A verification/`create_sparring_request` RPC patch; inventory `c10d101`.
**No DDL/migration/data import/auth change/deploy/release/spend was performed.** Supabase was read-only for catalog checks.

---

## 1. Current architecture

- React + TypeScript + Vite frontend; Android WebView shell (debug APK bundles the UI; production URL not established).
- Express API + SQLite (`dev.db`, `user_version=5`, 15 tables), custom auth: scrypt passwords (`scrypt$N$r$p$salt$hash`, N=16384/r=8/p=1/keylen 64/salt 16, NFKC), HS256 access JWTs, opaque refresh tokens hashed SHA-256 with rotation/reuse detection, single-use email-verification (24h) and password-reset (1h) token tables.
- Authorization mostly in Express routes with explicit checks; no DB-enforced authorization. Event capacity uses a single atomic insert with waitlist; sparring accept creates a match; messaging requires an accepted sparring request and no block.
- `dev.db` counts (46 users/profiles, 79 refresh tokens, 14 reset tokens, 2 verification tokens, 1 community/5 memberships, 2 events/1 registration, 2 reports, 1 notification; sparring/messages/blocks 0) are **local fixtures**, not production.
- Target project `wtyrfguedysnuawqgnit` is reachable (PostgreSQL 17.12) but its `public` schema has **0 application tables**; only Supabase-managed schemas exist. No app data/migrations observed. Production data status is unknown.

## 2. Target architecture

- Supabase Auth owns identity/sessions/email verification/password recovery; `public.profiles` references `auth.users`; sensitive data in `private.profile_private`; `migration.legacy_ids` maps legacy IDs.
- RLS on every exposed table; public-safe profile/fight data; private fields owner-only/admin RPC; RPCs for atomic sparring accept/decline/cancel/end, event registration/capacity, block+match ending, report resolution/suspension, community creation/membership, account data; Edge Functions for the exact matching engine and account deletion (service role server-side only).
- Supabase Storage/Realtime are designed but scoped/optional (current app uses neither); no public buckets/secrets in client/APK.
- Hosted HTTPS PWA preferred; Android WebView loads it (or bundled assets with remote HTTPS); no secrets in APK; no silent fallback; email/OAuth redirects/deep links and WebView session/logout are explicit risks.
- SQLite remains the rollback source; no deletion/overwrite before cutover acceptance.

## 3. Changes required

1. Create the target schema/migrations (Supabase) with UUIDs, private/public split, constraints/indexes, RLS, helpers, RPCs, and Edge Functions; remove custom token tables from the product path.
2. Migrate/auth identities: reset/invite (recommended) or an approved scrypt bridge; map legacy IDs; invalidate legacy sessions; do not import hashes without a reviewed path.
3. Migrate data only after provenance/source confirmation; reconcile counts/orphans/uniques/JSON/timestamps/business rules; keep SQLite.
4. Replace Express product paths with Supabase/RPC/Edge (or keep a deliberately scoped transition layer if PO approves), preserving business rules and behavior.
5. Android/PWA: hosted URL vs bundled APK, HTTPS/CORS, redirects/deep links, session persistence/logout, error/retry (no blank screen/fallback).
6. Testing: RLS negative matrix, RPC concurrency (event capacity, sparring accept/duplicate), Edge/account deletion, password/session, WebView/redirects, storage/realtime if enabled.
7. Cutover/rollback plan only after PO approval; no Stage 0 execution.

## 4. Risks and mitigations

| Risk | Mitigation |
|---|---|
| scrypt/Supabase Auth incompatibility | Reset/invite default; bridge only with security review; never plaintext/logs; no hash import assumption |
| Unknown production data/project | PO confirmation; provenance; dry run on non-prod; reconciliation/rollback |
| RLS/helper privilege escalation | Fixed search_path, auth.uid(), grants, negative tests, minimal definer surface |
| Concurrency (capacity/accept/duplicate) | RPC transactions/row locks/unique constraints; concurrent tests |
| WebView session/redirect/security | HTTPS/CSP/no secrets, redirect allowlist, clear on logout, decide native/BFF if stronger assurance needed |
| Current quirks (owner leave, moderator, waitlist, suspended login, past-24h) | PO fix-vs-preserve decisions; document behavior changes; data checks |
| Operational/cost/observability | Environments, secrets, logs/alerting, backups/PITR; no paid resources without PO |

## 5. Complexity per phase (relative)

| Phase | Scope | Complexity | Dependencies |
|---|---|---|---|
| 1 | Schema/RLS/RPC/Edge boundaries, non-prod migrations | M–L | PO scope; schema/RLS review; tests |
| 2 | Auth migration/reset/invite, sessions, Android redirects | M–L | Password path; email/SMTP; WebView testing |
| 3 | Data migration/reconciliation (if production data exists) | M–L (larger with data) | Source/provenance, window, reconciliation |
| 4 | Cutover/rollback/acceptance | M | Phase 1–3 sign-off, monitoring/rollback |

## 6. Independent review results

| Review | Status |
|---|---|
| Agent C security/functional + negative matrix | **Failed/blocked**: HTTP 402 usage limit (resets 2026-12-25 01:47 UTC); no re-dispatch unchanged. `INDEPENDENT-REVIEW.md` is a Noesis self-review, not independent. |
| Agent 2 architecture review | **Failed/blocked**: same 402; `ARCHITECTURE-REVIEW.md` is a Noesis self-review, not independent. |
| Agent A verification vs inventory | Done (`AGENT-A-VERIFICATION.md`); one missing RPC row fixed; no structural mismatch. |
| Noesis consolidation | This report. |

Self-review highlights: blockers SEC-01/02 (password path, production source/status); majors for session revocation, WebView storage, RLS helpers, polymorphic reports, event/sparring concurrency, messaging policy, admin auth, matching, rate limiting, suspension; integrity quirks (owner leave, moderator, dedupe/waitlist). Design strengths: public/private split, no secrets, no scrypt assumption, atomic RPC design, UUID/legacy mapping, provenance, no deletion, RLS intent. All runtime behavior is UNVERIFIED/not run.

## 7. PO decisions needed

1. Project status/ownership and authoritative data source; production data/unknown backups.
2. Password path: forced reset/invite (recommended) vs approved temporary scrypt bridge; security owner.
3. Hosted HTTPS PWA vs bundled APK; hosting/URL.
4. Storage/Realtime scope (current app uses neither).
5. Email/SMTP provider/templates/cost; whether verified users stay verified.
6. Admin role source/grant process; owner-leave/moderator/waitlist/suspended-login/past-24h fixes (behavior changes).
7. Rate-limit backend/shared state; migration window/downtime/rollback criteria; independent review method (credits/Keep going, wait for reset, or a working provider/model).
8. Confirm no paid resources/projects without separate approval.

## 8. Recommended implementation order

1. PO decisions (project/data, password path, hosting/scope, policy quirks, review method).
2. Non-prod schema/RLS/RPC/Edge boundaries; negative/concurrency tests; no production changes.
3. Auth migration spike (reset/invite; optional bridge only if approved), Android/WebView session/redirect tests.
4. Data dry-run/reconciliation if a source exists; production cutover plan/rollback.
5. Cutover only after PO approval and acceptance; keep SQLite/old backend read-only; monitor; no deletion.

**Stop:** Stage 0 blueprint/reviews are delivered for PO decision. Independent reviews remain outstanding (402); do not start Stage 1 migration/implementation until the password/data blockers and review method are resolved.
