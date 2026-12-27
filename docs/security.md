# Security & safety notes — Fight Finder

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

Scope: MVP hardening, not a certification. See `docs/research.md` §7 for the research-backed safety
framework (consent, minors, location privacy, app-store requirements).

## Implemented controls

- **Passwords:** scrypt (N=16384, r=8, p=1, 16-byte salt, 64-byte key), timing-safe comparison;
  no plaintext/ reversible storage; 10-char minimum enforced server-side.
- **Sessions:** short-lived HS256 JWT access tokens (15 min default); opaque refresh tokens stored
  hashed (SHA-256), rotated on use, revoked on reuse/detection; logout revokes all refresh tokens.
- **Authz:** every data route requires a valid token; ownership/role checks per object (addressee
  only accepts; organizer only lists registrations; moderators/authors delete posts; message consent
  requires an accepted request and no blocks).
- **Input validation:** zod schemas per route (types, lengths, ranges, enums, ISO datetimes,
  end-after-start, day/time sanity in matching engine); unexpected input → 400.
- **SQL injection:** all queries use parameterized statements (node:sqlite prepared statements).
- **Rate limiting:** global per-IP fixed-window limiter + stricter auth endpoints (10/min per IP for
  register/login); 429 with Retry-After. (In-memory; production should use a shared store — see
  `docs/deployment.md`.)
- **Privacy:** no email/birth date/coordinates in public responses; distance bands only; refresh
  tokens hashed; request bodies bounded (128 kb JSON limit); no data in logs by default.
- **Privacy of location:** optional coarse coordinates (~1 km rounding on write), used only
  server-side for distance/filters/matching; clients never receive exact km/coords.
- **Headers:** `x-powered-by` disabled; no CORS wildcard (same-origin deployment by default).
- **Client-side:** React escaping (no dangerouslySetInnerHTML), tokens in localStorage (acceptable
  for MVP; note XSS risk — no dangerous HTML rendering; httpOnly cookies are a future option).

## Known limitations / future work

- **No CSRF token mechanism** — acceptable for same-origin Bearer-token usage (browsers do not
  automatically attach Authorization headers), but if cookie sessions are added, CSRF protection
  (double-submit or SameSite=Strict) is required.
- **In-memory rate limit store** resets on restart and is per-instance; use Redis/proxy limiter for
  multi-instance deployments.
- **No email verification / password reset** in the MVP (add with email delivery; do not put
  secrets in repos).
- **No automated moderation of messages/posts** (only reports + blocks). Consider rules-based
  filters (e.g. contact-info heuristics) later; report review is operational.
- **No account deletion** yet (roadmap) — important for app-store requirements (Play requires
  in-app/web deletion for user-data apps).
- **JWT secret fallback** exists only for dev; production refuses to boot without a strong secret.
- **SQLite single-writer**: fine for MVP/small deployments; move to Postgres for scale
  (documented in `docs/deployment.md`).

## Threat highlights addressed

- Cold-outreach abuse → messaging gated behind accepted sparring matches.
- Harassment/stalking → block is immediate and symmetric in effect, ends matches; report flow.
- Stalking via location → coarse storage, bands in responses, no exact coords public.
- Minors in contact sport → 18+ gate on register, sparring requests, and event create/register.
- Duplicate/spammy requests → duplicate prevention (both directions) + rate limits.
- Capacity bypass → waitlist logic at insert; registration lists organizer-only.

## Before public launch (owner/ops)

1. Legal review (liability, privacy/age assurance, local rules) and a moderation/SLA process.
2. Email verification, password reset, account deletion.
3. Move rate limiting + sessions to shared infrastructure if scaling beyond one instance.
4. Add an admin review queue (reports → action/suspension) and audit logs.
5. Security testing (external) and dependency audit (`npm audit`), including transitive licenses
   (see `docs/research.md` §4 for the license policy, including the react-leaflet rejection).