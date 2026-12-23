#!/usr/bin/env bash
# Preflight deploy: cek healthz, halaman login, dan auth 401 tanpa token.
# Usage: bash scripts/preflight.sh https://domain-or-base
set -euo pipefail

BASE="${1:-http://localhost:8080}"
FAIL=0

check() {
  local name="$1" expected="$2" url="$3" code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$url" || echo 000)"
  if [ "$code" = "$expected" ]; then
    echo "OK   $name ($code)"
  else
    echo "FAIL $name (got $code, want $expected) — $url"
    FAIL=1
  fi
}

check "healthz" 200 "$BASE/healthz"
check "login page" 200 "$BASE/login"
check "auth me noauth" 401 "$BASE/api/v1/auth/me"
check "admin reports noauth" 401 "$BASE/api/v1/admin/reports"

if [ "$FAIL" -eq 0 ]; then
  echo "Preflight: semua check lulus."
else
  echo "Preflight: ada check gagal."
fi
exit "$FAIL"