# Loci

Herdr's main layout with a **Memory** button at the right of the tab bar. It opens a wide panel
beside the terminals that shows a Letta agent's memory the way the Letta web app does: a living
graph of its memory files, a reader, and a heatmap and timeline of how the memory changed.
For [Letta Code](https://github.com/letta-ai/letta-code) users: it reads the git-backed memory
folders (MemFS) Letta Code keeps on the machine that runs the agents. The design follows the
Memory page of Letta's web app; the core/external rule follows letta-code's `memory-format`.

![Loci](preview.png)

## What you see

- **Tab bar**: Herdr's tabs, then a `Memory` pill button (26px high, 15px brain icon, text 12px;
  `selected` background when the panel is open, `chrome` otherwise; a 6px orange dot after the
  text when a newer Loci release waits). If the skillshare panel is installed, its button sits to
  the right.
- **Everything else** is Herdr's `main` as shipped, and stays so after Herdr updates (see
  "Following Herdr updates" below).
- **Memory panel**: a right-hand column inside Herdr's rounded work surface, after the
  Files/Changes panel, 1000px by default (min 340, max 1700), hidden until the button is pressed. Background `canvas`; content in rounded cards (radius 10, 1px `border`).
  - **Header**: brain icon; an agent pill (name, `local`/`cloud`, chevron) that opens a dropdown;
    a pill with the machine name; on the right, when a newer release exists, an "Update to vX"
    pill (24px, radius 12, `#f97316` text and 55% border on an 8% fill), or "Update helper" in
    `ansi3` when the helper is older than the panel's minor version; then a "Search memory"
    input, refresh and close icons.
  - **Update card**: under the header at the right, 380px, the dropdown's look: "Update Loci to
    vX", "You have vY.", up to 10 lines of the release notes, where the current files are kept,
    an error line in `ansi1` if it failed, and "Not now" / "Update" (orange fill) at the bottom
    right.
  - **Tabs**: "<Agent>'s memory" / "Shared memory" (underline on the chosen one); on the right a
    Graph / Files / Health switch ("Health N" counts the issues that are not low severity).
  - **Arrangement**: at 960px and wider the left card (graph/files/health) and the right card
    (changes) sit side by side; narrower, they stack: left card on top (40%), changes below (60%).
  - **Left card, Graph**: boxes (rounded 3–6px, 1px border at 14% foreground) labelled in
    uppercase 8–9px muted text above them; one per group: `skills`, each external folder, and
    each core file. Big groups sit in the middle, small ones ring around them. Dots inside:
    core `#f97316`, skills `#f5b84a`, external `#e6ddd1`; radius 3.5–11px by file length.
    Reference lines 0.8px at 13% foreground. A legend card at the bottom (Nodes, File length,
    Map) with `+`, `−`, `Fit` buttons.
  - **Left card, Files**: a Core (n) / External (n) switch and a list of file names (medium
    weight) with their descriptions (muted), grouped by folder.
  - **Left card, Health**: a list of issues, worst first (possible secrets, broken `[[links]]`,
    uncommitted or out-of-sync memory, files over Letta Code's size limits, mentions of deleted
    agents, paths gone from the machine, files hidden by Letta's index rule, missing
    descriptions), each with its file; a "Copy cleanup request" button (copy icon, 26px high);
    a "Core memory (always in the prompt)" line with `used / limit chars`. Flagged files get a
    warning ring on their dot in the graph.
  - **Right card, Recent memory changes**: title; a 26-week heatmap (cells about half as tall as
    wide, 3px gap,
    month labels above, Mon/Wed/Fri left) in `#f97316` at 35/55/78/100% for 1/≤3/≤6/more
    changes, `raised` for none; "N changes in the last 6 months" and a Less→More legend. Below,
    two columns: a 200px timeline (rail, gray dots, a red ring on the chosen change; subject and
    "3 weeks ago") and the chosen commit: subject, author in green with an icon, short hash with
    a copy icon, then one card per file: path header, "N unmodified lines" bands, line numbers,
    added lines tinted green with a 4px green bar, removed lines red; markdown headings and list
    markers red, `[links]` purple with dim brackets.
- **Agent dropdown**: 320px wide, at most 460px tall, scrolls; "Pinned" then "Other agents"
  (name + local/cloud), and a folded "Subagents (n)" section showing whose helper each is and
  when its memory last changed.

## How it behaves

- The Memory button toggles the panel (`layout.toggle`). Opening it loads the agent list, then the
  chosen agent's data in one helper call; pinned agents are loaded in the background so switching
  to them is instant. A refresh every 60s keeps it current.
- Graph: dots settle in about two seconds (a small force simulation per box: repulsion, reference
  springs, a pull to the box middle, no overlaps), then drift slowly. Scroll zooms at the pointer;
  dragging empty space pans; dragging a dot moves it inside its box and pushes its neighbours.
  Hovering a dot keeps it and its referenced dots lit (others at 30%) and shows its path in a
  tag. Clicking a dot replaces the right card with that file (description, references, the
  markdown body); clicking empty space or ✕ brings the changes back.
- Heatmap: hovering a day shows "N changes on Month D, YYYY"; clicking filters the timeline to
  that day and shows a chip "Mon D · N changes ✕"; clicking the day again or ✕ clears it.
- Search: typing narrows the whole panel at once (file name, path, description): only matching
  dots stay lit, Files lists only matches, and the timeline keeps only the changes that touched
  them. Clearing the input brings everything back.
- Health runs in the background after the agent's data arrives. Opening a flagged file shows its
  issues in a yellow box above the file. "Copy cleanup request" puts a ready-made request on the
  clipboard for the agent to fix its own memory; the panel never edits memory itself.
- When stacked, a file picked in the graph or Files opens in the changes card below it.
- Clicking a change shows its diff. Agent statuses (working/blocked/done/idle) are not shown here.
- The dropdown closes on a press outside it or on choosing an agent.

## Built from

- **Layout** `layouts/loci.json`: a clone of `main` (Herdr 0.1.20, `cloned_from: {name: "main",
  version: "0.1.20"}`). The `tabs` block is wrapped in a `tabs-row` row with
  `letta-memory-toggle` (block, 96px, mod `letta-memory`, props `{role: "toggle"}`); right after
  Herdr's own side panel `panel` (inside the rounded `sheet`) comes `letta-memory-panel` (column,
  hidden, 1000px, min 340, max 1700) holding block `letta-memory` with props `{on, pinned}`: `on`
  names a Herdr machine (`hc machine ls`) whose agents to show (null: this computer), `pinned`
  lists agent names to list first. Everything else is `main` as shipped.
- **Following Herdr updates**: `loci` = Herdr's current `main` + Loci's parts. The parts are
  listed once, in `PARTS` in `follow-main.js` (the Memory button in the tab bar, the Memory panel
  beside Herdr's side panel). Herdr never updates a clone, so the toggle block runs `followMain()`
  once on start and rebuilds `loci` from the current `layouts/main.json` when its
  `cloned_from.version` differs from `updates().app.version`, or when `PARTS` changed since the
  last build (shared key `lettaMemory.lociParts.v1`; on the first run it only records it). Each
  part keeps its node from the old layout (sizes, props); other mods' buttons beside `tabs` and
  their panels are carried over unchanged. It writes with `writeTextFile(path, text, expected)`,
  keeps the old file as `layouts/.loci.json.bak-<old version>` and posts a `notify()` ("Loci now
  follows Herdr <version>"). When `main` lacks `tabs` or `work-body`, `loci` stays as it is and a
  warning ("Loci couldn't follow Herdr <version>") shows once per version. Saved clicks
  (`layouts/.state`) are untouched. `tools/patch-layout.py` adds the same nodes to any `main` clone.
  To move or add a Loci part, change `PARTS`, not `loci.json` by hand.
- **Updates** (`update.js`, after skillshare's "Update panel"): `version.js` holds the release
  the panel shipped with (`tools/release.sh` sets it and the helper's `VERSION`). While the panel
  is shown it asks, at most hourly (cached in shared `lettaMemory.update.v1`), where
  `github.com/<owner>/herdr-loci/releases/latest` redirects (`curl -I`, no API token), and the
  release notes from the API. A newer tag shows the pill and the dot. "Update" runs, on this
  computer: (1) on the agents' machine, replace `letta-memview` with the release's, keeping
  `<path>.bak-update-<old>`, unless it is a symlink into a git checkout (then it says to
  `git pull`); (2) download the tag's tarball, check `mods/letta-memory/version.js` holds this
  version, copy the folder once to `.bak-update-<version>` (hidden, not loaded), copy the new
  files with `main.js` after its modules and `version.js` last. Saving reloads the panel; the new
  build finds `{from, to, at, helper}` in shared `lettaMemory.updating.v1` and posts "Updated Loci
  to vX" with an Undo action (`letta-memory.undo-update`, which copies the backup back). A
  `.loci-dev` file in the mod folder (written by `install.sh` from a checkout) turns the offers
  off. Commands: `check-update`, `update-open`, `update-go`, `undo-update`, `update-helper`.
- **Mod** `mods/letta-memory/`: `main.js` (the view; roles `toggle` and panel), `force.js` (box
  packing on a spiral and the per-box force simulation), `follow-main.js`, `update.js` and
  `version.js` (above), `mod.json`
  (`{"place":"none","title":"Memory","focusable":true}`), `icons/*.svg`. Uses `exec(..., {on})`,
  `run("layout.toggle"|"layout.hide")`, `machines()`, `layout()`, `shared/setShared`, `theme()`,
  `settings()`, `nextCommand()`; gpui-kit `PathBuilder` + `window.paint_path` for lines,
  `uniform_list` + `Scrollbar` for the timeline, `TextView.markdown` for files, `on_scroll_wheel`,
  `on_mouse_down/move/up`, `on_mouse_down_out`, `cx.write_to_clipboard`.
- **Helper** `helper/letta-memview` (Python 3 stdlib, run on the agents' machine): `agents`,
  `tree`, `read`, `history`, `diff`, `graph`, `overview`, `health` (JSON), `version`. Reads Letta Code memory folders;
  cloud agents through their git clones at `origin/main`.

## Watch out

- The mod **runs a program** (`letta-memview`, and git through it) on the agents' machine, which
  **reads files outside Herdr's folder** (`~/.letta/...`). The helper fetches cloud agents' memory
  with `git fetch` in the background and looks up a new cloud agent's name once via the Letta API.
- `herdr-app check` only runs the first render: render errors in the graph or after data arrives
  show up only in the window. Drive views with `herdr-app do letta-memory.<command>` and look.
- Herdr's zoom (`settings.zoom`) scales drawing but not `on_size_change` sizes or pointer
  positions: divide those by the zoom or the fit overflows and hover misses.
- Size the line layer with `size_full()`; sizing it from the measured size feeds back and grows.
- In click handlers use the handler's own `cx`; long lists must be virtual (`uniform_list`) or the
  drifting graph's redraws make the whole panel lag.
- The mod **reaches the network**: at most hourly it asks GitHub (`curl`) whether a newer Loci
  release exists, and when you press Update it downloads that release and **replaces its own
  files** and the helper (`curl`, `tar`; backups kept, Undo available). Nothing updates without
  the press.
- Agents without a memory folder on that machine don't appear. The panel is read-only; besides
  an update you started, the only file the mod writes is `layouts/loci.json` (and its backup)
  after a Herdr update. Structure
  edits you made to `loci` outside the buttons and their panels are replaced then: they stay in
  the backup.

## Done when

- `herdr-app check mods/letta-memory` prints `check passed` and `herdr-app status` shows no errors.
- Pressing Memory opens the panel; the dropdown lists agents and switching shows the new agent's
  graph within a second for pinned agents.
- The graph has boxes with labels, dots never overlap, hovering dims unrelated dots and shows the
  path, clicking a dot shows the file on the right, clicking empty space restores the changes.
- The heatmap total matches `git log --since=183.days --first-parent | grep -c ^commit` for that
  agent; clicking a day filters the timeline; a change shows its diff with line numbers.
- Typing in Search dims non-matching dots and shortens Files and the timeline; Health lists issues
  and rings the flagged dots; below 960px the cards stack.
- With `version.js` below the latest release (and no `.loci-dev`), the header shows "Update to vX"
  and the Memory button a dot; Update replaces the files, keeps `.bak-update-<version>`, and the
  reloaded panel says "Updated Loci to vX"; its Undo puts the old version back.
  `tests/update-scripts.sh` runs the install, helper and undo scripts against a real download.
- After a Herdr update, `loci` looks like the new `main` (sidebar, tab bar, panes) with the Memory
  button and panel still in place, `cloned_from.version` matches the app, and a backup
  `layouts/.loci.json.bak-<old version>` exists.
