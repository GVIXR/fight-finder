#!/usr/bin/env bash
# Runs the emulator login test on GitHub with a throwaway account, then removes the account.
# Needs DATABASE_URL. Usage: scripts/android-ci-test.sh <python-with-psycopg> <download-dir>
set -uo pipefail
PY=$1
OUT=$2
cd "$(dirname "$0")/.."
read -r EMAIL PASSWORD < <("$PY" scripts/supabase-test-account.py add)
trap '"$PY" scripts/supabase-test-account.py remove' EXIT
gh workflow run android-apk.yml --ref main -f smoke_email="$EMAIL" -f smoke_password="$PASSWORD" >/dev/null
sleep 12
ID=$(gh run list --workflow=android-apk.yml --limit 1 --json databaseId --jq '.[0].databaseId')
echo "RUN $ID"
timeout 450 gh run watch "$ID" --interval 15 >/dev/null 2>&1
gh run view "$ID" --json status,conclusion,headSha --jq .
gh run view "$ID" --log 2>/dev/null | grep -E " PASS |FAIL:|ALL PASS" | cut -f3 | cut -c29-200
gh run download "$ID" -D "$OUT"
