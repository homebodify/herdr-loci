# Changelog

Each release's section becomes its GitHub release notes (`tools/release.sh`).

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
