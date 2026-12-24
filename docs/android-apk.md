# Fight Finder — Android APK

The Android app bundles the existing React frontend inside the APK (served to a WebView from
app assets) and talks to the Node.js backend at `PWA_URL`. The UI opens without a server;
login and all data need the backend. It is an installable APK
(package `com.gvixr.fightfinder`, app name **Fight Finder**, versionName `1.1.0`).

## Requirements

- A public **HTTPS** URL hosting the built Fight Finder PWA (the app origin that serves
  `/api/v1`). Release builds enforce `https://` and block cleartext.
- For a debug/emulator build, `http://10.0.2.2:8080` is accepted (the emulator maps
  `10.0.2.2` to the host machine; the debug build allows cleartext via a debug-only
  network security config).

## Build (local)

```bash
# bundle the UI first (required; Gradle fails without it)
VITE_API_BASE=http://10.0.2.2:8080 npm run build:android -w web
cd android
# debug (dev/emulator URL)
gradle -PpwaUrl=http://10.0.2.2:8080 assembleDebug
# release (signed; requires a keystore)
gradle -PpwaUrl=https://your-host.example \
  -PreleaseStoreFile=release.keystore -PreleaseStorePassword=... \
  -PreleaseKeyAlias=... -PreleaseKeyPassword=... assembleRelease
```

Outputs:

- `android/app/build/outputs/apk/debug/app-debug.apk`
- `android/app/build/outputs/apk/release/app-release.apk` (or `app-release-unsigned.apk`
  when no keystore is configured)

## GitHub Actions

Workflow: `.github/workflows/android-apk.yml`.

1. Set repo variable `PWA_URL` to the hosted PWA URL.
2. (Optional, for a signed release) set repo secrets `KEYSTORE_BASE64` (base64 of a
   keystore), `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
3. Actions → **Android APK** → **Run workflow** (manual) or push a tag `v*`.
4. Download the `fight-finder-apk` artifact (debug + release), or the release asset on a
   tag. The `emulator-smoke` job (manual dispatch) runs the built APK on an emulator
   with `scripts/android-smoke.py` and uploads screenshots and logs. It runs only when
   `PWA_URL` is `http://10.0.2.2:8080`, because the backend runs on the same runner.

The workflow validates `PWA_URL` (fails with a clear error when missing), builds debug and
release, and uploads artifacts. Release builds refuse non-`https` URLs.

## Install / update (sideload)

1. Transfer the APK to the device (or download it).
2. Open it and allow install from this source (Settings → Apps → Special access → Install
   unknown apps).
3. Install. Updates require the **same signing key** (same keystore/signature); otherwise
   Android refuses to overlay. For a signed release, keep the keystore backed up.
4. The app opens directly into Fight Finder (in-app WebView), not a browser tab.

## Validation status

- Verified on a GitHub Actions emulator (API 30, run 51648662858): login screen without a
  backend, readable error when the backend is unreachable, login with a backend, and the
  Discover, Events, Match, Crew and Profile tabs.
- Not verified: physical devices, a signed release build, a public HTTPS backend.

## White screen: causes and fix

- `activity_main.xml` was a vertical `LinearLayout`; the `match_parent` WebView pushed the
  loading and error views off screen, so any load failure looked blank. It is now a
  `FrameLayout` with the views on top.
- The UI was loaded from `10.0.2.2`, which only exists on an emulator. It is now in the APK.
- A page that loads but renders nothing now shows an error with Retry.
- A physical device still cannot log in with a `10.0.2.2` build: set `PWA_URL` to a reachable
  backend and rebuild.

## Security notes

- `file`/`content` access disabled; mixed content never; cleartext blocked in release.
- External links open in the system browser (only the bundled UI loads in the WebView);
  non-HTTP(S) schemes are blocked.
- The API accepts cross-origin calls only from the in-app origin
  (`https://appassets.androidplatform.net`; its `http` form outside production only).
- Sessions use the existing bearer tokens, stored in the WebView's localStorage.