# Loci

![Loci](preview.png)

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

## What Loci adds to Letta's memory page

Letta's web app shows one agent's memory at a time, in a browser. Loci puts that view inside
Herdr, next to the terminals where your agents work, and adds a few things the web page doesn't
have. The clips below are a demo window with made-up agents (Sage, Atlas, Juniper) and projects.

### Search the whole memory at once

Type in the search box and the panel narrows everywhere together: only matching dots stay lit in
the graph, the Files list keeps the matches, and the heatmap and timeline count only the changes
that touched them.

![Search](docs/media/search.gif)

[Video (MP4)](docs/media/search.mp4)

### Memory health check

Loci checks the memory the way Letta Code's own rules see it and lists what needs tidying: broken
`[[links]]`, files over Letta's size limits, uncommitted or out-of-sync memory, mentions of agents
that were deleted, paths that are gone, files hidden from the agent because a folder has no
`MEMORY.md`, missing descriptions and anything that looks like a secret. Click an issue to open
the file with the problem shown above it; flagged files get a ring in the graph. "Copy cleanup
request" hands the list to the agent, so the agent fixes its own memory.

Health sees how the memory files are built, not how the agent behaves. If the agent keeps breaking
a rule that is already in its memory, run Letta Code's `/doctor` with the problem, e.g.
`/doctor keeps answering in English`. It also reads recent conversations to find why.

![Health](docs/media/health.gif)

[Video (MP4)](docs/media/health.mp4)

### Fits beside your terminals

The panel is a resizable column in your Herdr window. At 960px and wider the graph and the
changes sit side by side; narrower, they stack, so whatever you pick in the graph or Files opens
right underneath.

![Resizing](docs/media/resize.gif)

[Video (MP4)](docs/media/resize.mp4)

### Every agent on the machine, helpers folded away

Switch between all the Letta Code agents on a machine (or on another machine connected to Herdr)
from one dropdown, with your pinned ones first. Letta Code's own subagents stay in a folded
section that says whose helper each one is and when its memory last changed.

![Agents](docs/media/agents.gif)

[Video (MP4)](docs/media/agents.mp4)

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
- **Keeps up with Herdr.** Herdr never updates a cloned layout, so on its own `loci` would keep
  the old window after a Herdr update. On start the mod checks which Herdr version `loci` was
  cloned from; after an update it rebuilds `loci` from the new `main` and carries over only the
  tab-bar buttons and their panels (with your settings). Everything outside the Memory panel looks
  like the new Herdr; the old file stays as `layouts/.loci.json.bak-<old version>`, and a notice
  says so. If a Herdr update changes the window too much to rebuild, `loci` keeps its previous
  look and a notice says that instead. Loci's own parts are listed in one place (`PARTS` in
  `mods/letta-memory/follow-main.js`); to move or add one, change that list, not the layout file.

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

Re-run `./install.sh herdr` after pulling Loci updates. Herdr updates need nothing: the layout
follows them by itself.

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

## Making the demo media

The clips come from a separate Herdr window with its own home and herdr-core, so no real
workspace shows up: `tools/make-demo-memory.py` builds fictional agents (with `--issues` for the
Health clip), `~/.config/letta-memview/extra.json` in that home lists them, and
`tools/record-demo.sh <name> <seconds> tools/demo-drivers/<name>.sh docs/media` captures
`herdr-app shot` frames while a driver script runs mod commands, then writes the MP4 and GIF
(ffmpeg).

## Updates

When a newer Loci release is out, the Memory button gets a small dot and the panel an **Update to
vX** button with the release notes. Updating replaces the panel and the helper on the agents'
machine, keeps your previous files (`mods/letta-memory/.bak-update-<version>`), and the notice
afterwards has **Undo**. Nothing updates until you press it. The panel asks GitHub at most once
an hour. A copy installed with `./install.sh` from a checkout is a developer's install and gets
no offers; update it with `git pull` and `./install.sh herdr`.

## Releasing

Versions are `0.minor.patch`: minor for new features, visible design changes, moved parts or
changed helper commands; patch for fixes and small adjustments (see `CHANGELOG.md`).

1. Write the release's section in `CHANGELOG.md` (`## x.y.z`) and commit it.
2. `tools/release.sh x.y.z --dry-run` runs every check without publishing; `tools/check.sh`
   alone runs the checks: no personal data (generic patterns, this machine's user and host
   name, and the values in your `local.env`, including `LOCI_PRIVATE_WORDS`), JSON and helper
   parse, the panel and helper versions agree, `node tests/follow-main.test.mjs`, and
   `herdr-app check`. `tests/update-scripts.sh` checks the update scripts against a real
   download (run it before a release that changes `update.js`). It lists pictures and videos changed since the last release to look at.
3. `tools/release.sh x.y.z` sets the version in the panel and the helper, commits, tags
   `vx.y.z`, pushes to every remote and creates the GitHub release with the changelog section.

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
