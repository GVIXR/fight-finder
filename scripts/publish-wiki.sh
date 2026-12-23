#!/usr/bin/env bash
# Publish docs/wiki/*.md to the GitHub wiki (GVIXR/fight-finder.wiki).
# Run ONCE after the wiki exists: repo → Wiki tab → create the first page (Home).
# (If the wiki git repo doesn't exist yet, GitHub will not accept pushes.)
set -euo pipefail

REPO="GVIXR/fight-finder"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WIKI_DIR="$(mktemp -d)"
trap 'rm -rf "$WIKI_DIR"' EXIT

if ! git clone "https://github.com/${REPO}.wiki.git" "$WIKI_DIR" 2>/dev/null; then
  echo "Wiki git repo not found yet." >&2
  echo "Do this once in the browser: open https://github.com/${REPO}/wiki → create the first page (Home)." >&2
  echo "Then re-run this script." >&2
  exit 1
fi

cp "$ROOT"/docs/wiki/*.md "$WIKI_DIR"/
cd "$WIKI_DIR"
git add -A
if git commit -q -m "docs: sync wiki pages" ; then
  git push
  echo "Wiki published: https://github.com/${REPO}/wiki"
else
  echo "No wiki changes to commit."
fi