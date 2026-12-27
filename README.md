# Fight Finder

**Find the right rounds, agreed before you arrive.**

> **Continuing this project?** Read [HANDOFF.md](HANDOFF.md) first: open tasks, missing setup and rules.

Fight Finder is a web platform for adult combat-sports practitioners to discover fighters,
find sparring partners with structured, mutually-consented terms, join crews/clubs, and explore
organized combat-sports events. It is a mobile-first React PWA and Android app on a Supabase
backend, where every rule is enforced by one PostgreSQL function that is tested in CI.

> **18+ only.** Contact sport cannot be offered to minors. Sparring requires mutual consent,
> an agreed ruleset/gear/venue, and a supervised venue. Fight Finder never sanctions bouts,
> provides medical clearance, or facilitates unsupervised or street fights.

## Screenshots

| Discover (filters + fighters) | Match (ranked candidates + scores) |
|---|---|
| ![Discover](docs/screenshots/01-discover.png) | ![Match](docs/screenshots/02-match.png) |

| Communities | Events |
|---|---|
| ![Communities](docs/screenshots/03-communities.png) | ![Events](docs/screenshots/04-events.png) |

Profile & account settings: `docs/screenshots/05-profile.png`

> Screenshots were captured from a local seeded instance. Note: the screenshot pixels were not
> re-inspected by an automated vision pass at capture time (see report); the pages were verified
> live via DOM/automated checks.

## Project overview

Fight Finder solves a real, everyday problem: finding a *suitable* sparring partner outside your
immediate gym is usually scattered across group chats, gym walls and word of mouth. Fight Finder
makes the key facts explicit — discipline, level, weight safety, availability, venue — and makes
the agreement explicit before any chat opens.

**What it is:** a discovery + consent + community + events platform with a transparent matching
engine, server-side authorization everywhere, and a safety architecture (block/report, 18+ gate,
coarse location, match-only messaging).

**What it is not:** not a sanctioning body, not a booking/payment system, not a tournament bracket
tool, not a social feed, and not for under-18 users or unsupervised contact.

## Core features (implemented in this MVP)

1. **Fighter discovery** — filter by discipline, skill level, weight range, and distance band
   (exact coordinates never leave the server; clients receive bands only).
2. **Fighter profiles** — nickname, bio, city/region/country, primary + secondary disciplines,
   skill level, experience, weight/height, preferred styles, training types, weekly availability,
   safety notes, open-to-sparring toggle. Coarse, rounded coordinates optional.
3. **Sparring matching with mutual consent** — structured request (message, ruleset, venue, gear),
   7-day expiry, accept/decline/cancel with strict role permissions, duplicate prevention in both
   directions, active matches, end-match. A request becomes a match **only on the addressee's
   explicit accept**.
4. **Matching engine** — weighted scoring (discipline 35%, skill parity 25%, weight safety 20%,
   distance 12%, schedule overlap 8%) with explicit flags (skill-gap, weight-gap, far-away,
   no-schedule-overlap) so scores are explainable.
5. **Sessions and feedback** — partners propose a time and gym, the other one confirms. Afterwards
   both answer two questions; profiles show a summary from three different partners up.
   **Messaging** is open only between accepted partners (polling-based).
6. **Crews / communities** — create/join/leave communities, forum threads and replies, moderation
   (author or owner/moderator can delete posts), join notifications.
7. **Events** — create, edit and cancel events (format, discipline, ruleset, venue, capacity, safety
   requirements), browse/filter, register with weight, waitlist that moves up automatically,
   organizer-only participant lists, 18+ enforcement.
8. **Safety & trust** — Supabase Auth, authorization in the database for every action, block, report
   (profiles, messages, threads, replies, events) with a moderation queue, per-user rate limits,
   18+ gate, location rounded to about 1 km and shown only as a distance range.
   **Notifications** are in-app only; there is no push yet.
9. **PWA** — installable on Android/desktop, offline shell via service worker (private chat and
   map tiles are deliberately not cached offline).

## Tech stack and architecture

```
React app (PWA / Android WebView) ──► Supabase Auth
                                  ──► public.api(method, path, body) ──► tables (no direct access)
                                  ──► Storage bucket `avatars`
```

- **Web:** React 18, TypeScript, Vite, react-router-dom, custom design system
- **Backend:** Supabase. `supabase/migrations/` holds the schema and all business rules. Clients
  cannot read tables: row level security is on without policies, and everything goes through
  `public.api()`.
- **Android:** a small native shell (`android/`) with the web app bundled inside the APK
- **`server/`:** the previous Express + SQLite backend. The app no longer uses its API; it remains
  as the static web host in the Docker image. `docs/architecture.md`, `docs/api.md` and
  `docs/security.md` still describe that backend.

## Development

Requirements: Node.js ≥ 22.5, npm ≥ 10.

```bash
npm install
npm run dev:web      # http://localhost:5173
```

The web app uses the project's Supabase instance by default. Set `VITE_SUPABASE_URL` and
`VITE_SUPABASE_KEY` (publishable key) in `web/.env` to use your own.

| Script | What |
|---|---|
| `npm run build` | build server + web |
| `npm run typecheck` / `npm run lint` | static checks |
| `npm test -w web` | web unit tests |
| `pytest supabase/tests` | backend tests on a throwaway PostgreSQL (see the file header) |
| `npm run test -w server` | tests of the previous backend |

### Database changes

```bash
pip install "psycopg[binary]"
DATABASE_URL=... python3 scripts/supabase-apply.py   # applies new files in supabase/migrations
DATABASE_URL=... python3 scripts/supabase-smoke.py   # checks the live project
```

Apply migrations **before** releasing a web or Android build that needs them. Password reset also
needs dashboard settings: `docs/supabase/PASSWORD-RESET.md`.

## Usage

1. **Sign up** with email, password (>= 10 chars), nickname and birth date (18+ enforced).
2. **Complete your fighter profile** (primary discipline, level, weight, availability) — this
   unlocks matching and discovery relevance.
3. **Discover** fighters with filters; open a profile; use **Invite to spar** to send a structured
   request (message, ruleset, venue, gear) and acknowledge the safety agreement.
4. The invited fighter **accepts** or declines. Accepted pairs can chat and plan a session.
5. **Crews** for club/community feel: create/join, discuss threads.
6. **Events** for organized activity: browse, register (waitlist when full), cancel.
7. Use **block/report** anytime; blocks are immediate and effective across discovery, requests,
   chat and matches.
8. **Delete your account** anytime (Profile → Settings, with your password). Your email is freed, and communities you own are handed
   to the oldest member (or removed if you're the only member).

## Roadmap

- **Next:** push notifications (needs a Firebase project), session reminders, women-only visibility,
  map view for clubs/events, organizer verification.
- **Later:** competition opponent-interest listings (with "not sanctioned" notice), club
  verification/announcement tools, external registration links, calendar export, native WebView
  packaging only if a PWA is insufficient.

## Contributing

See `CONTRIBUTING.md`. By participating you agree to the code of conduct and safety rules:
contact sport only for adults; never use the platform to arrange unsupervised fights; harassment,
doxxing and intimidation are not allowed and are reportable. Reports are reviewed by moderators
(staffed operationally; the MVP stores reports and blocks for review).

## Documentation & wiki

- In-repo docs: `docs/architecture.md`, `docs/api.md`, `docs/design-system.md`, `docs/security.md`,
  `docs/deployment.md`, `docs/android-packaging.md`, `docs/research.md`.
- GitHub Wiki (`/wiki`): guided walkthrough (Home, Getting Started, Architecture, API, Matching
  Engine, Safety & Consent, Deployment, Android & PWA, Contributing, Roadmap, FAQ), mirrored in
  `docs/wiki/`. To publish it once: open the repo's **Wiki** tab → create the first page (Home),
  then run `bash scripts/publish-wiki.sh` (clones the wiki repo, copies pages, commits, pushes).

## License

MIT — see `LICENSE`. © 2026 GVIXR and Fight Finder contributors.

## Disclaimer

This software is provided "as is", without warranty of any kind. It is a coordination tool, not an
authority on safety, legality, sanctions or medical clearance. You are responsible for the venue,
supervision, ruleset and equipment of any sparring or event. Combat sports carry injury risk; train
responsibly with qualified supervision. Before any public deployment or commercial use, obtain
legal review (liability, privacy/age assurance, local combat-sports rules) and implement the
operational safety process (moderation staffing, review SLAs, incident handling). Research and
priorities are documented in `docs/research.md` (including its "not verified" list).