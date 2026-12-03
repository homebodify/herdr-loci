// Keep the `loci` layout in step with Herdr's `main`.
//
// Herdr never updates a cloned layout ("Clones are yours and never updated"), so after a Herdr
// update `loci` would keep the old window: old sidebar, old tab bar, old pane look. On start, when
// `loci` was cloned from `main` for an older Herdr version, this rebuilds it from the current
// `main` and carries over only what Loci adds: the buttons beside the tab bar (Memory, and any
// other toggle such as skillshare's) and the panels they open, unchanged (sizes, props).
// Saved clicks live apart from the file (layouts/.state) and stay. The old file is kept as
// layouts/.loci.json.bak-<old version>.
import * as herdr from "herdr";

const clone = (x) => JSON.parse(JSON.stringify(x));

function walk(node, fn, parent = null) {
  if (!node || typeof node !== "object") return;
  fn(node, parent);
  for (const child of node.children ?? []) walk(child, fn, node);
}
function find(node, id) {
  let hit = null;
  walk(node, (n, parent) => { if (!hit && n.id === id) hit = { node: n, parent }; });
  return hit;
}
const ids = (node) => { const s = new Set(); walk(node, (n) => n.id && s.add(n.id)); return s; };

// The Memory pair, used when the old layout has no buttons to carry over.
export const MEMORY_TOGGLE = { id: "letta-memory-toggle", type: "block", size: { px: 96 },
  content: { mod: "letta-memory", props: { role: "toggle" } } };
export const MEMORY_PANEL = { id: "letta-memory-panel", type: "column", hidden: true, size: { px: 1000 }, min: 340, max: 1700,
  children: [{ id: "letta-memory", type: "block", content: { mod: "letta-memory" } }] };

// main: Herdr's current main layout. old: the current loci layout. Returns the new loci layout,
// or null when main doesn't have the pieces Loci hooks into (then the old layout stays).
export function rebuild(main, old, version) {
  const out = clone(main);
  const tabs = find(out, "tabs"), body = find(out, "work-body");
  if (!tabs?.parent || !body) return null;
  const known = ids(out);

  // Buttons: everything beside `tabs` in the old tab row.
  const oldRow = find(old, "tabs-row")?.node;
  let toggles = (oldRow?.children ?? []).filter((c) => c.id !== "tabs" && !known.has(c.id)).map(clone);
  // Panels: for each button's mod, the node holding that mod's (non-toggle) block, climbed up to
  // the child of a node that the new main also has.
  const panels = [];
  for (const t of toggles) {
    const mod = t.content?.mod;
    let block = null;
    walk(old, (n) => { if (!block && n.content?.mod === mod && n.content?.props?.role !== "toggle" && n.id) block = n; });
    if (!block) continue;
    let id = block.id;
    for (;;) {
      const up = find(old, id)?.parent;
      if (!up || known.has(up.id) || up.id === "tabs-row") break;
      id = up.id;
    }
    const top = find(old, id).node;
    if (!known.has(top.id) && !panels.some((p) => p.id === top.id)) panels.push(clone(top));
  }
  if (!toggles.length) { toggles = [clone(MEMORY_TOGGLE)]; panels.push(clone(MEMORY_PANEL)); }

  // The tab bar becomes a row: Herdr's tabs, then the buttons.
  const t = tabs.node, px = t.size?.px ?? 42;
  const row = { id: "tabs-row", type: "row", size: { px }, resizable: false, children: [t] };
  tabs.parent.children[tabs.parent.children.indexOf(t)] = row;
  t.size = { weight: 1 };
  row.children.push(...toggles);

  // Panels sit right after Herdr's own side panel (Files/Changes), sharing its surface;
  // without one, at the end of the work area.
  const side = find(out, "panel");
  const host = side?.parent ?? body.node;
  const at = side ? host.children.indexOf(side.node) + 1 : host.children.length;
  host.children.splice(at, 0, ...panels);

  out.cloned_from = { name: "main", version };
  if (old.preview) out.preview = old.preview;
  return out;
}

let started = false;
export async function followMain() {
  if (started) return;
  started = true;
  const { readTextFile, writeTextFile, appHome, updates, checking, notify } = herdr;
  if (![readTextFile, writeTextFile, appHome, updates].every((f) => typeof f === "function")) return;
  if (typeof checking === "function" && checking()) return;
  try {
    const version = updates()?.app?.version;
    if (!version) return;
    const dir = `${appHome()}/layouts`;
    const oldText = await readTextFile(`${dir}/loci.json`);
    if (!oldText) return;
    const old = JSON.parse(oldText);
    if (old.cloned_from?.name !== "main" || old.cloned_from?.version === version) return;
    const mainText = await readTextFile(`${dir}/main.json`);
    if (!mainText) return;
    const next = rebuild(JSON.parse(mainText), old, version);
    if (!next) return;
    const backup = `.loci.json.bak-${old.cloned_from?.version ?? "old"}`;
    try { await writeTextFile(`${dir}/${backup}`, oldText, null); } catch { /* already kept */ }
    await writeTextFile(`${dir}/loci.json`, JSON.stringify(next, null, 2) + "\n", oldText);
    notify?.({ title: `Loci now follows Herdr ${version}`,
      body: `Rebuilt the loci layout from Herdr's main. The previous one is layouts/${backup}.`, level: "info" });
  } catch (e) {
    notify?.({ title: "Loci couldn't follow Herdr's update", body: String(e?.message ?? e), level: "warning" });
  }
}
