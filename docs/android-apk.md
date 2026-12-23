# Fight Finder — Android APK

The Android app is a native shell (WebView) that loads the hosted Fight Finder PWA and
reuses the existing React frontend + Node.js backend. It is an installable APK
(package `com.gvixr.fightfinder`, app name **Fight Finder**, versionName `1.0.0`).

## Requirements

- A public **HTTPS** URL hosting the built Fight Finder PWA (the app origin that serves
  `/api/v1`). Release builds enforce `https://` and block cleartext.
- For a debug/emulator build, `http://10.0.2.2:8080` is accepted (the emulator maps
  `10.0.2.2` to the host machine; the debug build allows cleartext via a debug-only
  network security config).

## Build (local)

```bash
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
   tag. The `emulator-smoke` job (manual dispatch) installs/launches the debug APK on an
   emulator and uploads `window.xml`/`logcat.txt`.

The workflow validates `PWA_URL` (fails with a clear error when missing), builds debug and
release, and uploads artifacts. Release builds refuse non-`https` URLs.

## Install / update (sideload)

1. Transfer the APK to the device (or download it).
2. Open it and allow install from this source (Settings → Apps → Special access → Install
   unknown apps).
3. Install. Updates require the **same signing key** (same keystore/signature); otherwise
   Android refuses to overlay. For a signed release, keep the keystore backed up.
4. The app opens directly into Fight Finder (in-app WebView), not a browser tab.

## Validation status (see evidence labels)

- Verified: Gradle/Android project configuration, manifest/package/version, debug build
  (when the toolchain is available), project npm build/test/typecheck/lint.
- Not run / blocked in this environment: real device/emulator launch (no KVM/device here),
  and a runnable release APK (requires the hosted HTTPS URL + signing key, which are
  owner-supplied). The CI `emulator-smoke` job provides that check when run with `PWA_URL`.

## White screen / runtime validation (P0)

- Root cause (evidence): the committed debug APK was built with `-PpwaUrl=http://10.0.2.2:8080`
  (emulator loopback to the host). There is **no public HTTPS PWA deployment** (docs use a
  `domain-asli` placeholder; no host/URL is configured), so on a physical device — or an
  emulator without the dev server on host:8080 — the WebView cannot load the app and shows
  a blank/white screen. This is a **deployment/URL issue**, not a `example.com` fallback
  (`build.gradle` throws when `pwaUrl` is missing and release requires `https://`).
- Hardening: the shell now shows a full-screen loading view ("Loading Fight Finder…"),
  a 20s load timeout that switches to a readable error + Retry, and clears that state on
  success/error. No silent blank screen.
- Runtime validation is **pending** (no emulator/device/KVM in this environment; `adb devices`
  empty). The CI `emulator-smoke` job installs/launches the debug APK and uploads
  `window.xml`/`logcat.txt` when run with `PWA_URL`.
- To test on an emulator: start the backend/web on host port 8080, install the debug APK,
  and open `http://10.0.2.2:8080` (the emulator maps 10.0.2.2 to the host). For a physical
  device or release, use a public **HTTPS** PWA URL (`PWA_URL`), not the loopback.

## Security notes

- `file`/`content` access disabled; mixed content never; cleartext blocked in release.
- External links open in the system browser (only same-origin HTTPS loads in the WebView);
  non-HTTP(S) schemes are blocked.
- Sessions are handled by the existing web auth (cookies/tokens) inside the WebView.