# Fight Finder — Wiki

**Find the right rounds, agreed before you arrive.**

Fight Finder is a web platform for adult combat-sports practitioners to discover fighters, find
sparring partners with structured, mutually-consented terms, join crews/clubs, and explore
organized combat-sports events. It is an independent MVP (0.1.0): a Node/TypeScript API with a
relational database, a mobile-first React PWA, and a matching engine with full test coverage.

> **18+ only.** Contact sport cannot be offered to minors. Sparring requires mutual consent, an
> agreed ruleset/gear/venue, and a supervised venue. Fight Finder never sanctions bouts, provides
> medical clearance, or facilitates unsupervised or street fights.

## Quick links

- [Getting Started](Getting-Started.md) — run it locally or deploy it
- [Architecture](Architecture.md) — design, data model, consent flows, privacy
- [API](API.md) — endpoint reference (summary; full reference in `docs/api.md`)
- [Matching Engine](Matching-Engine.md) — how scores and flags work
- [Safety & Consent](Safety-And-Consent.md) — the safety architecture (core, not optional)
- [Deployment](Deployment.md) — production setup, backups, limits
- [Android & PWA](Android-PWA.md) — installability and TWA packaging
- [Contributing](Contributing.md) — workflow, ground rules, commands
- [Roadmap & Limitations](Roadmap.md) — what's next and what's not included
- [FAQ](FAQ.md)

## Status

- **Implemented:** auth (JWT + rotating refresh), fighter profiles/discovery (distance bands),
  matching engine, consent-based sparring (request/accept/decline/cancel/end), partner-only chat,
  communities/threads, events with capacity/waitlist, blocks/reports/notifications, account
  deletion with community ownership transfer, PWA installable shell.
- **Not included:** email verification/password reset, admin review queue UI, push/WebSockets,
  Postgres production path, native Android build (PWA/TWA documented instead).

Docs in the repository (`docs/`) are the source of truth; this wiki is the guided walkthrough.