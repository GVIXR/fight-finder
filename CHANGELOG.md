# Changelog

All notable changes to this project are documented here. The section of a version
is shown to users in the app's update window, so write it for them.

## [1.7.0] - 2026-12-27

### New

- **Update inside the app:** see what changed, then download and install without leaving Fight Finder.
- **Crew social links:** Instagram, TikTok, Facebook, YouTube, WhatsApp, Telegram, X or a website.
- **Crew photo and editing:** owners can change the photo, name, description and links.
- **Profile photo:** tap your picture to choose one from your phone.
- **Support page:** star the project on GitHub or report a bug from Settings.
- **New terms:** everyone reads and accepts the risks of combat sports once.

### Fixed

- Current partners no longer show up in match suggestions.
- Links to other sites open reliably on Android 11 and newer.

## [1.6.0] - 2026-12-27

### Added

- **New punch animation:** a one-two on a swinging heavy bag, on every loading screen including the native Android one; redrawn gloves on the login page and round timer.
- **Sessions:** propose a time and gym to a matched partner, confirm, decline, change or cancel.
- **Feedback:** two questions after a session; profiles show a summary from three partners up.
- **Notifications page** with an unread count.
- **Profile photo** and **location** ("Use my location", rounded to about 1 km); search by distance.
- **Events:** edit and cancel; participants list for organizers; the waitlist moves up by itself.
- **Reports** for messages, threads, replies and events. Moderators see a copy of the content and can remove it.
- Rate limits per user, blocked-fighters list, deleting threads and own replies.
- **CI** runs the Supabase migrations and tests them on PostgreSQL.
- **Android:** targets API 36.

### Fixed

- Hosted web: the security policy blocked Supabase and the app's fonts, so nobody could log in.
- Hosted web: the service worker cached account data from Supabase.
- New threads could not be written: the form closed after the first letter. Thread text was never shown.
- "Other disciplines" and "Preferred styles" swallowed commas and spaces.
- Unblocking someone reopened the old chat. A lost connection replaced the open chat with an error.
- Fighters who are not open to sparring could still receive requests.
- A crew owner could leave the crew without an owner.
- App icons: new comic-style glove punching out of a burst, valid on Android, where the icon was an empty dark square.
- The "verify your email" banner goes away when you return to the app after verifying.
- Security updates for react-router, vite and vitest.
- **Password reset:** works with Supabase reset links and with the e-mailed code (needed in the
  Android app). Requires the dashboard settings in `docs/supabase/PASSWORD-RESET.md`.
- **Organizer badge:** no longer says "Verified"; anyone who creates an event gets it.

### Added

- **Password reset:** single-use reset tokens (SHA-256 at rest, 1 h TTL), generic forgot-password
  response, revokes refresh tokens on reset; mailer hook (dev logs the link; production needs an
  email/SMTP provider).
- **Delete account UI:** password re-confirmation + explicit confirmation on /profile (API already
  supported it; now wired with error handling).
- **Legal/trust pages:** Terms and Privacy (draft, for owner review) linked from login.
- **Hardening:** security headers (CSP, nosniff, frame-deny, referrer/policies, HSTS in production),
  explicit 18+ checkbox at registration, demo seeding refused in production unless `SEED_DEMO=1`.
- **Tests:** 4 integration tests for the reset flow (valid/single-use/expired/invalid/weak/generic).
- **Admin moderation:** admin-only report queue (list/resolve/dismiss/suspend 7d), `make-admin` CLI,
  suspension blocks data routes (403), admin link in Profile.
- **Email verification:** single-use 24 h tokens (`/auth/verify-email`, `/auth/resend-verification`),
  `/auth/me` exposes `emailVerified`, login page auto-verifies via `?verify=`, dev mailer logs links.
- **Gating:** sparring requests require a verified email (403 `verify_email`); banner + resend in app.
- **Security:** refresh-token reuse detection (401 `refresh_reuse` + revoke all sessions);
  event registration also requires a verified email.

## [0.1.0] — MVP

### Added

- **Accounts:** register/login (scrypt passwords), JWT access + rotating refresh tokens, 18+
  gate at registration, owner-only `/auth/me` (includes email/age for the account owner).
- **Fighter profiles & discovery:** profile upsert (disciplines, skill level, experience, weight/
  height, styles, training types, weekly availability, safety notes, open-to-sparring toggle);
  discovery with filters (discipline, skill, weight range, query, distance) and **distance bands**
  (no raw km/coords in responses).
- **Matching engine:** weighted scoring (discipline 35%, skill 25%, weight safety 20%, distance 12%,
  schedule overlap 8%) with explainable flags; ranked candidates endpoint; pure functions with
  unit tests (including weight-class boundaries and compatibility same/adjacent/far).
- **Sparring matching with mutual consent:** structured requests (message, ruleset, venue, gear,
  safety ack), 7-day expiry, addressee-only accept/decline, requester-only cancel while pending,
  duplicate prevention (both directions), active matches, end-match (either party), messaging
  restricted to accepted partners, block ends matches and affects discovery/requests/chat.
- **Account deletion:** `DELETE /api/v1/auth/account` with password re-confirmation — revokes
  tokens, frees the email, cascades owned content; owned communities transfer to the oldest
  member (or are removed if there is none).
- **Wiki:** 11 pages under `docs/wiki/` (Home, Getting Started, Architecture, API, Matching
  Engine, Safety & Consent, Deployment, Android & PWA, Contributing, Roadmap, FAQ) plus
  `scripts/publish-wiki.sh` to sync them to the GitHub wiki.
- **Messaging:** conversations list, history with read-marking, send (consent-gated), notifications.
- **Crews/communities:** create/list/search/join/leave, forum threads and replies, member-only
  posting, post deletion by author or owner/moderator, join notifications.
- **Events:** create (format, discipline, ruleset, venue, capacity, safety requirements), list/
  filter, register with weight (auto waitlist when full), unregister, organizer-only participant
  list, 18+ enforcement, end-after-start validation.
- **Moderation:** blocks (add/list/unblock; symmetric effect + ends active matches), reports.
- **Notifications:** in-app notifications table + list/read-all (request/accept/message/event
  registration/member joined/match ended/cancelled).
- **Web (PWA):** mobile-first React app with custom dark design system; pages: login/register,
  discover (filters), fighter profile + spar request/report/block modal, match (candidates with
  scores, request inbox/outbox with accept/decline/cancel, active matches), communities (create/
  search, join/leave, threads/replies with moderation), events (create form, list/filter, detail
  with register/cancel, organizer participant view), messages/conversations + chat (polling),
  profile (public + fighter profile editing, availability slots, log out). Installable PWA with
  manifest + service worker (shell cached; private chat/network not cached offline).
- **Tooling/ops:** npm workspaces monorepo; migrations on boot (transactional, `user_version`);
  seed script for dev data; rate limiting (global + auth endpoints); error handling with
  400/401/403/404/409/500 mapping; ESLint flat config; Vitest config (sqlite shim for the runner);
  README, architecture, API, design-system, security, deployment, Android packaging docs; CI workflow.
- **Tests:** 40 passing tests across unit (matching/weight classes/passwords/schemas) and
  integration (auth, registration validation, privacy assertions, sparring consent flows, blocks,
  messaging authorization, events capacity/waitlist, communities moderation).

### Not included (documented roadmap)

- Email verification, password reset.
- Admin review queue UI / automated moderation; push notifications; WebSockets.
- Map view (list-first), women-only visibility, post-session feedback, reconfirmation reminders.
- Competition opponent-interest listings; club verification/announcements; native Android build
  (PWA/TWA documented instead).
- Postgres production path (SQLite MVP), shared rate-limit store (in-memory per instance).

### Fixed

- **Event capacity race:** registration now decides capacity and inserts in a single atomic
  statement (`INSERT … SELECT … CASE … RETURNING status`) instead of check-then-insert, with a
  regression test asserting exactly one `registered` under concurrent registrations at capacity 1.

### Verified

- `npm ci` clean install, build (server + web), lint, typecheck, and the full test suite pass.
- API smoke-tested end-to-end (register → profile → matching → request → accept → message; events
  capacity/waitlist; communities join/thread/post/delete; blocks).

[0.1.0]: https://github.com/GVIXR/fight-finder/releases/tag/v0.1.0