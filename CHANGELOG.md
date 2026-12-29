# Changelog

Each release's section becomes its GitHub release notes (`tools/release.sh`) and is what the
panel's Update card shows, so write it for the person deciding whether to update. Keep each
bullet on one line (panels before 0.1.1 show wrapped lines as they are).

Versions are `0.minor.patch`; the first number stays 0.
- **minor** (0.x.0): new features, visible design changes, Loci's parts moving in the window
  (`PARTS`), or helper commands changing. The panel asks for a helper update when the helper's
  minor is older.
- **patch** (0.x.y): fixes, wording and docs, small adjustments.

## 0.2.0

- Health flags notes marked `verified: never`, rechecks due today or earlier, and unreadable verification dates. Update the helper too to enable these checks.
- The Memory button now lines up with Files and Changes on Herdr's new tab bar and keeps its old size on older layouts.
- If the agent list fails to load or comes back empty, Loci retries while the panel is open. The wait starts at about five seconds and grows to about two minutes.

## 0.1.1

- The Update card shows release notes as whole sentences (wrapped lines are joined).
- The "Updated Loci" notice says that clicking it undoes the update.

## 0.1.0

The first numbered release.

- Memory panel for Letta Code agents in Herdr: graph of memory files, Files list and reader,
  6-month heatmap, change timeline and diffs, Search, Health checks, agent picker with pinned
  agents and folded subagents.
- Graph and changes side by side from 960px, stacked below that.
- The `loci` layout follows Herdr updates: it is rebuilt as Herdr's current `main` plus Loci's
  parts (Memory button and panel), with a notice; if a Herdr update can't be followed, the layout
  stays as it was and a warning says so.
- Version numbers in the panel and the helper (`letta-memview version`).
- Updates: when a newer release is out, the Memory button gets a dot and the panel an "Update to
  vX" button. Updating replaces the panel and the helper, keeps the previous files, and can be
  undone from the notice.
