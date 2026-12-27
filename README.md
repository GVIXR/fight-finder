<div align="center">

<img src="web/public/icon-512.png" width="112" alt="Fight Finder app icon">

# Fight Finder

**Find the right rounds, agreed before you arrive.**

Sparring partners, crews and combat-sports events near you, on Android and the web.

**[Download for Android](https://github.com/GVIXR/fight-finder/releases/latest)**

[![CI](https://github.com/GVIXR/fight-finder/actions/workflows/ci.yml/badge.svg)](https://github.com/GVIXR/fight-finder/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-ffc531)](LICENSE)

<img src="docs/screenshots/loading.gif" width="280" alt="Loading animation: two gloves punch a heavy bag">

</div>

> **Status:** in development. The new screens need a pending update of the live database, and the app
> has not been tested on a real phone yet. Continuing this project? Start with [HANDOFF.md](HANDOFF.md).

> **18+ only.** Sparring needs mutual consent, agreed rules and gear, and a supervised venue. Fight
> Finder never sanctions bouts, gives medical clearance, or helps arrange street fights.

## Screenshots

| Discover | Match | Plan a session | Chat |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/discover.png" width="200" alt="List of fighters with filters"> | <img src="docs/screenshots/match.png" width="200" alt="Suggested partner with a match score"> | <img src="docs/screenshots/sessions.png" width="200" alt="Session proposal to confirm or decline"> | <img src="docs/screenshots/chat.png" width="200" alt="Chat between two matched fighters"> |

| Fighter profile | Events | Crew | Notifications |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/fighter.png" width="200" alt="Fighter profile with feedback summary"> | <img src="docs/screenshots/events.png" width="200" alt="Upcoming events"> | <img src="docs/screenshots/crew.png" width="200" alt="Crew page with discussion threads"> | <img src="docs/screenshots/notifications.png" width="200" alt="Notifications list"> |

| Login | Round timer | Dark mode |
|:---:|:---:|:---:|
| <img src="docs/screenshots/login.png" width="200" alt="Login screen"> | <img src="docs/screenshots/timer.png" width="200" alt="Round timer"> | <img src="docs/screenshots/discover-dark.png" width="200" alt="Discover in dark mode"> |

<sub>Real app screens with made-up people and events. Retake them with `scripts/screenshots.py`.</sub>

## How it works

1. **Set up your profile:** discipline, level, weight, and when you train.
2. **Find a partner** by filter or by match score, and send a request with rules and gear.
3. **They accept, or nothing happens.** Chat opens only after both sides agree.
4. **Plan the session:** one proposes a time and gym, the other confirms.
5. **Give feedback** on two questions: did they show up, and did you feel safe?

## Features

- **Discovery:** filter by discipline, level, weight and distance.
- **Match score you can check:** discipline 35%, skill 25%, weight 20%, distance 12%, schedule 8%,
  with warnings for large gaps.
- **Crews:** groups with a photo, social links (Instagram, TikTok, Facebook and more), discussion threads and moderators.
- **Events:** create, edit, cancel and register, with a waitlist that moves up by itself.
- **Safety:** block, report (profiles, messages, threads, replies, events), moderation queue, rate limits.
- **Privacy:** location is optional, rounded to about 1 km, and shown to others only as a distance range.
  Feedback appears only as a summary, from three partners up.
- **Updates:** the Android app offers new versions with a changelog and installs them itself.
- **Extras:** round timer, dark mode, in-app notifications (no push yet), account deletion.

## Tech stack

```
React app (web / Android WebView) ──► Supabase Auth
                                  ──► public.api(method, path, body) ──► tables (no direct access)
                                  ──► Storage bucket `avatars`
```

| Part | What |
|---|---|
| `web/` | The app: React 18, TypeScript, Vite |
| `android/` | Small native shell with the web app inside the APK |
| `supabase/` | Database schema, all business rules, and their tests |
| `server/` | The previous Express backend. The app no longer uses its API; it only serves the web files in the Docker image |

## Development

Needs Node.js 22.5 or newer.

```bash
npm install
npm run dev:web      # http://localhost:5173
```

This talks to the project's live Supabase. To use your own, set `VITE_SUPABASE_URL` and
`VITE_SUPABASE_KEY` (publishable key) in `web/.env`.

| Command | What |
|---|---|
| `npm run lint` and `npm run typecheck` | Static checks |
| `npm test -w web` | Web tests |
| `pytest supabase/tests` | Backend tests on a throwaway PostgreSQL (setup in the file header) |
| `npm run build` | Build web and server |

**Android:** see [docs/android-apk.md](docs/android-apk.md).

**Database changes:** add a file to `supabase/migrations/`, then run the **Update database** workflow or
`DATABASE_URL=... python3 scripts/supabase-apply.py`. Do this before releasing an app that needs it.
Password reset also needs [these dashboard settings](docs/supabase/PASSWORD-RESET.md).

## Roadmap

- **Next:** push notifications, session reminders, organizer verification.
- **Later:** women-only visibility, map view, calendar export.

The full list is in [HANDOFF.md](HANDOFF.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [changelog](CHANGELOG.md). Harassment, doxxing and
arranging unsupervised fights are not allowed.

## License and disclaimer

MIT, see [LICENSE](LICENSE). © 2026 GVIXR and Fight Finder contributors.

Combat sports can cause serious injury. Fight Finder only connects people: you take part at your own
risk and are responsible for the venue, supervision, rules and equipment. As far as the law allows,
the developers and contributors are not responsible for injuries, losses, or what users do. The
software comes without warranty. The full terms are in the app (`web/src/pages/TermsPage.tsx`). Get legal review (liability, privacy,
age checks, local combat-sports rules) and set up moderation before a public launch.
