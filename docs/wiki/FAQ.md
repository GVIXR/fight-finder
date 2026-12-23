# FAQ

**Is Fight Finder a fight/bout arranger?**
No. It discovers fighters and organizes sparring *interest* and community/event *listing*. It does
not sanction bouts, run brackets, or book venues. Organized competition must be run by a legitimate
organizer with venue/supervision/ruleset.

**Can under-18s use it?**
No. The platform enforces 18+ on registration, sparring requests, and event create/register. Contact
sport cannot be offered to minors.

**How does sparring consent work?**
You send a structured request (message, ruleset, venue, gear, safety ack). The other person accepts
(explicit) or declines/cancels. A match exists only after acceptance; chat opens only for accepted
pairs without blocks; either party can end the match.

**How does matching work?**
Weighted scoring: discipline 35%, skill parity 25%, weight safety 20%, distance 12%, schedule
overlap 8%, with explainable flags (skill-gap, weight-gap, far-away, no-schedule-overlap). See
[Matching Engine](Matching-Engine.md).

**Where is my data stored?**
SQLite on the server's persistent storage (single-instance MVP). Password hashes are scrypt; refresh
tokens are hashed and rotated; email/birth date/coordinates are not returned in public responses.
Coordinates are optional and coarse (~1 km). See [Safety & Consent](Safety-And-Consent.md).

**How do blocks/reports work?**
Block is immediate and symmetric in effect, ends active matches, and affects discovery/requests/chat.
Reports are stored for moderator review (no automated actioning yet).

**Can I delete my account?**
Yes — `DELETE /api/v1/auth/account` with password re-confirmation (in-app/API). Tokens are revoked,
your email is freed, content is cascaded, and communities you own transfer to the oldest member (or
are removed). A public deletion web link for store compliance is a roadmap item.

**Is there an Android app?**
There is an installable PWA (add to home screen on Android). A native APK/AAB is not built in the MVP;
TWA packaging via Bubblewrap is documented if you need a store-distributed build. See
[Android & PWA](Android-PWA.md).

**Why no map view?**
List-first UX keeps the MVP simple and privacy-friendly (no tile/marker storage); a map view is
roadmap.

**Do you host events or clubs?**
No. Events can be created/listed by users (organizer profiles) and communities represent crews/clubs;
verification/announcement tools are roadmap.

**How do I run it / self-host?**
See [Getting Started](Getting-Started.md) and [Deployment](Deployment.md) (Node ≥ 22.5, SQLite,
single origin, backups).