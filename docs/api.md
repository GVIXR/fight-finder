# API reference — Fight Finder (`/api/v1`)

> **Outdated:** this describes the previous Express + SQLite backend. The app now runs on Supabase; see
> the README and `HANDOFF.md`.

Base: `http://localhost:8080/api/v1` (dev). Auth: `Authorization: Bearer <accessToken>`.
All request bodies are JSON and validated with zod (400 with a readable message on failure).
All data routes require authentication (privacy-first MVP). Errors return `{ "error": "<code>" }`
optionally with `message`.

## Auth

| Method | Path | Body / notes | Success |
|---|---|---|---|
| POST | `/auth/register` | `{ email, password (>=10), nickname (3-24 `[A-Za-z0-9_-]`), birthDate (YYYY-MM-DD) }` → 201 `{ user, accessToken, refreshToken }`. 18+ enforced (403 `age_restricted`); dup email/nickname → 409; weak password → 400. |
| POST | `/auth/login` | `{ email, password }` → 200 `{ user, accessToken, refreshToken }`; bad credentials → 401 (no user enumeration detail). |
| POST | `/auth/refresh` | `{ userId, refreshToken }` → 200 new token pair (old refresh revoked); invalid/expired/used → 401. |
| GET | `/auth/me` | Requires auth → `{ user, email (owner only), age, location: {lat,lng}, availability }`. |
| DELETE | `/auth/account` | Requires auth + `{ password }` re-confirmation → 200 `{ deleted: true }` (401 wrong password). Revokes tokens, frees email, cascades tokens/requests/matches/messages/reports/memberships/posts/organized events. Owned communities transfer to the oldest member (or are removed if there is none). |

## Fighters & discovery

| Method | Path | Notes |
|---|---|---|
| GET | `/fighters` | Query: `q`, `discipline`, `skillLevel`, `weightMin`, `weightMax`, `lat`, `lng`, `radiusKm`, `limit` (1–50, default 20), `offset`. Returns `{ total, fighters[] }`. With lat/lng, returns `distanceBand` (e.g. `1–5 km`) — **never raw km/coords**. Excludes self and blocked users. |
| GET | `/fighters/:id` | Public fighter card (no email/birth date/coords). |
| PUT | `/fighters/me/profile` | Upsert fighter profile: `primaryDiscipline`, `disciplines[]`, `skillLevel` (beginner/intermediate/advanced/pro), `experienceYears` (0–80), `weightKg` (0–300, nullable), `heightCm` (100–250, nullable), `preferredStyles[]`, `trainingTypes[]` (sparring/drilling/padwork/conditioning/competition), `availability[]` (`{day 1-7, from HH:MM, to HH:MM}`), `lookingForSparring`, `aboutSafety` (<=500). |
| PATCH | `/fighters/me` | Update public account fields: `nickname` (unique), `bio` (<=500), `city`, `region`, `country`, optional coarse `lat`/`lng` (rounded to ~1 km on write). |

## Matching

| Method | Path | Notes |
|---|---|---|
| GET | `/matching/candidates?limit=` | Ranked candidates (looking for sparring, not self/blocked) with `{ fighter, score: { total, breakdown, flags } }` (no raw distance). Returns `{ total, candidates, needsProfile? }`. |

## Sparring (mutual consent)

| Method | Path | Notes |
|---|---|---|
| POST | `/sparring/requests` | `{ addresseeId, message? (<=500), ruleset (light-contact/point-sparring/grappling/full-contact), venueType (gym/dojo/ring/mat-room/open-space), gearRequired[], safetyAck: true }`. 18+ both sides; blocks → 403; duplicate pending pair (either direction) → 409; self → 400. |
| GET | `/sparring/requests?box=in\|out` | List requests for the viewer (newest first). |
| POST | `/sparring/requests/:id/accept` | Addressee only, pending only, not expired → creates match; 403 otherwise, 409 if not pending, 410 if expired. |
| POST | `/sparring/requests/:id/decline` | Addressee only, pending only. |
| POST | `/sparring/requests/:id/cancel` | Requester only, pending only. |
| GET | `/sparring/matches` | Active matches for the viewer (partner card + request details). |
| POST | `/sparring/matches/:id/end` | Either participant; ends the match. |

## Messaging (accepted partners only)

| Method | Path | Notes |
|---|---|---|
| GET | `/messages/conversations` | Partners from active matches (blocked excluded), with last message + unread count. |
| GET | `/messages/conversations/:partnerId` | History (marks incoming read); 403 unless accepted partner and not blocked. |
| POST | `/messages` | `{ recipientId, body (1–2000) }`; 403 unless accepted partner and not blocked. |

## Communities

| Method | Path | Notes |
|---|---|---|
| GET | `/communities?q=` | List/search (name/description/city), with memberCount and owner. |
| POST | `/communities` | Create (name, description, city, region, country, disciplines[]); creator is owner. |
| GET | `/communities/:slug` | Detail (+ `yourRole` if member). |
| POST | `/communities/:slug/join` \| `/leave` | Join/leave; join returns community with `yourRole`. |
| GET | `/communities/:slug/threads` | Threads (author, postCount). |
| POST | `/communities/:slug/threads` | Members only; `{ title (3–120), body? (<=5000) }`. |
| GET | `/communities/threads/:id/posts` | Posts (public read). |
| POST | `/communities/threads/:id/posts` | Members only; `{ body (1–2000) }`. |
| DELETE | `/communities/posts/:id` | Author or owner/moderator only; 403 otherwise. |

## Events

| Method | Path | Notes |
|---|---|---|
| GET | `/events?city=&discipline=` | Upcoming events (within last 24h excluded), with organizer + registeredCount. |
| POST | `/events` | Create (title, description, discipline, format, ruleset, venueName, city, region, country, startsAt (ISO), endsAt?, capacity (1–1000), safetyRequirements[]); creator becomes organizer; `endsAt` before `startsAt` → 400. |
| GET | `/events/:id` | Detail (+ `yourRegistration` if any). |
| POST | `/events/:id/register` | `{ weightKg? }`; 18+; capacity → `waitlist` beyond capacity; duplicate → 409; closed → 409. |
| POST | `/events/:id/unregister` | Cancel own registration; 404 if not registered. |
| GET | `/events/:id/registrations` | Organizer only (403 otherwise); nicknames + status + weight. |

## Moderation & notifications

| Method | Path | Notes |
|---|---|---|
| GET | `/moderation/blocks` | List blocked users. |
| POST | `/moderation/blocks/:userId` | Block (ends active matches with them); 400 for self/invalid, 404 if missing. |
| POST | `/moderation/blocks/:userId/unblock` | Remove block. |
| POST | `/moderation/reports` | `{ targetKind (user/thread/post/event/message), targetId, reason (harassment/spam/fake-profile/unsafe-behavior/other), details? }` → 201. |
| GET | `/notifications` | Recent notifications (unread count). |
| POST | `/notifications/read-all` | Mark all read. |

## Password reset

- `POST /api/v1/auth/forgot-password` `{ email }` → `200 { ok:true }` (always generic; if the email
  exists a single-use link is sent via the mailer hook — development logs it to the server console).
- `POST /api/v1/auth/reset-password` `{ token, password }` → `200 { ok:true }` or `400` invalid/
  expired/weak. Tokens: SHA-256 at rest, 1 h TTL, single-use; resetting revokes the user's
  refresh tokens (access tokens remain valid until their short TTL).

## Admin moderation

- `GET /api/v1/admin/reports` — list recent reports (reporter/target nicknames included). Admin only.
- `POST /api/v1/admin/reports/:id/resolve` `{ action: 'dismiss' | 'suspend', days? }` — dismiss, or
  suspend a user target for `days` (default 7) and resolve the report. Admin only.
- Admin flag: set via `npm run make-admin -- <email>` (CLI) after the account exists.
- Suspended users get `403` on data routes (login still works).

## Email verification

- `POST /api/v1/auth/verify-email` `{ token }` → `200 { ok:true }` or `400` invalid/expired (single-use,
  24 h, sets `users.email_verified_at`).
- `POST /api/v1/auth/resend-verification` (auth) → generic `200`; sends a link only if unverified.
- The link opens `/login?verify=<token>` (the login page verifies and shows a message). Dev: the mailer
  logs the link; production needs an email/SMTP provider.
- Sparring requests (`POST /api/v1/sparring/requests`) require a verified email (`403 verify_email`).
- Event registration (`POST /api/v1/events/:id/register`) requires a verified email (`403 verify_email`).
- Refresh token reuse: presenting a rotated/revoked refresh token returns `401 refresh_reuse` and revokes
  all refresh tokens for that user (all sessions).

- No content-removal/escalation UI beyond suspend; reports store text only.
- Availability is stored as weekly `{day, from, to}` slots; no timezone handling in MVP (local
  time per user, documented limitation).
- No image uploads (avatar = initials). No map tiles (list-first UX).