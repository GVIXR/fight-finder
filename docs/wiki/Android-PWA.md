# Android & PWA

## Recommendation: PWA first (no native Android app in this MVP)

Fight Finder is a responsive, mobile-first web app with a web manifest + service worker, so it can
be **installed on Android** from the browser (Chrome/Edge: menu → "Install app"/"Add to Home
screen"). For the MVP this satisfies the Android evaluation: same code, no APK build, instant
updates.

### Why not a native Android app

- The MVP needs no native APIs (camera/Bluetooth/sensors/background location are not required for
  the core loop: discovery, matching, chat, communities, events).
- A PWA/TWA gives Android installability + offline shell with less maintenance; if a future
  iteration needs native features (FCM push, native camera uploads), add Capacitor or a native
  shell then — don't build it speculatively.

## PWA install (Android)

1. Serve the built app over HTTPS (or localhost for dev) with `web/dist` (manifest + service
   worker included in the build).
2. Open the URL in Chrome → menu → "Install app" / "Add to Home screen".
3. Launches standalone with the dark theme color.

## Optional: Trusted Web Activity (TWA) with Bubblewrap

A TWA wraps the PWA in a Chrome shell and can be distributed as an APK/AAB (and published to Play
Store). Requirements: HTTPS site + valid Digital Asset Links (app/site association).

```bash
npm install -g @bubblewrap/cli
# Init from your hosted manifest URL (not localhost for store submission):
bubblewrap init --manifest https://your-domain.example/manifest.webmanifest
# follow prompts (app id, signing, etc.), then:
bubblewrap build
```

Outputs (APK/AAB) land in the project's `build/` folder. For Play: generate/sign an upload key,
sign the AAB, and satisfy Play requirements. For local sideload testing, build an APK and install
it on a device.

Digital Asset Links: host `/.well-known/assetlinks.json` with the package name + signing cert
SHA-256, referenced by the TWA manifest. Without valid asset links, the TWA falls back to a
browser tab (still functional).

## PWA/offline scope (expectations)

- **Cached offline:** app shell (HTML/JS/CSS/icons/manifest) via the service worker.
- **Not cached offline:** API data (fighters, messages, requests) and map tiles — private data is
  never cached offline by design. Offline shows the shell with an error/empty state.

## If you publish to Play Store later

- Account deletion must be available in-app **and** via a web link (Play requirement for user-data
  apps). The in-app/API deletion endpoint exists; add a public web deletion link (roadmap).
- User-content apps: moderation, in-app reporting/blocking (implemented), published policies,
  data safety form, privacy policy URL; child-safety requirements if classified as Social/Dating
  (18+ gate helps; classification is not guaranteed).
- TWA: valid Digital Asset Links, privacy policy URL, data safety form.

## Evaluation result

PWA/WebView evaluation: the MVP runs on Android Chrome as an installable PWA with the API reachable
over HTTPS; no native build was produced because the PWA meets MVP needs. For a distributed
APK/AAB, use the TWA steps above (hosted HTTPS + asset links).