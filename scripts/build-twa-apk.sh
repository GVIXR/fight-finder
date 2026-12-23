#!/usr/bin/env bash
# Prepare/check prerequisites for building a Trusted Web Activity (TWA) APK/AAB for Fight Finder.
#
# The APK is a thin browser shell: it opens the hosted PWA at $TWA_URL and does NOT bundle the
# backend. So the PWA must already be deployed at a public HTTPS URL with:
#   - manifest + icons + service worker (see docs/android-packaging.md)
#   - /.well-known/assetlinks.json with $TWA_PACKAGE + the SHA-256 of your signing cert
#
# Prerequisites:
#   Node >= 22, JDK 17+ (keytool), Android SDK build-tools + platform, and:
#     npm install -g @bubblewrap/cli
#   A signing keystore (generate once, back it up — losing it means impossible updates):
#     keytool -genkeypair -v -keystore fight-finder.keystore -alias fight-finder \
#       -keyalg RSA -keysize 2048 -validity 10000
#
# Usage:
#   export TWA_URL="https://fight-finder.example"
#   export TWA_PACKAGE="com.example.fightfinder"   # must match assetlinks.json
#   export KEYSTORE_PATH="./fight-finder.keystore"
#   export KEYSTORE_ALIAS="fight-finder"
#   bash scripts/build-twa-apk.sh
#
# Then (the script prints the exact bubblewrap steps): init the project with the PWA manifest,
# set the signing config to the keystore, and run `bubblewrap build` (APK/AAB land in build/).
set -euo pipefail

: "${TWA_URL:?set TWA_URL to the public HTTPS PWA URL}"
: "${TWA_PACKAGE:?set TWA_PACKAGE (application id, must match assetlinks.json)}"
KEYSTORE_PATH="${KEYSTORE_PATH:-./fight-finder.keystore}"
KEYSTORE_ALIAS="${KEYSTORE_ALIAS:-fight-finder}"

missing=0
for bin in bubblewrap keytool java; do
  command -v "$bin" >/dev/null || { echo "missing: $bin (Node + @bubblewrap/cli, JDK 17+)" >&2; missing=1; }
done
[ "$missing" -eq 0 ] || exit 1

if [ ! -f "$KEYSTORE_PATH" ]; then
  echo "No keystore at $KEYSTORE_PATH — generating one (keep it safe/backed up):"
  keytool -genkeypair -v -keystore "$KEYSTORE_PATH" -alias "$KEYSTORE_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000
fi

echo
echo "Prerequisites OK."
echo "1) Serve the signing cert SHA-256 for $TWA_PACKAGE at:"
echo "   $TWA_URL/.well-known/assetlinks.json"
echo "2) Init the TWA project from the PWA manifest:"
echo "   bubblewrap init --manifest \"$TWA_URL/manifest.webmanifest\""
echo "3) Configure signing with $KEYSTORE_PATH (alias $KEYSTORE_ALIAS)."
echo "4) Build:"
echo "   cd <bubblewrap-project> && bubblewrap build"
echo "   APK/AAB will be in the project's build/ directory."