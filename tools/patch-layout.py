#!/usr/bin/env python3
"""Add the Memory (and, when installed, skillshare) tab-bar buttons and panels to a Herdr layout.

Usage: patch-layout.py <layout.json> [--skillshare] [--on <machine>] [--pinned "Name,Name"]

--skillshare   also add the skillshare button and panel (only if the skillshare mod is installed)
--on           the Herdr machine (`hc machine ls`) whose Letta agents the panel shows
--pinned       agent names listed first in the panel's picker

Idempotent: nodes that already exist are left alone, missing ones are added, so it can run after
every install or Herdr update. Works on a clone of Herdr's `main` layout, where the tab bar is a
single `tabs` block; that block is wrapped in a `tabs-row` row so buttons can sit beside it.
A backup `.<name>.json.bak-patch` is written next to the layout before the first change.
"""
import json
import os
import shutil
import sys

MEMORY_TOGGLE = {"id": "letta-memory-toggle", "type": "block", "size": {"px": 96},
                 "content": {"mod": "letta-memory", "props": {"role": "toggle"}}}
MEMORY_PANEL = {"id": "letta-memory-panel", "type": "column", "hidden": True, "size": {"px": 1000}, "min": 340, "max": 1700,
                "children": [{"id": "letta-memory", "type": "block", "content": {"mod": "letta-memory"}}]}
SKILLSHARE_TOGGLE = {"id": "skillshare-toggle", "type": "block", "size": {"px": 118},
                     "content": {"mod": "skillshare", "props": {"role": "toggle"}}}
SKILLSHARE_PANEL = {"id": "skillshare-panel", "type": "column", "hidden": True, "size": {"px": 400}, "min": 380, "max": 720,
                    "children": [{"id": "skillshare", "type": "block", "content": {"mod": "skillshare"}}]}


def find(node, id_, parent=None):
    if node.get("id") == id_:
        return node, parent
    for child in node.get("children", []):
        hit = find(child, id_, node)
        if hit[0]:
            return hit
    return None, None


def main(argv):
    if not argv:
        raise SystemExit(__doc__)
    path, rest = argv[0], argv[1:]
    with_skillshare = "--skillshare" in rest
    opt = lambda name: rest[rest.index(name) + 1] if name in rest and rest.index(name) + 1 < len(rest) else None
    on, pinned = opt("--on"), opt("--pinned")
    layout = json.load(open(path))
    changed = []

    row, _ = find(layout, "tabs-row")
    if not row:
        tabs, parent = find(layout, "tabs")
        if not tabs:
            raise SystemExit("no 'tabs' block in this layout")
        tabs.setdefault("size", {"weight": 1})
        tabs.setdefault("window_drag", True)
        row = {"id": "tabs-row", "type": "row", "size": {"px": tabs.get("size", {}).get("px", 42)}, "resizable": False, "children": [tabs]}
        tabs["size"] = {"weight": 1}
        parent["children"][parent["children"].index(tabs)] = row
        changed.append("tabs-row")
    body, _ = find(layout, "work-body")
    if not body:
        raise SystemExit("no 'work-body' row in this layout")

    wanted = [(MEMORY_TOGGLE, MEMORY_PANEL)] + ([(SKILLSHARE_TOGGLE, SKILLSHARE_PANEL)] if with_skillshare else [])
    for toggle, panel in wanted:
        if not find(layout, toggle["id"])[0]:
            row["children"].append(json.loads(json.dumps(toggle)))
            changed.append(toggle["id"])
        if not find(layout, panel["id"])[0]:
            body["children"].append(json.loads(json.dumps(panel)))
            changed.append(panel["id"])

    block, _ = find(layout, "letta-memory")
    if block and (on is not None or pinned is not None):
        props = block.setdefault("content", {"mod": "letta-memory"}).setdefault("props", {})
        new = dict(props)
        if on is not None:
            new["on"] = on or None
        if pinned is not None:
            new["pinned"] = [p.strip() for p in pinned.split(",") if p.strip()]
        if new != props:
            block["content"]["props"] = new
            changed.append("letta-memory props")

    if changed:
        backup = os.path.join(os.path.dirname(path), "." + os.path.basename(path) + ".bak-patch")
        if not os.path.exists(backup):
            shutil.copy(path, backup)
        tmp = path + ".tmp"
        json.dump(layout, open(tmp, "w"), indent=2)
        os.replace(tmp, path)
    print("added: " + ", ".join(changed) if changed else "already complete")


if __name__ == "__main__":
    main(sys.argv[1:])
