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
- **Search** across the panel (name, path, description): matching dots stay lit, Files and the
  timeline keep only matching files and the changes that touched them.
- **Health**: checks the memory and lists what needs tidying, worst first: possible secrets,
  broken `[[links]]`, uncommitted or out-of-sync memory, files over Letta Code's size limits
  (`.memfs.config.json` or its defaults: 20,000 characters per file, 65,536 for core memory),
  mentions of agents that no longer exist, paths that are gone from the machine, files hidden from
  the agent by Letta's index rule, and missing descriptions. Flagged files get a ring in the graph;
  a file's issues show above it when opened. "Copy cleanup request" puts a ready-made request on
  the clipboard for the agent to fix its own memory (the panel itself stays read-only).
- An agent picker with pinned agents, and Letta Code's own subagents folded away.
- 960px and wider: graph/files beside the changes. Narrower: stacked, graph/files on top (40%) and
  the changes below (60%), so a file picked above opens right underneath.

The panel is read-only. The name comes from the *method of loci*: memories kept in rooms of a
memory palace, like files kept in the graph's boxes.

![Loci](preview.png)

## Who it's for

Loci is for people who run [Letta Code](https://github.com/letta-ai/letta-code) agents with its
git-backed memory filesystem (MemFS), and who use [Herdr](https://herdr.dev). It reads the memory
folders Letta Code keeps on disk:

- **local agents** (Letta Code's local backend): `~/.letta/lc-local-backend/memfs/<agent>/memory`;
- **Letta Cloud agents** that Letta Code has cloned locally: `~/.letta/agents/<agent>/memory`.

Agents without such a folder on the machine (for example Letta agents used only through the API
or the web app, with no MemFS clone) don't appear. Needs Python 3 and git on that machine, and the
Herdr desktop app.

## How it works

- `mods/letta-memory/` is the Herdr mod (gpui-kit JavaScript). It runs `letta-memview` on the
  machine that holds the agents through Herdr's `exec(..., { on })`, so a window on one computer
  can show agents running on another computer connected to Herdr.
- `helper/letta-memview` (Python 3, standard library only) reads Letta Code memory on that machine:
  local agents from `~/.letta/lc-local-backend/memfs/*/memory`, cloud agents from their local git
  clones in `~/.letta/agents/*/memory` (read at `origin/main` after a background `git fetch`, never
  pulled or changed). Commands: `agents`, `tree`, `read`, `history`, `diff`, `graph`, `overview`, `health`.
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
`picker`, `subagents`, `agent:<name>`, `search:<text>`, `search-clear`, `width:<px>`, `graph`, `files`, `health`, `open-first`, `back`, `select-node`,
`hover-node`, `clear`, `first-commit`, `pick-day`, `hover-day`, `zoom-in`, `zoom-out`, `fit`,
`refresh`.

## Notes

- Herdr's app zoom (`settings.zoom`) scales what a mod draws while sizes and pointer positions
  arrive unscaled; the graph divides both by the zoom.
- Not yet: editing and saving memory, Shared memory contents.

## Credits

- The design follows the **Memory page of Letta's web app** (chat.letta.com): the agent's memory as
  a graph of core, external and skill files with grouped boxes and reference lines, the "Recent
  memory changes" heatmap, commit timeline and diff view. Loci redraws it natively in Herdr from
  local files; colors and the force layout are its own.
- How memory is read follows **[letta-code](https://github.com/letta-ai/letta-code)**
  (Apache-2.0): the core/external rule (`isCoreMemoryPath` / `detectMemoryFormat` in
  `src/agent/memory-format.ts`) and the git-history approach of its built-in memory viewer
  (`src/web/generate-memory-viewer.ts`). No letta-code source is copied; the logic is
  re-implemented in `helper/letta-memview`.
- Built on [Herdr](https://herdr.dev)'s mod API (gpui-kit) and shared-layout format.

Loci is an independent project and is not affiliated with or endorsed by Letta or Herdr.

## License

MIT
