#!/usr/bin/env bash
# Takes over the released files from a checkout of LOD-AM/website (main) and commits them, if they changed.
# LOD-AM/website is public: reading it needs no key.
#   scripts/fetch.sh <website checkout>
set -euo pipefail
src=$(cd "$1" && pwd); cd "$(dirname "$0")/.."
[ -f "$src/data/release-manifest.json" ] && ls "$src"/data/published/*.ttl > /dev/null || { echo "fetch: FAIL no release in $1"; exit 1; }
rm -rf published && mkdir published && cp "$src"/data/published/* published/   # a removed publication disappears here too
cp "$src/data/release-manifest.json" .
git add published release-manifest.json
if git diff --cached --quiet; then echo "fetch: nothing new"; exit 0; fi
git commit --quiet -m "Data release $(sha256sum release-manifest.json | cut -c1-12)" -m "From LOD-AM/website $(git -C "$src" rev-parse HEAD)."
echo "fetch: new release files"
