# Roadmap & Limitations

> Written for 0.1.x. Session planning, feedback, notifications, photos, distance search, the moderation
> queue and password reset have shipped since; the README has the current list.

## Now (0.1.x — shipped)

Auth (JWT + rotating refresh, 18+ gate), fighter profiles/discovery with distance bands, matching
engine (weights + flags), consent-based sparring (request/accept/decline/cancel/end, duplicates
blocked both directions), partner-only chat, communities/threads with moderation, events with atomic
capacity/waitlist and organizer-only participant lists, blocks/reports/notifications, account
deletion with community ownership transfer, PWA installable shell, CI (lint/typecheck/test/build).

## Next

- Map view for clubs/events (list-first stays primary), women-only visibility controls.
- Post-session private feedback, reconfirmation reminders, push notifications.
- Admin/moderator review queue for reports (with roles) and audit logs.
- Email verification + password reset (needs an email provider), public account-deletion web link
  for store compliance.
- Participation stats/reliability, club verification/announcement tools, external registration links,
  calendar export.

## Later

- Competition opponent-interest listings (with explicit "not sanctioned" notices).
- Native WebView/Capacitor packaging only if a PWA is insufficient (current path: PWA/TWA documented).
- Postgres production path and shared rate-limit store for multi-instance deployments.

## Known limitations

- Email verification/password reset not implemented; in-app deletion exists but a public deletion
  web link is still needed for store compliance.
- In-memory rate limit (per instance) and SQLite single-writer; no Postgres yet.
- Chat is polling-based (no WebSockets/push); no map view (list-first).
- No automated moderation/admin UI (reports are stored for operational review).
- No account deletion of *other* users by moderators; no automated sanctioning.
- Screenshots in the README were captured from a live session; pixel-level re-verification is not
  part of the automated gate (DOM/HTTP checks are).