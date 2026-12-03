#!/usr/bin/env bash
# Publish a Loci release:  tools/release.sh <x.y.z> [--dry-run] [--yes]
#
#   1. main, clean, in step with origin; <x.y.z> is newer than the last tag
#   2. CHANGELOG.md has a "## <x.y.z>" section (its text becomes the release notes)
#   3. sets the version in mods/letta-memory/version.js and helper/letta-memview
#   4. runs tools/check.sh (personal data, parsing, tests, herdr-app check); stops on a problem
#   5. asks to go on (--yes skips the question; --dry-run stops here and undoes step 3)
#   6. commits "Release v<x.y.z>", tags v<x.y.z>, pushes main and the tag to every remote
#      (GitHub and Tangled), and creates the GitHub release with the changelog section
#
# The panel's Update button looks at GitHub's latest release, so a release is what reaches
# people who installed Loci. Pushing to main without a release reaches no one.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
cd "$here"
v="${1:-}"; shift || true
dry=0; yes=0
for a in "$@"; do case "$a" in --dry-run) dry=1 ;; --yes) yes=1 ;; *) echo "unknown option $a"; exit 2 ;; esac; done
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { sed -n 2,13p "$0"; exit 2; }
say() { echo "== $*"; }

# 1.
[ "$(git branch --show-current)" = main ] || { echo "not on main"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "uncommitted changes:"; git status --short; exit 1; }
git fetch -q origin
[ "$(git rev-list --count HEAD..origin/main)" = 0 ] || { echo "origin/main has commits you don't have"; exit 1; }
last=$(git describe --tags --abbrev=0 2>/dev/null || echo "v0.0.0")
newer=$(printf '%s\n%s\n' "${last#v}" "$v" | sort -V | tail -1)
[ "$newer" = "$v" ] && [ "${last#v}" != "$v" ] || { echo "v$v is not newer than $last"; exit 1; }
git rev-parse -q --verify "refs/tags/v$v" >/dev/null && { echo "tag v$v exists"; exit 1; }

# 2.
notes=$(awk -v h="## $v" '$0==h{on=1;next} /^## /{if(on)exit} on' CHANGELOG.md 2>/dev/null | sed '/./,$!d')
[ -n "$notes" ] || { echo "CHANGELOG.md has no '## $v' section"; exit 1; }

# 3.
undo() { git checkout -q -- mods/letta-memory/version.js helper/letta-memview; }
sed -i.bak "s/^export const VERSION = \".*\";/export const VERSION = \"$v\";/" mods/letta-memory/version.js
sed -i.bak "s/^VERSION = \"[^\"]*\"/VERSION = \"$v\"/" helper/letta-memview
rm -f mods/letta-memory/version.js.bak helper/letta-memview.bak

# 4.
say "checks"
bash tools/check.sh || { undo; echo "fix the problems above; nothing was published"; exit 1; }

# 5.
say "v$v ($last -> v$v), release notes:"; echo "$notes" | sed 's/^/   /'
echo "   remotes: $(git remote | tr '\n' ' ')"
if [ $dry = 1 ]; then undo; say "dry run: nothing committed or pushed"; exit 0; fi
if [ $yes = 0 ]; then read -r -p "Publish v$v? [y/N] " ans; [ "$ans" = y ] || { undo; echo "stopped"; exit 1; }; fi

# 6.
git add mods/letta-memory/version.js helper/letta-memview
git commit -q -m "Release v$v"
git tag -a "v$v" -m "Loci v$v

$notes"
for r in $(git remote); do say "push to $r"; git push -q "$r" main "v$v"; done
gh release create "v$v" --title "Loci v$v" --notes "$notes" --verify-tag
say "released v$v"
