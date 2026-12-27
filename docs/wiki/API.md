# API

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

Base: `http://localhost:8080/api/v1` (dev). All data routes require `Authorization: Bearer <accessToken>`.
Bodies are JSON and validated with zod (400 with a readable message on failure). Errors return
`{ "error": "<code>" }` optionally with `message`. Status codes: 400 validation, 401 auth,
403 forbidden, 404 not found, 409 conflict (duplicate/closed/full/waitlist rules), 429 rate limit.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | `{ email, password (>=10), nickname (3–24), birthDate }` → 201 `{ user, accessToken, refreshToken }`. 18+ enforced (403 `age_restricted`); dup email/nickname → 409; weak password → 400. |
| POST | `/auth/login` | `{ email, password }` → 200 token pair; bad credentials → 401. |
| POST | `/auth/refresh` | `{ userId, refreshToken }` → new pair (old revoked); reuse/invalid → 401. |
| GET | `/auth/me` | Owner-only profile incl. email/age/location/availability. |
| DELETE | `/auth/account` | `{ password }` re-confirmation → 200 `{ deleted: true }`; revokes tokens, frees email, cascades content, transfers owned communities to the oldest member (or removes them). |

## Fighters & discovery

| Method | Path | Notes |
|---|---|---|
| GET | `/fighters` | `q`, `discipline`, `skillLevel`, `weightMin/Max`, `lat/lng/radiusKm`, `limit` (1–50), `offset`. Returns distance **bands** (never raw km/coords). Excludes self/blocked. |
| GET | `/fighters/:id` | Public card (no email/birth date/coords). |
| PUT | `/fighters/me/profile` | Upsert profile: disciplines, skillLevel, experienceYears, weightKg, heightCm, preferredStyles, trainingTypes, availability (`{day 1–7, from, to}`), lookingForSparring, aboutSafety (<=500). |
| PATCH | `/fighters/me` | Public fields: nickname (unique), bio (<=500), city/region/country, optional coarse lat/lng (rounded on write). |

## Matching

| Method | Path | Notes |
|---|---|---|
| GET | `/matching/candidates?limit=` | Ranked candidates with `{ fighter, score: { total, breakdown, flags } }` (no raw distance). |

## Sparring (mutual consent)

| Method | Path | Notes |
|---|---|---|
| POST | `/sparring/requests` | `{ addresseeId, message?, ruleset, venueType, gearRequired[], safetyAck: true }`. 18+ both; blocks → 403; duplicate pending pair (either direction) → 409; self → 400. |
| GET | `/sparring/requests?box=in\|out` | Requests for the viewer. |
| POST | `/sparring/requests/:id/accept` | Addressee only, pending, not expired → creates match; 403/409/410 otherwise. |
| POST | `/sparring/requests/:id/decline` | Addressee only, pending only. |
| POST | `/sparring/requests/:id/cancel` | Requester only, pending only. |
| GET | `/sparring/matches` | Active matches for the viewer. |
| POST | `/sparring/matches/:id/end` | Either participant. |

## Messaging (accepted partners only)

| Method | Path | Notes |
|---|---|---|
| GET | `/messages/conversations` | Partners from active matches (blocked excluded), last message + unread count. |
| GET | `/messages/conversations/:partnerId` | History (marks incoming read); 403 unless accepted partner & not blocked. |
| POST | `/messages` | `{ recipientId, body (1–2000) }`; 403 unless accepted partner & not blocked. |

## Communities

| Method | Path | Notes |
|---|---|---|
| GET | `/communities?q=` | List/search with memberCount/owner. |
| POST | `/communities` | Create (name, description, city, region, country, disciplines[]); creator is owner. |
| GET | `/communities/:slug` | Detail (+ `yourRole` if member). |
| POST | `/communities/:slug/join` \| `/leave` | Join/leave; join returns community with `yourRole`. |
| GET/POST | `/communities/:slug/threads` | List / create (members only; title 3–120, body <=5000). |
| GET/POST | `/communities/threads/:id/posts` | List / reply (members only; body 1–2000). |
| DELETE | `/communities/posts/:id` | Author or owner/moderator only. |

## Events

| Method | Path | Notes |
|---|---|---|
| GET | `/events?city=&discipline=` | Upcoming events with organizer + registeredCount. |
| POST | `/events` | Create (title, discipline, format, ruleset, venue, city, startsAt, endsAt?, capacity 1–1000, safetyRequirements[]); creator is organizer; endsAt before startsAt → 400. |
| GET | `/events/:id` | Detail (+ `yourRegistration` if any). |
| POST | `/events/:id/register` | `{ weightKg? }`; 18+; atomic capacity → `registered`/`waitlist`; duplicate → 409; closed → 409. |
| POST | `/events/:id/unregister` | Cancel own registration; 404 if not registered. |
| GET | `/events/:id/registrations` | Organizer only (403 otherwise). |

## Moderation & notifications

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/moderation/blocks` \| `/moderation/blocks/:userId` | List/add block (ends active matches); `POST /moderation/blocks/:userId/unblock`. |
| POST | `/moderation/reports` | `{ targetKind, targetId, reason, details? }` → 201 (stored for review). |
| GET | `/notifications` | Recent notifications + unread count. |
| POST | `/notifications/read-all` | Mark all read. |

## Examples

```bash
# Register
curl -s -X POST http://localhost:8080/api/v1/auth/register \
  -H 'content-type: application/json' \
  -d '{"email":"me@example.com","password":"password123","nickname":"mypro","birthDate":"1995-01-01"}'

# Delete my account (re-confirm password)
curl -s -X DELETE http://localhost:8080/api/v1/auth/account \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"password":"password123"}'
```

## Privacy rules (server-enforced)

- No email/birth date/coordinates in public responses; distance bands only; refresh tokens hashed;
  access tokens short-lived; rate limits on auth and globally. See `docs/security.md`.