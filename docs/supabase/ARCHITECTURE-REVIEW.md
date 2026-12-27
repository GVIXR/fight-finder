# Independent Architecture Review — Stage 0 Supabase Blueprint

> **Historical planning document.** The migration was built differently; `supabase/migrations/` is the truth.

**Reviewer:** Noesis (substitute for Agent 2). **Independent Agent 2 review was NOT performed:** the delegated subagent failed with HTTP 402 (daily usage used up; resets 2026-12-25 01:47 UTC). This is a self-review, not an independent review, and does not satisfy the work order's "Agent 2 provided independent architecture review" criterion until a genuinely independent review is completed.
**Baseline reviewed:** `2492a84` (Agent B docs) plus the `create_sparring_request` RPC row; source inventory `c10d101`.
**Status:** Blueprint-only. No DDL/migration/data/auth/deploy/spend. Findings are design-level unless labeled otherwise.

---

## 1. Scope and method

- Reviewed the five Agent B deliverables and Agent A verification against `MIGRATION-INVENTORY.md` and the current Express/SQLite code.
- Assessed Android WebView/PWA fit, complexity, feature regressions, data/business-rule coverage, proportionality, conflicts, and implementation order.
- Labels: **document-verified**, **UNVERIFIED**, **design decision/PO**, **blocker**. No runtime tests or deployment were run.

---

## 2. Verdict

The architecture is coherent and broadly proportionate: it keeps a single Supabase data/auth plane, uses RLS/RPC for authorization/atomicity, confines Edge Functions to the exact matching engine and account deletion, and avoids a parallel microservice/backend. It is **not acceptance-ready** because (a) independent Agent C/2 reviews are blocked by usage limits, (b) production data/project status is unknown, (c) the scrypt/password migration path is a PO/security decision, and (d) several current quirks are flagged but not resolved (owner leave, moderator, waitlist promotion, suspended login, past-24h listing). These are blockers/PO decisions, not reasons to abandon the design.

---

## 3. Findings

| ID | Area | Severity | Finding / risk | Required action |
|---|---|---|---|---|
| ARCH-01 | Auth/migration | **Blocker** | Password migration (reset/invite vs bridge) is the highest-complexity/risk item; scrypt compatibility is not assumed. Forced reset has friction; a bridge adds plaintext/Edge risk. | PO chooses path; support/communication; security review if bridge. |
| ARCH-02 | Data | **Blocker** | Production source/status unknown; Supabase `public` empty; dev.db is fixtures. Migration size/downtime/reconciliation cannot be estimated. | PO confirms source/environment/window; provide production/backup provenance. |
| ARCH-03 | Android/PWA | **Major** | Hosted HTTPS PWA is preferred for updates/redirects/session; bundled APK is viable but complicates Auth redirects/storage and offers no offline database. WebView session storage is not hardware-backed. | PO chooses hosted vs bundled; document CSP/redirect/deep-link/session strategy; decide if native/BFF is needed for stronger assurance. |
| ARCH-04 | RLS/RPC | **Major** | RLS + `security definer` helpers + RPCs add real complexity; policy recursion/performance/grants are easy to get wrong. The design mitigates with helpers/revokes/tests, but this is the highest-change-surface area. | Enforce fixed search_path/grants; test policy recursion/performance; keep helper surface minimal; re-review after changes. |
| ARCH-05 | Edge Functions | **Minor/Major** | Matching and account deletion are justified; matching preserves the exact algorithm, deletion needs service role server-side. Edge deploy/testing/secrets/observability are not detailed. | Define Edge env/secrets, tests, logging/redaction, rollback; keep service role only there. |
| ARCH-06 | Business-rule quirks | **Major (decisions)** | Owner leave leaves dangling `owner_id`; moderator is checked but never granted; waitlist is not promoted; suspended users can log in; list includes events within 24h. These are current behaviors, not necessarily secure/ideal. | PO decides fix vs preserve; document behavior changes; migration/data checks. |
| ARCH-07 | Storage/Realtime | **Minor** | Current app uses neither; design scopes them as optional. Good restraint, but if enabled, policies/channels add complexity. | PO scope; enable only with policies/tests. |
| ARCH-08 | Migration plan detail | **Minor** | Data plan is sound on provenance/order/reconciliation/rollback, but lacks performance/load baselines, downtime estimates, and production data samples (none available). | Add after source/window known; dry run on non-prod. |
| ARCH-09 | Operations | **Minor** | Environments/secrets/observability/backup/PITR/cost are mentioned but not specified (free tier/limits, log redaction, alerting). | Define per environment; PO approval for paid/limits. |
| ARCH-10 | Coverage | **Verified** | All 15 source tables mapped (token tables intentionally retired); 125 query sites reassigned; UUID/legacy mapping, scrypt audit, business rules, and provenance are covered. A verification found and fixed one missing RPC row. | No structural gap; maintain coverage on revision. |

### What works
- One Supabase plane; RLS by default; RPC for atomicity; Edge only where server privileges/algorithm are needed; UUID + legacy map; private/public separation; no secrets in client/APK; SQLite rollback; explicit provenance; no silent fallback; no deletion.

### Complexity/regression risks
- Matching algorithm must stay behaviorally identical (Edge avoids a risky SQL port, at the cost of an extra deploy/test surface).
- Event capacity/waitlist and sparring accept/end are concurrency-sensitive; RPC locks/transactions are mandatory.
- Auth migration is user-facing and operational (email delivery, reset completion, support), not just a data job.
- WebView redirects/deep links/session persistence are Android-specific and easily missed in web-only testing.
- Preserving quirks vs fixing them is a product/security decision; the design flags them but does not silently change them.

---

## 4. Android/PWA and data fit

- **PWA/Android:** hosted HTTPS PWA is the better default; WebView loads it; APK remains a shell. Bundled assets are acceptable only with remote Supabase/HTTPS and redirect/session testing. No offline database; offline cached shell must not imply stale auth/data.
- **Data:** all source tables map; token tables retire to Auth; UUID/legacy mapping; timestamps/JSON/booleans/numerics handled; provenance separates fixtures/staging/production/unknown. No production data is assumed.
- **Business rules:** 18+, verification gates, blocks, reports, sparring consent, messaging, matching privacy, event capacity, community/forum, admin, notifications, deletion/transfer are covered. Gaps/quirks are listed for PO decisions.

---

## 5. Complexity by phase (relative; no hours without production data)

| Phase | Scope | Relative complexity | Key dependencies |
|---|---|---|---|
| 1 | Target schema, RLS, RPC/Edge boundaries, migrations in non-prod | M–L | PO/project scope; schema review; RLS tests |
| 2 | Auth migration/reset/invite, session/redirect/Android | M–L | Password-path decision; email/SMTP; WebView testing |
| 3 | Data extraction/mapping/reconciliation (if production data exists) | M–L (larger with data) | Source/provenance, downtime window, reconciliation |
| 4 | Cutover/rollback/acceptance | M | Phase 1–3 sign-off; monitoring/rollback |

No paid resources/projects without PO approval. No cutover/deploy in Stage 0.

---

## 6. Recommendations

1. Resolve SEC-01/ARCH-01 and SEC-02/ARCH-02 with PO decisions before Stage 1.
2. Complete independent Agent C/2 reviews after usage/credits restore (or re-dispatch on a working provider/model if it avoids the billing cause); do not claim independence until then.
3. Decide owner-leave/moderator/waitlist/suspended-login/past-24h behavior; document whether fixes change current behavior.
4. Specify hosted-vs-bundled Android/PWA, CSP/redirect/session strategy, and rate-limit backend.
5. Define environments/secrets/observability/backup/cost; run non-prod schema/RLS/RPC/concurrency tests before any migration.
6. Re-review any design change, especially RPC/RLS helpers, account deletion, and password migration.

---

## 7. UNVERIFIED / blockers

- Independent Agent C/2 reviews not performed (402 usage limit).
- Production project status/data source/unknown backups.
- Password path and any bridge security review.
- Auth hashing/limits/custom IDs/verification preservation/email provider.
- Storage/Realtime scope; admin role source; matching Edge ownership.
- Runtime behavior, performance, and migration outcomes (not run).
