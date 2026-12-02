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
  `selected` background when the panel is open, `chrome` otherwise). If the skillshare panel is
  installed, its button sits to the right.
- **Memory panel**: a right-hand column, 1000px by default (min 340, max 1700), hidden until the
  button is pressed. Background `canvas`; content in rounded cards (radius 10, 1px `border`).
  - **Header**: brain icon; an agent pill (name, `local`/`cloud`, chevron) that opens a dropdown;
    a pill with the machine name; refresh and close icons.
  - **Tabs**: "<Agent>'s memory" / "Shared memory" (underline on the chosen one); on the right a
    Graph / Files switch (plus Changes when the panel is narrower than 860px).
  - **Left card, Graph**: boxes (rounded 3–6px, 1px border at 14% foreground) labelled in
    uppercase 8–9px muted text above them; one per group: `skills`, each external folder, and
    each core file. Big groups sit in the middle, small ones ring around them. Dots inside:
    core `#f97316`, skills `#f5b84a`, external `#e6ddd1`; radius 3.5–11px by file length.
    Reference lines 0.8px at 13% foreground. A legend card at the bottom (Nodes, File length,
    Map) with `+`, `−`, `Fit` buttons.
  - **Left card, Files**: a Core (n) / External (n) switch and a list of file names (medium
    weight) with their descriptions (muted), grouped by folder.
  - **Right card, Recent memory changes**: title; a 26-week heatmap (cells 9–17px, 3px gap,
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
- Clicking a change shows its diff. Agent statuses (working/blocked/done/idle) are not shown here.
- The dropdown closes on a press outside it or on choosing an agent.

## Built from

- **Layout** `layouts/loci.json`: a clone of `main`. The `tabs` block is wrapped in a `tabs-row`
  row with `letta-memory-toggle` (block, 96px, mod `letta-memory`, props `{role: "toggle"}`);
  `work-body` gets a last child `letta-memory-panel` (column, hidden, 1000px) holding block
  `letta-memory` with props `{on, pinned}`: `on` names a Herdr machine (`hc machine ls`) whose
  agents to show (null: this computer), `pinned` lists agent names to list first.
- **Mod** `mods/letta-memory/`: `main.js` (the view; roles `toggle` and panel), `force.js` (box
  packing on a spiral and the per-box force simulation), `mod.json`
  (`{"place":"none","title":"Memory","focusable":true}`), `icons/*.svg`. Uses `exec(..., {on})`,
  `run("layout.toggle"|"layout.hide")`, `machines()`, `layout()`, `shared/setShared`, `theme()`,
  `settings()`, `nextCommand()`; gpui-kit `PathBuilder` + `window.paint_path` for lines,
  `uniform_list` + `Scrollbar` for the timeline, `TextView.markdown` for files, `on_scroll_wheel`,
  `on_mouse_down/move/up`, `on_mouse_down_out`, `cx.write_to_clipboard`.
- **Helper** `helper/letta-memview` (Python 3 stdlib, run on the agents' machine): `agents`,
  `tree`, `read`, `history`, `diff`, `graph`, `overview` (JSON). Reads Letta Code memory folders;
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
- Agents without a memory folder on that machine don't appear. Read-only: nothing is saved.

## Done when

- `herdr-app check mods/letta-memory` prints `check passed` and `herdr-app status` shows no errors.
- Pressing Memory opens the panel; the dropdown lists agents and switching shows the new agent's
  graph within a second for pinned agents.
- The graph has boxes with labels, dots never overlap, hovering dims unrelated dots and shows the
  path, clicking a dot shows the file on the right, clicking empty space restores the changes.
- The heatmap total matches `git log --since=183.days --first-parent | grep -c ^commit` for that
  agent; clicking a day filters the timeline; a change shows its diff with line numbers.
