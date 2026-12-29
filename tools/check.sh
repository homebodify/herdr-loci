#!/usr/bin/env bash
# Everything that must pass before a release (tools/release.sh runs it; run it any time):
#   1. no personal data in tracked text files
#   2. JSON files parse, the helper compiles, the panel and helper carry the same version
#   3. the follow-main and health verification-line tests pass
#   4. `herdr-app check` passes for the mod (skipped when herdr-app isn't installed)
#   5. lists pictures and videos changed since the last release, to look at by eye
#
# Personal data: generic patterns (Tailscale IPs and names, home paths, ssh keys, Gmail, Letta
# agent/conversation ids, tokens), this machine's user and host name, and the values in
# local.env (LOCI_REMOTE, LOCI_ON, LOCI_SSH_KEY, LOCI_PINNED, LOCI_PRIVATE_WORDS).
set -uo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
cd "$here"
[ -f local.env ] && . ./local.env
fail=0
bad() { echo "FAIL $*"; fail=1; }
ok() { echo "ok   $*"; }

# 1. Personal data.
files=$(git ls-files --cached --others --exclude-standard | grep -v -E '\.(png|gif|mp4|jpg|jpeg|webp|svg)$')
generic='100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}|[a-z0-9-]+\.ts\.net|tail[0-9a-f]{6}\b|/Users/[A-Za-z]|/home/[A-Za-z]|id_(ed25519|rsa|ecdsa)\b|@gmail\.com|agent-local-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|agent-[0-9a-f]{8}-[0-9a-f]{4}-|local-conv-[0-9]+|conv-[0-9a-f]{8,}|sk-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{20,}'
hits=$(echo "$files" | xargs grep -n -I -E "$generic" 2>/dev/null | grep -v 'agent-local-00000000-0000-4000-8000-000000000000')
[ -n "$hits" ] && { bad "personal-looking patterns:"; echo "$hits" | sed 's/^/     /'; }
words=("$(id -un)" "$(hostname -s 2>/dev/null || hostname)")
[ -n "${LOCI_REMOTE:-}" ] && words+=("${LOCI_REMOTE%%@*}" "${LOCI_REMOTE#*@}")
[ -n "${LOCI_ON:-}" ] && words+=("$LOCI_ON")
[ -n "${LOCI_SSH_KEY:-}" ] && words+=("$(basename "$LOCI_SSH_KEY")")
IFS=',' read -r -a pinned <<< "${LOCI_PINNED:-}"; words+=("${pinned[@]}")
IFS=',' read -r -a extra <<< "${LOCI_PRIVATE_WORDS:-}"; words+=("${extra[@]}")
for w in "${words[@]}"; do
  w="$(echo "$w" | xargs)"; [ ${#w} -ge 3 ] || continue
  # The repo's own public address (owner/herdr-loci on GitHub) is allowed; anything else is not.
  h=$(echo "$files" | xargs grep -n -I -w -F -- "$w" 2>/dev/null | sed -E 's#(codeload\.|api\.)?github\.com/(repos/)?[A-Za-z0-9-]+/herdr-loci##g' | grep -w -F -- "$w")
  [ -n "$h" ] && { bad "private word found (from this machine or local.env):"; echo "$h" | sed 's/^/     /'; }
done
[ $fail = 0 ] && ok "no personal data in $(echo "$files" | wc -l) text files (tracked and new)"

# 2. Files parse; versions agree.
for f in $(git ls-files '*.json'); do python3 -c "import json,sys; json.load(open(sys.argv[1]))" "$f" 2>/dev/null || bad "$f is not valid JSON"; done
t=$(mktemp -d); cp helper/letta-memview "$t/m.py"; python3 -m py_compile "$t/m.py" && ok "helper compiles" || bad "helper doesn't compile"; rm -rf "$t"
pv=$(sed -n 's/^export const VERSION = "\(.*\)";.*/\1/p' mods/letta-memory/version.js)
hv=$(sed -n 's/^VERSION = "\(.*\)".*/\1/p' helper/letta-memview)
[ -n "$pv" ] && [ "$pv" = "$hv" ] && ok "panel and helper are both $pv" || bad "versions differ: panel '$pv', helper '$hv'"

# 3. Tests.
node tests/follow-main.test.mjs >/tmp/loci-test.$$ 2>&1 && ok "follow-main tests" || { bad "follow-main tests:"; sed 's/^/     /' /tmp/loci-test.$$; }
python3 tests/health-verify.test.py >/tmp/loci-test.$$ 2>&1 && ok "health verification-line tests" || { bad "health verification-line tests:"; sed 's/^/     /' /tmp/loci-test.$$; }
rm -f /tmp/loci-test.$$

# 4. Herdr's own check of the mod.
if command -v herdr-app >/dev/null; then
  out=$(herdr-app check mods/letta-memory 2>&1) && ok "herdr-app check ($(herdr-app --version 2>/dev/null))" || { bad "herdr-app check:"; echo "$out" | sed 's/^/     /'; }
else echo "skip herdr-app check (herdr-app not installed)"; fi

# 5. Media to look at.
last=$(git describe --tags --abbrev=0 2>/dev/null)
if [ -n "$last" ]; then media=$(git diff --name-only "$last" -- '*.png' '*.gif' '*.mp4'; git ls-files --others --exclude-standard -- '*.png' '*.gif' '*.mp4')
else media=$(git ls-files --cached --others --exclude-standard -- '*.png' '*.gif' '*.mp4'); fi
[ -n "$media" ] && { echo "look  pictures/videos changed since ${last:-the start}: check they show demo data only"; echo "$media" | sort -u | sed 's/^/     /'; }

[ $fail = 0 ] && echo "RESULT: clean" || echo "RESULT: problems found"
exit $fail
