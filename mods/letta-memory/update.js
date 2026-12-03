// Loci updates, after skillshare's "Update panel": the panel knows its release (version.js),
// asks GitHub where /releases/latest lands at most once an hour, and offers "Update to vX" when
// that release is newer. Updating, on this computer:
//   1. the helper on the agents' machine (props.on) is replaced with the release's, unless it is
//      a source install (a symlink into a git checkout: `git pull` there instead);
//   2. the mod folder's files are copied once to mods/letta-memory/.bak-update-<old version>
//      (hidden, so Herdr doesn't load it), then the release's files are copied in, main.js after
//      its modules and version.js last, so the build Herdr reloads into has every new file;
//   3. the reloaded build sees the record left in shared, says "Updated Loci to vX" (with Undo)
//      and follow-main.js re-fits the layout if the release moved Loci's parts.
// A folder with a `.loci-dev` file (install.sh writes it) is a developer's install: no offers.
// Files come from GitHub's tarball of the release tag (curl + tar), never from a branch.
import { exec, readTextFile, appHome, shared, setShared } from "herdr";
import { VERSION } from "./version.js";

export const REPO = "https://github.com/homebodify/herdr-loci";
export const TARBALL = (tag) => `https://codeload.github.com/homebodify/herdr-loci/tar.gz/refs/tags/${tag}`;
const CHECK = "lettaMemory.update.v1";      // { checked, latest, notes }
export const RECORD = "lettaMemory.updating.v1"; // { from, to, at, helper } while/after an update
const HOUR = 3600 * 1000;

const parse = (v) => String(v ?? "").replace(/^v/, "").split(".").map((n) => Number(n) || 0);
// 1 when a is newer than b, -1 when older, 0 when the same.
export function compare(a, b) {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  return 0;
}
// A helper older than the panel's minor version (0.x) may lack what the panel asks for.
export const helperTooOld = (helper) => !helper || parse(helper)[1] < parse(VERSION)[1] || parse(helper)[0] < parse(VERSION)[0];

export async function isDevInstall() {
  try { return (await readTextFile(`${appHome()}/mods/letta-memory/.loci-dev`)) != null; } catch { return false; }
}

const sh = (script, args, opts = {}) => exec("sh", ["-c", script, "loci-update", ...args], { timeout: 120000, ...opts });

// The newest release, from the redirect of /releases/latest (no API token, no rate limit),
// and its notes from the API (best effort). Cached in shared for an hour.
export async function checkLatest(force = false) {
  const cached = shared(CHECK);
  if (!force && cached?.checked && Date.now() - cached.checked < HOUR) return cached;
  const r = await sh(`curl -fsSLI --max-time 15 -o /dev/null -w '%{url_effective}' "$1/releases/latest"`, [REPO]);
  const tag = /\/releases\/tag\/(v\d+\.\d+\.\d+)\s*$/.exec(r.stdout ?? "")?.[1] ?? null;
  let notes = cached?.latest === tag ? cached.notes : null;
  if (tag && !notes) {
    const n = await sh(`curl -fsSL --max-time 15 "https://api.github.com/repos/homebodify/herdr-loci/releases/tags/$1"`, [tag]).catch(() => null);
    try { notes = JSON.parse(n?.stdout ?? "")?.body ?? null; } catch { notes = null; }
  }
  const out = { checked: Date.now(), latest: tag, notes };
  setShared(CHECK, out);
  return out;
}

// sh -c MOD_UPDATE <tag> <from> <url> <app home>: replaces this computer's mods/letta-memory with the release's.
export const MOD_UPDATE = `set -e
tag=$1; from=$2; url=$3; home=$4; dest="$home/mods/letta-memory"
grep -qsF "\\"$from\\"" "$dest/version.js" || { echo "mods/letta-memory doesn't hold Loci $from; update it by hand" >&2; exit 1; }
t=$(mktemp -d "\${TMPDIR:-/tmp}/loci-update.XXXXXX"); trap 'rm -rf "$t"' EXIT
curl -fsSL --max-time 60 "$url" -o "$t/release.tgz" || { echo "Couldn't download Loci $tag from GitHub" >&2; exit 1; }
tar -xzf "$t/release.tgz" -C "$t" || { echo "The Loci $tag download is damaged" >&2; exit 1; }
src=$(echo "$t"/herdr-loci-*/mods/letta-memory)
[ -f "$src/main.js" ] && [ -f "$src/version.js" ] || { echo "release $tag has no panel" >&2; exit 1; }
bak="$dest/.bak-update-$from"
[ -d "$bak" ] || { rm -rf "$bak.tmp"; mkdir "$bak.tmp"; cp -R "$dest"/* "$bak.tmp/"; mv "$bak.tmp" "$bak"; }
for f in "$src"/*; do case "\${f##*/}" in main.js|version.js) ;; *) cp -R "$f" "$dest/" ;; esac; done
cp "$src/main.js" "$dest/main.js"; cp "$src/version.js" "$dest/version.js"`;

// sh -c HELPER_UPDATE <tag> <url>: replaces letta-memview on this machine (the agents' machine).
// Prints "updated <version>", "source <path>" (a git checkout: left alone) or fails.
export const HELPER_UPDATE = `set -e
PATH="$HOME/.local/bin:$PATH"; tag=$1; url=$2
p=$(command -v letta-memview) || { echo "letta-memview isn't installed on this machine" >&2; exit 1; }
real=$(readlink -f "$p" 2>/dev/null || python3 -c 'import os,sys;print(os.path.realpath(sys.argv[1]))' "$p")
if git -C "$(dirname "$real")" rev-parse --is-inside-work-tree >/dev/null 2>&1; then echo "source $real"; exit 0; fi
t=$(mktemp -d "\${TMPDIR:-/tmp}/loci-update.XXXXXX"); trap 'rm -rf "$t"' EXIT
curl -fsSL --max-time 60 "$url" -o "$t/release.tgz" || { echo "Couldn't download Loci $tag from GitHub" >&2; exit 1; }
tar -xzf "$t/release.tgz" -C "$t" || { echo "The Loci $tag download is damaged" >&2; exit 1; }
src=$(echo "$t"/herdr-loci-*/helper/letta-memview); [ -f "$src" ] || { echo "release $tag has no helper" >&2; exit 1; }
old=$("$real" version 2>/dev/null || echo old)
[ -f "$real.bak-update-$old" ] || cp "$real" "$real.bak-update-$old"
cp "$src" "$real.tmp" && chmod +x "$real.tmp" && mv "$real.tmp" "$real"
echo "updated $("$real" version)"`;

// sh -c MOD_UNDO <version> <app home>: puts back the files kept by the update from <version>.
export const MOD_UNDO = `set -e
from=$1; home=$2; dest="$home/mods/letta-memory"; bak="$dest/.bak-update-$from"
[ -d "$bak" ] || { echo "no copy of Loci $from to go back to" >&2; exit 1; }
for f in "$bak"/*; do case "\${f##*/}" in main.js|version.js) ;; *) cp -R "$f" "$dest/" ;; esac; done
cp "$bak/main.js" "$dest/main.js"; cp "$bak/version.js" "$dest/version.js"`;

const fail = (r, what) => { throw new Error(((r?.stderr || r?.stdout || "").trim().split("\n").pop()) || `${what} failed`); };

// The whole update; resolves with a note about the helper. The mod files go last: saving them
// reloads this panel, which ends this task.
export async function update(tag, helperOn) {
  const url = TARBALL(tag);
  let helper = "";
  const h = await sh(HELPER_UPDATE, [tag, url], { on: helperOn }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
  if (h.code === 0 && /^source /.test(h.stdout.trim())) helper = `The helper is a source install (${h.stdout.trim().slice(7)}): update it with git pull.`;
  else if (h.code !== 0) helper = `The helper wasn't updated: ${(h.stderr || "").trim().split("\n").pop()}`;
  setShared(RECORD, { from: VERSION, to: tag.replace(/^v/, ""), at: Date.now(), helper });
  const r = await sh(MOD_UPDATE, [tag, VERSION, url, appHome()]);
  if (r.code !== 0) { setShared(RECORD, null); fail(r, "the update"); }
  return helper;
}

export async function updateHelper(helperOn) {
  const tag = `v${VERSION}`, h = await sh(HELPER_UPDATE, [tag, TARBALL(tag)], { on: helperOn });
  if (h.code !== 0) fail(h, "the helper update");
  return h.stdout.trim();
}

export async function undo(from) {
  setShared(RECORD, { from: VERSION, to: from, at: Date.now(), undo: true });
  const r = await sh(MOD_UNDO, [from, appHome()]);
  if (r.code !== 0) { setShared(RECORD, null); fail(r, "undo"); }
}
