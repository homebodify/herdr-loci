#!/usr/bin/env bash
# Runs update.js's shell scripts (install, helper update, undo) in a throwaway home against a
# real GitHub download: tests/update-scripts.sh [ref]   (ref: a tag like v0.1.0, default: main)
# Needs node, curl, tar, git and the network. Touches nothing outside a temp folder.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
ref="${1:-main}"
case "$ref" in v*) kind=tags ;; *) kind=heads ;; esac
url="https://codeload.github.com/homebodify/herdr-loci/tar.gz/refs/$kind/$ref"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
src=$(sed -e 's#^import {[^}]*} from "herdr";#const exec=0,readTextFile=0,appHome=0,shared=0,setShared=0;#' \
          -e 's#^import { VERSION } from "./version.js";#const VERSION="0.0.9";#' "$here/mods/letta-memory/update.js")
printf '%s\n' "$src" > "$t/u.mjs"
for s in MOD_UPDATE HELPER_UPDATE MOD_UNDO; do node -e "import('$t/u.mjs').then(m=>process.stdout.write(m.$s))" > "$t/$s.sh"; done
fail=0; ok() { echo "ok   $*"; }; bad() { echo "FAIL $*"; fail=1; }

# A Herdr home with Loci 0.0.9 and a helper copy (not a source install) on PATH.
home="$t/home"; app="$home/.config/herdr-app"; mkdir -p "$app/mods" "$home/.local/bin"
cp -R "$here/mods/letta-memory" "$app/mods/"
sed -i.x 's/^export const VERSION = ".*";/export const VERSION = "0.0.9";/' "$app/mods/letta-memory/version.js"; rm -f "$app/mods/letta-memory/version.js.x"
sed 's/^VERSION = "[^"]*"/VERSION = "0.0.9"/' "$here/helper/letta-memview" > "$home/.local/bin/letta-memview"; chmod +x "$home/.local/bin/letta-memview"
want=$(curl -fsSL "$url" | tar -xzO --wildcards '*/mods/letta-memory/version.js' | sed -n 's/.*"\(.*\)".*/\1/p')

# Install.
sh -c "$(cat "$t/MOD_UPDATE.sh")" x "$ref" 0.0.9 "$url" "$app" >/dev/null 2>"$t/err" || { bad "install: $(cat "$t/err")"; }
grep -q "\"$want\"" "$app/mods/letta-memory/version.js" && ok "install put in $ref's panel ($want)" || bad "version.js is $(cat "$app/mods/letta-memory/version.js")"
[ -f "$app/mods/letta-memory/.bak-update-0.0.9/version.js" ] && grep -q '"0.0.9"' "$app/mods/letta-memory/.bak-update-0.0.9/version.js" && ok "old files kept in .bak-update-0.0.9" || bad "no backup"
# A second install from a version that isn't there is refused.
sh -c "$(cat "$t/MOD_UPDATE.sh")" x "$ref" 0.0.9 "$url" "$app" >/dev/null 2>&1 && bad "installed over a different version" || ok "refuses when the folder holds another version"
# A tag that doesn't exist: plain message, nothing changed.
sh -c "$(cat "$t/MOD_UPDATE.sh")" x v9.9.9 "$want" "${url%/*}/v9.9.9" "$app" >/dev/null 2>"$t/err" && bad "missing tag installed" || { grep -q "Couldn't download" "$t/err" && ok "missing release: \"$(cat "$t/err")\"" || bad "missing release said: $(cat "$t/err")"; }

# Undo.
sh -c "$(cat "$t/MOD_UNDO.sh")" x 0.0.9 "$app" 2>"$t/err" || bad "undo: $(cat "$t/err")"
grep -q '"0.0.9"' "$app/mods/letta-memory/version.js" && ok "undo put 0.0.9 back" || bad "undo left $(cat "$app/mods/letta-memory/version.js")"

# Helper: a copy is replaced (with a backup), a source checkout is left alone.
out=$(HOME="$home" sh -c "$(cat "$t/HELPER_UPDATE.sh")" x "$ref" "$url" 2>"$t/err") || bad "helper: $(cat "$t/err")"
[ "$out" = "updated $want" ] && ok "helper copy updated to $want" || bad "helper said '$out'"
[ -f "$home/.local/bin/letta-memview.bak-update-0.0.9" ] && ok "old helper kept" || bad "no helper backup"
mkdir -p "$t/src"; git -C "$t/src" init -q; cp "$here/helper/letta-memview" "$t/src/"; ln -sf "$t/src/letta-memview" "$home/.local/bin/letta-memview"
out=$(HOME="$home" sh -c "$(cat "$t/HELPER_UPDATE.sh")" x "$ref" "$url" 2>&1)
case "$out" in source*) ok "source install left alone" ;; *) bad "source install: '$out'" ;; esac

[ $fail = 0 ] && echo "all passed" || { echo "some failed"; exit 1; }
