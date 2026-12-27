# Security & Functional Review — Stage 0 Supabase Blueprint

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Reviewer:** Noesis (substitute for Agent C). **Independent Agent C review was NOT performed:** the delegated subagent failed with HTTP 402 (daily usage used up; resets 2026-12-25 01:47 UTC). This document is a self-review, not an independent review, and does not satisfy the work order's "Agent C provided independent review" criterion until a genuinely independent review is completed.
**Baseline reviewed:** `2492a84` (Agent B docs) plus the `create_sparring_request` RPC row; source inventory `c10d101`.
**Status:** Blueprint-only. No DDL/migration/data/auth/deploy/spend. Findings are design-level unless labeled otherwise.

---

## 1. Scope and method

- Reviewed `MIGRATION-INVENTORY.md`, `TARGET-ARCHITECTURE.md`, `SCHEMA-DESIGN.md`, `RLS-POLICY-MATRIX.md`, `AUTH-MIGRATION-PLAN.md`, `DATA-MIGRATION-PLAN.md`, and relevant `server/` source (auth, routes, db/migrate.ts, lib).
- Checked RLS/privilege escalation, profile privacy/18+, block/report, sparring consent/acceptance, matching, event capacity, message privacy, admin authorization, password/session lifecycle, Storage/Realtime, Android/PWA, and data provenance.
- Labels: **verified by document/source review**, **UNVERIFIED**, **design decision/PO**, **blocker**. No runtime tests were run; a design is not evidence of runtime behavior.
- Severity: Critical = security/privacy/data-loss/acceptance blocker; Major = rule/integrity/concurrency/auth gap needing a fix before Stage 1; Minor = polish/documentation/risk.

---

## 2. Findings

| ID | Area | Severity | Finding / risk | Required action | Status |
|---|---|---|---|---|---|
| SEC-01 | Auth/migration | **Blocker (PO/security)** | scrypt hashes are not assumed compatible with Supabase Auth. The plan recommends reset/invite, but does not execute/choose a path. Without it, existing users cannot migrate; a temporary bridge would briefly handle plaintext. | PO chooses reset/invite (recommended) or an approved bridge with security review; document user communication/support. | Open blocker |
| SEC-02 | Data provenance | **Blocker (PO)** | Project `public` is empty; production data/source unknown. The 46 dev users are fixtures, not production. Cannot reconcile/migrate or size the job. | PO confirms project status, authoritative source, production existence, and unknown backups. | Open blocker |
| SEC-03 | Sessions | **Major** | Current access JWTs are stateless with no revoke-access endpoint; password reset only deletes refresh tokens. Target must rely on Supabase Auth revocation/short TTL; global logout/reset must invalidate sessions. Otherwise logout/reset may not immediately kill old access tokens. | Define access TTL, revocation/global sign-out, reset/suspension/deletion behavior; test token expiry/revocation. | Design gap; implement/test |
| SEC-04 | Android/PWA | **Major** | WebView/PWA session storage (localStorage/IndexedDB) is not hardware-backed and is accessible to script/XSS. Mitigations: HTTPS/CSP, no secrets, clear on logout/suspend/delete, OS encryption. If higher assurance is required, a native/BFF httpOnly-cookie design is a separate decision. | Document threat model/CSP/session storage; decide whether WebView storage is acceptable; test logout/clear/redirects. | Open risk |
| SEC-05 | RLS helpers | **Major** | `security definer` helpers (`is_current_admin`, `has_blocked`, `is_suspended`) can bypass RLS if `search_path`, `auth.uid()`, and execute grants are not tightly controlled. | Fixed empty search_path, no client-supplied user ids, revoke from public/anon, grant to authenticated; add privilege-escalation tests. | Design control; verify |
| SEC-06 | Reports | **Major** | `reports.target_id` is polymorphic with no FK; `resolved_by` no FK in source. Admin suspend must not target arbitrary/non-user IDs; resolve non-open must fail. | RPC validates target kind/existence, open status, user target for suspend; add FKs where possible; tests. | Design gap; implement/test |
| SEC-07 | Events/concurrency | **Major** | Capacity/waitlist correctness depends on locking in `register_for_event`; check-then-act or a count without a lock can over-register. | Lock event row/count inside the RPC transaction; concurrent registration tests at capacity/boundary. | Design requirement; test |
| SEC-08 | Sparring/concurrency | **Major** | Accept must re-check caller/addressee, pending/expired, adult, verified, and blocks (a block can occur while pending), and create exactly one match. Concurrency must not create two matches. | RPC transaction/row locks + unique request; concurrent accept/decline/duplicate tests. | Design requirement; test |
| SEC-09 | Messaging | **Major/UNVERIFIED** | Insert/consent policy with subqueries on `sparring_requests`/`blocks` may be affected by RLS recursion or may allow non-participants if poorly written. Use a controlled helper/RPC and test. | Define helper/RPC; test non-participant insert, block either direction, expired/ended requests, read-state updates. | Design gap; test |
| SEC-10 | Admin | **Major** | Admin must be DB-backed (`private.profile_private.is_admin`) or a reliably signed claim; no client role. Helper function must not be abused. | Keep DB-backed default; explicit checks in `resolve_report`/admin list; test non-admin/arbitrary suspension. | Design; verify |
| SEC-11 | Matching | **Major** | Edge matching must use the caller's JWT/RLS and return only bands; if it uses service role, it must re-apply filters/self/blocked/suspended and never return raw km/coords. | Define token/role/data access; test unauthorized/blocked/suspended/raw-data cases. | Design; test |
| SEC-12 | Rate limiting | **Major/UNVERIFIED** | Current rate limiting may be per-instance/in-memory; multiple instances or restart weaken login/reset/register protection. | Confirm backend/shared store or rely on Auth limits; add test/abuse controls. | Verify/implement |
| SEC-13 | Suspension | **Major** | Current login does not check `suspended_until`; suspended users may obtain sessions and use endpoints until blocked by `requireUser`. Target must define login/refresh/reset behavior. | Decide/fix: block login/refresh/reset for suspended accounts; consistent messaging/tests. | Design decision; implement/test |
| SEC-14 | Secrets/hashes | **Minor** | `dev.db` contains password hashes/token hashes; it is a local fixture and ignored, but must not be committed/shared. | Keep ignored/encrypted; never paste; use synthetic data for tests. | Process check |
| SEC-15 | Integrity | **Major (low exploit)** | Owner leave can leave `owner_id` pointing to a non-member; moderator role is checked but never granted; report dedupe/rate limit absent. | Decide proposed fixes (owner transfer/delete, role grant, dedupe/rate limit) with PO; migration validation. | Design decision |
| SEC-16 | Storage/Realtime | **Minor/UNVERIFIED** | Not in current app scope. If enabled, private buckets/RLS/channel authorization are required; no public buckets or secrets in client. | Scope/PO; policies/tests before enable. | Not in scope |

### What the design gets right
- Public/private split and no secrets in client/APK; no scrypt drop-in assumption; no deletion of SQLite; explicit provenance; RPC for atomic multi-step writes; RLS intended on every exposed table; Edge Functions limited to matching/account deletion; no silent fallback/HTTPS guard.

---

## 3. Negative-test matrix (design expectations; not run)

| Area | Negative scenario | Expected | Enforced by |
|---|---|---|---|
| RLS | A selects/updates/deletes B's row via exposed table/API | 0 rows/403/constraint; no service key in client/APK | RLS |
| Profile/18+ | Public profile/owner fields; under-18 registration/contact-sport/event; invalid/future birth date | Sensitive fields absent; 18+ gates reject; stable codes | RLS/RPC/Auth |
| Block/report | Block hides from discovery/request/chat; blocked user told; unblock; invalid report target; resolve non-open; suspend non-user; non-admin | No exposure/notification; 403/409/404; only admins resolve; valid targets | RLS/RPC |
| Sparring | Requester accepts; addressee cancels; duplicate pending; expired; self; blocked either direction; two matches; end doesn't end messaging; message without accepted request | One match or 409/410; messaging gated; no two matches | RPC/RLS |
| Matching | Filters; blocked/self included; raw km/coords; bad limit/offset; suspended 500; unstable ranking | Filters/bands correct; bounded; no 500; deterministic | Edge/RLS |
| Events | Concurrent over-capacity; duplicate/closed/unregistered; non-organizer roster; cancel; waitlist promotion | No over-capacity; waitlist per design; organizer-only roster; documented promotion | RPC/RLS |
| Messages | Chat outside accepted sparring; block/self; sender read receipts; edit/delete absent; non-match conversations | 403/404; only recipient read state; no unauthorized history | RLS/RPC |
| Admin | Non-admin; dismiss/suspend; days outside 1–365; already resolved; arbitrary suspension | 403/400/409; allowed transitions only; no unintended suspension | RPC/definer |
| Password/session | Wrong password; refresh reuse; reset after use; expired/used token; logout/revoke; delete without re-auth | Generic invalid; reuse revokes; used tokens rejected; re-auth required; cascade/transfer | Auth/RPC/Edge |
| Storage/Realtime | Anonymous/foreign access; path bypass; unauthorized channel; secret in client/APK | Denied; ownership/channel checks; no secrets | Storage/Realtime policies |
| Android/PWA | Cleartext/HTTPS; CORS/origins; OAuth/email redirect/deep links; session persistence/logout; secret in APK | Policy/redirects work; session clears; no secrets | Build/CI/manual |

---

## 4. Blockers and PO decisions

1. **SEC-01:** password migration path (reset/invite recommended vs approved bridge). Security owner/PO.
2. **SEC-02:** project status/authoritative production source/unknown backups. PO.
3. **SEC-03/13:** session revocation/suspension semantics; define and test.
4. **SEC-04:** whether WebView storage is acceptable or a native/BFF cookie design is required.
5. **SEC-12:** rate-limit backend/shared state.
6. **SEC-15:** owner leave/moderator/dedupe/waitlist fixes (behavior changes).
7. Independent Agent C/2 reviews are still required for the work order's acceptance criterion; this self-review is not a substitute.

---

## 5. Re-review requirements

- If the design changes (especially RPC/RLS helpers, password path, account deletion, owner-leave/moderator, Storage/Realtime), re-review the changed design and record what was re-reviewed.
- Independent review should use the same baseline (`2492a84` + verification patch) and must not implement.
- Runtime evidence labels: automated/manual/not run/blocked. No runtime acceptance is claimed.
