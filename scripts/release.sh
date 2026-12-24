#!/usr/bin/env bash
# Publishes a GitHub release if the data changed since the last one; Zenodo archives it.
# Run by .github/workflows/release.yml on main. Tag = date (UTC), a second release on one day gets ".2".
#   scripts/release.sh            automatic: does nothing before the first release
#   scripts/release.sh --first    started by hand: also makes the first release
# The first one is made by hand because Zenodo only archives releases made after the repository
# was switched on there.
set -euo pipefail
cd "$(dirname "$0")/.."

npm run --silent build
git add csv .zenodo.json CITATION.cff README.md
if ! git diff --cached --quiet; then
  git commit --quiet -m "Tables and citation metadata of the data release" -m "Made by scripts/build.mjs."
fi
git push --quiet origin HEAD:main   # only here, after the build has checked the fetched files

last=$(git tag --list '20[0-9][0-9]-*' --sort=-creatordate --sort=-v:refname | head -n 1)
if [ -z "$last" ] && [ "${1:-}" != --first ]; then
  echo "release: none yet; switch the repository on at Zenodo, then start this workflow by hand"; exit 0
fi
if [ -n "$last" ] && git diff --quiet "$last" HEAD -- published csv; then
  echo "release: data unchanged since $last, nothing to do"; exit 0
fi

tag=$(date -u +%F); n=2
while git rev-parse --quiet --verify "refs/tags/$tag" > /dev/null; do tag="$(date -u +%F).$n"; n=$((n + 1)); done

notes=$(mktemp); trap 'rm -f "$notes"' EXIT
{
  sed -n '/<!-- numbers -->/,/<!-- \/numbers -->/p' README.md | grep -v '<!--'
  if [ -n "$last" ]; then
    echo; echo "Changes since $last, by publication:"; echo
    git diff --name-status --no-renames "$last" HEAD -- published \
      | sed -E 's/^A\tpublished\/(.*)\.ttl$/- added: `\1`/; s/^M\tpublished\/(.*)\.ttl$/- updated: `\1`/; s/^D\tpublished\/(.*)\.ttl$/- removed: `\1`/' | sort
  fi
} > "$notes"
gh release create "$tag" --target "$(git rev-parse HEAD)" --title "LOD-AM data $tag" --notes-file "$notes"
echo "release: $tag"
