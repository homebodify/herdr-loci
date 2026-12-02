# Loci

A [Herdr](https://herdr.dev) layout with a **Memory** panel for [Letta](https://letta.com) agents.
Click **Memory** in the tab bar and a panel opens beside your terminals with what the Letta web
app's memory page shows, drawn natively in Herdr:

- **Graph**: every memory file as a dot (core files orange, external files warm white, skills
  amber; size = file length), grouped in boxes with the biggest groups in the middle. Dots drift
  gently, never overlap, and you can drag them; scroll to zoom, drag empty space to pan. Hovering a
  dot lights its references and shows its name; clicking it opens the file beside the graph.
- **Files**: Core and External lists with each file's description, and a reader.
- **Recent memory changes**: a 6-month heatmap of memory commits (hover a day for its count,
  click to filter), the commit timeline, and each commit's diff.
- An agent picker with pinned agents, and Letta Code's own subagents folded away.

The panel is read-only. The name comes from the *method of loci*: memories kept in rooms of a
memory palace, like files kept in the graph's boxes.

![Loci](preview.png)

## How it works

- `mods/letta-memory/` is the Herdr mod (gpui-kit JavaScript). It runs `letta-memview` on the
  machine that holds the agents through Herdr's `exec(..., { on })`, so a window on one computer
  can show agents running on another computer connected to Herdr.
- `helper/letta-memview` (Python 3, standard library only) reads Letta Code memory on that machine:
  local agents from `~/.letta/lc-local-backend/memfs/*/memory`, cloud agents from their local git
  clones in `~/.letta/agents/*/memory` (read at `origin/main` after a background `git fetch`, never
  pulled or changed). Commands: `agents`, `tree`, `read`, `history`, `diff`, `graph`, `overview`.
- Core vs external follows Letta Code's rule: with a root `MEMORY.md`, core is the root `*.md`
  files; otherwise `system/*.md`. References are `[[path]]` and markdown links between files.
- `layouts/loci.json` is a clone of Herdr's `main` layout with a Memory button in the tab bar and
  a hidden `letta-memory-panel` column. `tools/patch-layout.py` adds those nodes (and, if you have
  the skillshare panel installed, its button and panel too) to a layout idempotently.

## Install

1. On the computer that runs your Letta agents: `./install.sh helper`
   (puts `letta-memview` in `~/.local/bin`). Python 3 and git are needed there.
2. Optional: `cp local.env.example local.env` and fill it in (it is git-ignored):
   - `LOCI_ON`: the Herdr machine name (`hc machine ls`) of that computer, if the Herdr window
     runs elsewhere;
   - `LOCI_PINNED`: agent names to list first;
   - `LOCI_REMOTE` / `LOCI_SSH_KEY`: if the Herdr app runs on another computer, install there
     over ssh.
3. `./install.sh herdr`: copies the mod, adds the `loci` layout if you don't have one (never
   overwrites yours; re-running only patches the Memory nodes and settings), checks the mod with
   `herdr-app check` and switches to `loci` the first time. `ctrl-shift-l` switches layouts.

Re-run `./install.sh herdr` after pulling updates.

## What it touches

- Runs `letta-memview` (and through it `git`) on the agents' machine; reads Letta memory files
  there. It makes no network calls except a background `git fetch` of cloud agents' memory clones,
  and, once per new cloud agent, the Letta API to look up its name (using `LETTA_API_KEY` if set).
- Writes nothing outside `~/.cache/letta-memview/` (agent-name and fetch-time cache).
- The Herdr side only reads; the copy-hash button writes to the clipboard.

## Mod commands

For `keys.json` or scripting (`herdr-app do letta-memory.<command>`): `next-agent`, `prev-agent`,
`picker`, `subagents`, `graph`, `files`, `changes`, `open-first`, `back`, `select-node`,
`hover-node`, `clear`, `first-commit`, `pick-day`, `hover-day`, `zoom-in`, `zoom-out`, `fit`,
`refresh`.

## Notes

- Herdr's app zoom (`settings.zoom`) scales what a mod draws while sizes and pointer positions
  arrive unscaled; the graph divides both by the zoom.
- Not yet: editing and saving memory, Shared memory contents.

## License

MIT
