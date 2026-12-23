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

## Security notes

- `file`/`content` access disabled; mixed content never; cleartext blocked in release.
- External links open in the system browser (only same-origin HTTPS loads in the WebView);
  non-HTTP(S) schemes are blocked.
- Sessions are handled by the existing web auth (cookies/tokens) inside the WebView.