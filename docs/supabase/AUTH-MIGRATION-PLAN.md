# Auth Migration Plan — Full Supabase Backend

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Agent B — Architecture & Migration Design**
**Status:** Stage 0 blueprint only. No auth changes, no user creation, no password import, no deployment.
**Baseline:** `c10d101`; source: `MIGRATION-INVENTORY.md` §8 (scrypt/tokens), `SCHEMA-DESIGN.md` §6.
**Target project:** `wtyrfguedysnuawqgnit` — Supabase Auth available; app schema empty; no production auth data observed.

---

## 1. Current auth behavior (preserve)

- **Passwords:** Node scrypt, format `scrypt$N$r$p$salt$hash`, N=16384, r=8, p=1, keylen 64, 16-byte random salt, NFKC normalization, `timingSafeEqual`; verify uses stored parameters and 128 MB maxmem. Password policy in app: 10–128 chars (register/reset); login 1–128.
- **Access tokens:** HS256 JWT, subject numeric user id, claims `email`, `typ: 'access'`, configurable TTL; stateless; no server revocation of access tokens.
- **Refresh tokens:** opaque 32-byte base64url, stored only as SHA-256 hex, rotated on use, old revoked, reuse revokes all refresh tokens for the user, expiry checked. Refresh endpoint requires userId + token and checks the match.
- **Email verification:** single-use token, SHA-256 hash, 24h TTL; consuming sets `users.email_verified_at`. Verification not required to register/log in; required for sparring requests and event registration. Resend requires auth; generic response.
- **Password reset:** single-use token, SHA-256 hash, 1h TTL; consuming deletes all refresh tokens; generic forgot-password response; reset updates password.
- **Sessions/logout:** no explicit logout/revoke-access endpoint; password reset/account deletion revoke refresh tokens. Suspended users rejected by `requireUser` on normal requests; login itself does not check suspension (current behavior).
- **Account deletion:** password re-confirmation; transfer owned communities to oldest member (rowid order) or delete community if none; cascade data. Auth identity deletion is app-side (DB user row), not a separate IdP.
- **Rate limits:** per-route middleware (register/login/forgot 10/min); verify backend/shared storage and whether it is instance-local.
- **Email:** custom mailer/SMTP; no provider config in repo. Current app sends verification/reset links using `PUBLIC_APP_URL`/request host.

**Data provenance:** `dev.db` has 46 users, 79 refresh tokens, 14 reset tokens, 2 email-verification tokens (local fixture, not production). Production auth data is unknown/UNVERIFIED; no production export exists in the repo. Do not treat dev counts as production.

---

## 2. Target auth model

- **Supabase Auth is the only credential/session authority.** Email/password remains; OAuth optional/out of scope unless PO requests.
- Auth owns signup, login, session refresh/revocation, email verification, password recovery, and JWT issuance. The app keeps UX/gates (18+, verified email for sparring/events) in RPC/RLS/Auth settings.
- **No custom `refresh_tokens`, `email_verification_tokens`, or `password_reset_tokens` product tables.** Legacy tables are not migrated as active auth data; they remain read-only in SQLite for reconciliation. If a current rule cannot be expressed by Auth, use an Auth hook/Edge Function with explicit audit — not a parallel token table.
- **No scrypt drop-in assumption.** Supabase Auth manages passwords with its own hashing. The public/admin API generally sets passwords from plaintext; it is not assumed to accept the app’s hash string. Verify against the target Auth version/plan before any idea of hash import; do not rely on it.
- **Identity:** `auth.users.id` is the anchor; `public.profiles.id` references it. Supabase issues UUIDs. The plan assumes custom IDs cannot be set on Auth users (UNVERIFIED); a legacy map stores old numeric IDs.
- **Admin/roles:** `private.profile_private.is_admin` (or a server-verified role) checked by RLS/RPC; do not trust a client role claim alone. Custom claims are optional and must be synchronized; default DB-backed.
- **Email:** Auth is source of truth. App profiles do not duplicate email. Email change (if added) must re-verify and revoke/adjust sessions per policy.

---

## 3. Password migration options

| Option | Description | Pros | Cons / risks | Recommendation |
|---|---|---|---|---|
| A. Forced reset/invite (recommended) | Create/link Auth identities; require every user to set a new password via reset/invite/email link. No hash import. | Simplest, secure, no plaintext/hash handling; preserves KDF policy; Auth recovery/verification built in | User friction; email delivery required; inactive users may need support; temporary lockout | **Recommended** for all users, with a clear notice/support path |
| B. Temporary scrypt verification bridge | Edge Function verifies the old scrypt hash with the submitted password, then (server-side) sets a Supabase Auth password (e.g. same plaintext or a one-time value) and/or signs the user in; disable after migration | Avoids forced reset for everyone; preserves login | Edge Function briefly handles plaintext; logs/memories/rate-limit/audit risks; needs security review; still needs Auth user creation; complexity; not a long-term auth path | **Only if PO/security approves** and volume/friction justifies; high-risk, not default |
| C. Parallel auth (Express + Supabase) | Keep custom login for a transition, dual issuers/sessions | Avoids immediate reset | Two credential/session authorities, inconsistent revocation/logout, higher attack surface/complexity | **Not recommended** |

**Hash import:** do not attempt to insert the app’s scrypt string into Auth as a drop-in. If a hash-import capability is claimed by the target, verify it in a non-production project with a test account and document the exact API/behavior; otherwise treat it as unavailable. Even if supported, a controlled import needs a security review and rollback plan.

**Bridge guardrails if B is approved:** server-side only; no plaintext in logs/errors/analytics; short-lived memory handling; rate limits; re-authentication; audit; restrict to a migration window; force a password change/reauth afterward; never store the submitted password; test on a subset; define kill switch. This is a PO/security decision, not an implementation task.

---

## 4. Account/ID mapping and migration sequence

1. **Freeze/export metadata (no secrets):** email (normalized), nickname, birth_date, profile/fight fields, flags (organizer/admin/suspended/verified) from the authoritative source. Do not export password hashes to the client/repo; they stay in the locked source if a bridge is ever approved.
2. **Create Auth identities:** create Supabase users with email (normalized) and appropriate email-confirmation/invite settings; capture generated UUIDs. Assume IDs are generated; store `migration.legacy_ids(entity='profiles', legacy_id, new_id)`.
3. **Handle duplicates/edge cases:** case-insensitive email collisions (Auth policy), nickname duplicates/format, users missing profiles, suspended/deleted users, orphan token rows, communities owned by users, reports/messages referencing users. Resolve per reconciliation; do not invent identities.
4. **Copy profile/fight data** in FK order; preserve values/units/timezones; JSON parse/validation; UUIDs in place of integers; no token data.
5. **Verification state:** decide whether existing verified users remain verified (server-side controlled update) or must re-verify. Default security-first: re-verify unless PO/security approves preserving verified status. Never let a client set verification.
6. **Sessions:** invalidate all existing custom sessions; users log in via Auth. Legacy refresh hashes cannot be exchanged for Auth sessions. No silent session carryover.
7. **Password reset/invite delivery:** configure Auth redirect URLs/templates/SMTP; track sends/failures; support path; avoid sending passwords in plaintext; use single-use reset links.
8. **Reconcile:** counts per table, email/nickname uniqueness, profile/fight 1:1, orphan FKs, business-rule spot checks (18+, verified gates, community ownership), login/reset/verify tests, and a diff report.
9. **Cutover/rollback:** not executed in Stage 0. Keep SQLite read-only; if cutover is approved later, freeze writes, final delta, switch clients, monitor, and define rollback (restore SQLite/old backend; reverse-map UUIDs; reconcile post-cutover writes).

**Account deletion (target):** re-authenticate → RPC transfers owned communities (oldest member by `joined_at, user_id`, or deletes if none) and deletes profile/private/fighter data → Edge Function deletes the Auth user with service role server-side → revoke sessions. Preserve cascade/transfer rules; no soft delete/legal hold unless PO adds.

**Suspension/deletion:** Auth may need to ban/restrict the identity; DB `suspended_until`/RLS/RPC gates must align. On deletion, transfer/delete owned communities first; cascade related data; handle reports/messages/notifications per retention/legal rules.

---

## 5. Email verification and password recovery

- Configure Auth email templates, redirect URLs/allowlist (PWA origin, Android app link/custom scheme), and SMTP (built-in or custom; cost/PO approval). Preserve single-use, expiry, and generic responses.
- **Verification gate:** current rules require verified email for sparring requests and event registration; not for register/login. Enforce in RPC/RLS or Auth settings; do not rely on the client. If Auth enforces confirmation at signup, that may tighten behavior — PO decision.
- **Resend:** rate-limited, generic response, authenticated; Auth handles token creation/invalidation.
- **Recovery:** Auth reset flow; single-use token; revoke sessions on reset (Auth behavior to verify); redirect/deep link on Android; expiry/used-token rejection; no password in URLs/logs.
- **Email changes:** if supported, require re-verification and session/security review; current app has no email-change flow.
- **Deliverability:** SPF/DKIM/DMARC, bounce/complaint handling, fallback/support; no paid provider without approval.

---

## 6. Session lifecycle, WebView/PWA, and security

- Access/refresh: Supabase Auth manages tokens/rotation/revocation. Client uses the Supabase JS client; refresh on load/foreground; handle expiry with re-login; global sign-out; revoke on password reset/email change/suspension/deletion per Auth/admin actions.
- **Android WebView/PWA:** persist session in web storage (IndexedDB/localStorage per Supabase client config); deep links for email/OAuth; redirect allowlist; logout clears session/local caches; expired/revoked shows login. WebView storage is not hardware-backed; mitigate with CSP, no secrets, HTTPS, OS encryption, clear-on-logout/suspend/delete. If stronger isolation is required, a native/BFF httpOnly-cookie design is a separate decision (not Stage 0).
- **No secrets:** no service-role/JWT signing secret in client/APK; Edge Functions server-only; APK has no backend keys. Do not commit tokens/session data.
- **Rate limiting/abuse:** Auth built-in protections plus app/Edge limits for register/login/reset/resend; CAPTCHA/lockout only if PO/security requires; generic errors; no user enumeration.
- **Password policy:** preserve 10–128 where possible; Supabase minimum/maximum and breach checks are configuration/version-dependent (UNVERIFIED). Do not weaken the KDF; Auth hashing is not scrypt from the app.
- **MFA:** not currently used; optional/out of scope unless PO requests. If added, enroll/verify/recovery codes and RLS/session impacts.
- **Suspension/deleted accounts:** Auth ban/deactivation + DB suspension + RPC gates; ensure login/refresh/reset/reset-password behavior is defined and tested (current login does not check suspension — decide/fix).

---

## 7. Test plan (positive/negative; not run)

- Signup/login/refresh/logout/global sign-out; password reset (used/expired/reuse), email verification (used/expired/resend), wrong password, generic responses, rate limits.
- Migration mapping: every source account mapped/duplicate/orphan; counts; login with new credentials; legacy sessions rejected; password reset/verification emails; Android deep links/WebView logout.
- 18+/verified gates for sparring/events; suspension; account deletion re-auth/community transfer/cascade; admin authorization.
- Security: no hashes/secrets in logs/client/APK; no user enumeration; token rotation/reuse; session revocation; WebView storage clearing.
- Evidence labels: automated/manual/not run/blocked. Design is not runtime proof.

## 8. UNVERIFIED / PO decisions

1. Is `wtyrfguedysnuawqgnit` production/staging/new, and who owns it?
2. Authoritative source and whether production auth data exists; dev.db is a fixture.
3. Password path: forced reset/invite (recommended) vs approved temporary bridge vs other. Who approves a bridge/security review?
4. Can existing verified users remain verified, or must all re-verify? Who may mark verification server-side?
5. Auth password policy/limits/hashing and whether any hash-import capability exists (do not assume).
6. Can Auth users have custom IDs? (Assumed no; generated UUID + map.)
7. Email/SMTP provider, templates, redirect domains, cost/PO approval; Android deep-link scheme/app link.
8. Session storage strategy for WebView/PWA; whether a native/BFF cookie design is required.
9. Suspension semantics (login/refresh/reset) and deletion/retention/legal hold.
10. MFA/OAuth in scope? (Currently no.)
