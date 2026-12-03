#!/usr/bin/env bash
# Install Loci.
#
#   ./install.sh helper    on the machine that runs your Letta agents: puts `letta-memview` on PATH
#   ./install.sh herdr     into a Herdr app: the letta-memory mod and the `loci` layout
#
# `herdr` installs into this computer's Herdr app, or into another computer's over ssh when
# LOCI_REMOTE is set. Personal settings live in ./local.env (git-ignored; see local.env.example).
# The layout is copied only if you don't have one named `loci` yet; after that only the Memory
# nodes and props are patched in, so your own edits to the layout stay. After a Herdr update the
# mod itself rebuilds `loci` from the new `main` (mods/letta-memory/follow-main.js).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
[ -f "$here/local.env" ] && . "$here/local.env"
LOCI_REMOTE="${LOCI_REMOTE:-}"      # user@host of the computer running the Herdr app; empty = this one
LOCI_SSH_KEY="${LOCI_SSH_KEY:-}"    # ssh key for LOCI_REMOTE; empty = ssh's default
LOCI_ON="${LOCI_ON:-}"              # Herdr machine name holding the agents; empty = the app's own computer
LOCI_PINNED="${LOCI_PINNED:-}"      # comma-separated agent names to list first

case "${1:-}" in
  helper)
    mkdir -p "$HOME/.local/bin"
    ln -sf "$here/helper/letta-memview" "$HOME/.local/bin/letta-memview"
    echo "letta-memview -> $HOME/.local/bin (make sure it is on PATH for non-interactive shells)"
    ;;
  herdr)
    ssh_opts=(-o BatchMode=yes); [ -n "$LOCI_SSH_KEY" ] && ssh_opts+=(-i "$LOCI_SSH_KEY")
    run() { if [ -n "$LOCI_REMOTE" ]; then ssh "${ssh_opts[@]}" "$LOCI_REMOTE" "$1"; else bash -c "$1"; fi; }
    dest=".config/herdr-app"
    run "mkdir -p ~/$dest/mods/letta-memory ~/$dest/layouts ~/$dest/.loci"
    target() { if [ -n "$LOCI_REMOTE" ]; then echo "$LOCI_REMOTE:$1"; else echo "$HOME/$1"; fi; }
    if [ -n "$LOCI_REMOTE" ]; then
      scp -q -r "${ssh_opts[@]}" "$here"/mods/letta-memory/*.js "$here/mods/letta-memory/mod.json" "$here/mods/letta-memory/icons" "$(target "$dest/mods/letta-memory/")"
      scp -q "${ssh_opts[@]}" "$here/layouts/loci.json" "$here/layouts/loci.png" "$here/tools/patch-layout.py" "$(target "$dest/.loci/")"
    else
      cp -r "$here"/mods/letta-memory/*.js "$here/mods/letta-memory/mod.json" "$here/mods/letta-memory/icons" "$HOME/$dest/mods/letta-memory/"
      cp "$here/layouts/loci.json" "$here/layouts/loci.png" "$here/tools/patch-layout.py" "$HOME/$dest/.loci/"
    fi
    # Installed from a checkout: mark it a developer's install, so the panel offers no updates
    # that would overwrite work in progress (see mods/letta-memory/update.js).
    run "echo 'installed by install.sh from a source checkout' > ~/$dest/mods/letta-memory/.loci-dev"
    run "export PATH=\"\$HOME/.local/bin:\$PATH\"; cd ~/$dest
      herdr-app check mods/letta-memory
      new=0; [ -f layouts/loci.json ] || { cp .loci/loci.json .loci/loci.png layouts/; new=1; }
      flag=''; [ -d mods/skillshare ] && flag='--skillshare'
      python3 .loci/patch-layout.py layouts/loci.json \$flag --on '$LOCI_ON' --pinned '$LOCI_PINNED'
      [ \$new = 1 ] && herdr-app do layout.switch '{\"name\":\"loci\"}' >/dev/null && echo 'switched to loci'
      find layouts -name '*.error'"
    ;;
  *)
    sed -n 2,11p "$0"; exit 1 ;;
esac
