# Android packaging — PWA (and optional Trusted Web Activity)

## Recommendation: PWA first (no native Android app in this MVP)

Fight Finder is a responsive, mobile-first web app with a web manifest + service worker, so it can
be **installed on Android** directly from the browser (Chrome/Edge: menu → "Install app" /
"Add to Home screen"). For the MVP this satisfies the Android evaluation: same code, no APK build,
no Play Store submission, instant updates.

### Why not a native Android app

- The MVP needs no native APIs (camera, Bluetooth, sensors, background location are not required
  for the core loop: discovery, matching, chat, communities, events).
- A PWA/TWA gives Android installability + offline shell with far less maintenance and no Play
  review for a native build (TWA still has store requirements if published).
- If a future iteration needs native features (e.g. push via FCM, native camera for uploads), add
  Capacitor or a native shell then — document the decision, don't build it speculatively.

## PWA install (Android)

1. Serve the built app over HTTPS (or localhost for dev) with `web/dist` and the manifest/service
   worker (they are included in the build).
2. Open the URL in Chrome → menu → "Install app" / "Add to Home screen".
3. The app launches standalone (`display: standalone`), portrait, with the dark theme color.

## Optional: Trusted Web Activity (TWA) with Bubblewrap

A TWA wraps the PWA in a Chrome browser shell and can be distributed as an APK/AAB (and published
to Play Store). Requirements: HTTPS site + valid Digital Asset Links (app/site association).

```bash
# Requires Node >= 22, Java/Android tooling if building an APK locally, and a hosted HTTPS URL
# for the PWA (not localhost) for store submission.
npm install -g @bubblewrap/cli

# Init from your manifest URL (from the hosted PWA):
bubblewrap init --manifest https://your-domain.example/manifest.webmanifest

# Follow prompts (app id, signing, etc.), then:
bubblewrap build
```

Outputs (APK/AAB) appear in the project's `build/` folder. For Play Store: generate an upload key,
sign the AAB, and satisfy Play requirements (see below). For local sideload testing you can build
an APK and install it on a device.

Digital Asset Links: host `/.well-known/assetlinks.json` with the package name + signing cert
SHA-256 fingerprint, and reference it in the TWA manifest (`assetlinks`/`permissions` as Bubblewrap
prompts). Without valid asset links, the TWA falls back to a browser tab (still functional).

## PWA/offline scope (important for expectations)

- **Cached offline:** app shell (HTML/JS/CSS/icons/manifest) via the service worker.
- **Not cached offline:** API data (fighters, messages, requests) and any map tiles — private data
  is never cached offline by design. Offline shows the shell with an error/empty state.

## Android/Play Store requirements if you publish later

- Account deletion must be available in-app and via a web link (Google Play requirement for
  user-data apps) — roadmap item.
- User-content apps: moderation, in-app reporting/blocking (implemented), published policies,
  child-safety requirements if classified as Social/Dating (18+ gate helps; classification is not
  guaranteed).
- TWA: valid Digital Asset Links; privacy policy URL; data safety form.
- iOS/Android store policies may require age gating, content filtering, and a support contact.

## Evaluation result

PWA/WebView evaluation: the MVP runs on Android Chrome as an installable PWA with the API reachable
over HTTPS; no native build was produced because the PWA meets MVP needs. For a distributed
APK/AAB, use the TWA steps above (hosted HTTPS + asset links).

## Install on Android (free, PWA)

Prerequisites: a public **HTTPS** URL (free host, see Deployment) and the app loaded once in Chrome.

1. Open the URL in **Chrome** on Android (not in an in-app browser).
2. Menu (⋮) → **Install app** / **Add to Home screen** → confirm.
3. Launch from the home screen (opens standalone, dark theme).
4. Sign up/log in, complete your fighter profile, then discover/match.

Troubleshooting / notes:

- No "Install" entry: ensure HTTPS, the manifest + PNG icons (192/512/maskable) load, and you're
  not already installed; try Chrome (not Firefox/in-app browsers).
- After deploying a new build, reload once (service worker is network-first for pages; bump the
  `CACHE` version in `sw.js` when changing shell assets so old caches are replaced).
- Offline: the app shell still opens (login screen if you have no session/API access). Private data
  (messages, requests, profiles) requires network by design — it is not cached offline.
- iOS/Safari: Share → **Add to Home Screen** (apple-touch-icon/meta tags are included).
- This is a PWA, not an APK from a store. A sideloaded APK/TWA (Bubblewrap) is possible with a
  public HTTPS URL + Android tooling/signing; Google Play registration is paid.