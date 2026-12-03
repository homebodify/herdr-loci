// Keep the `loci` layout = Herdr's current `main` + Loci's own parts.
//
// Herdr never updates a cloned layout ("Clones are yours and never updated"), so after a Herdr
// update `loci` would keep the old window: old sidebar, old tab bar, old pane look. Loci owns only
// the parts listed in PARTS below; everything else is Herdr's. On start the tab-bar button
// rebuilds `loci` from the current `layouts/main.json` when
//   - the Herdr version differs from the one `loci` was cloned from, or
//   - PARTS changed since the last build (so a new Loci release can move or add its parts).
// Each part keeps the node the old layout has (sizes, props such as `on`/`pinned`); a missing
// one comes from PARTS. Other mods' buttons beside the tabs (e.g. skillshare) and their panels
// are carried over unchanged too. Saved clicks live apart (layouts/.state) and stay.
// The previous file is kept as layouts/.loci.json.bak-<version>. If `main` lacks what Loci hooks
// into, `loci` stays as it is and a notice says so, once per Herdr version.
//
// To change where Loci sits in the window, change PARTS (and bump nothing else): the next start
// rebuilds every installed `loci` the same way.
import * as herdr from "herdr";

// Loci's parts. `where`: "tab-bar" = in the row beside Herdr's `tabs` block, after it;
// "beside-side-panel" = right after Herdr's own side panel (`panel`, Files/Changes; inside the
// rounded `sheet` in Herdr 0.1.20), or at the end of `work-body` when there is none.
export const PARTS = [
  { where: "tab-bar", node: { id: "letta-memory-toggle", type: "block", size: { px: 96 },
    content: { mod: "letta-memory", props: { role: "toggle" } } } },
  { where: "beside-side-panel", node: { id: "letta-memory-panel", type: "column", hidden: true, size: { px: 1000 }, min: 340, max: 1700,
    children: [{ id: "letta-memory", type: "block", content: { mod: "letta-memory", props: { on: null, pinned: [] } } }] } },
];
// Changes whenever PARTS' ids or places change (not sizes or props: those are the user's).
export const PARTS_SIGNATURE = PARTS.map((p) => `${p.where}:${p.node.id}`).join(",");

const STAMP = "lettaMemory.lociParts.v1";      // PARTS_SIGNATURE of the last build
const FAILED = "lettaMemory.lociFollowFailed.v1"; // Herdr version a failure was already shown for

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
const ownIds = () => { const s = new Set(); for (const p of PARTS) walk(p.node, (n) => n.id && s.add(n.id)); return s; };

// main: Herdr's current main layout; old: the current loci layout (or null). Returns
// { layout } or { error } when main lacks what Loci hooks into.
export function rebuild(main, old, version) {
  const out = clone(main);
  const tabs = find(out, "tabs"), body = find(out, "work-body");
  if (!tabs?.parent) return { error: "Herdr's main layout has no 'tabs' block" };
  if (!body) return { error: "Herdr's main layout has no 'work-body' row" };
  const known = ids(out), own = ownIds();

  // Loci's parts, as the old layout has them when it does.
  const mine = PARTS.map((p) => ({ where: p.where, node: clone(find(old, p.node.id)?.node ?? p.node) }));

  // Other mods' buttons beside the tabs, and for each the node holding that mod's panel block,
  // climbed up to the child of a node the new main also has.
  const oldRow = old && find(old, "tabs-row")?.node;
  const foreign = (oldRow?.children ?? []).filter((c) => c.id !== "tabs" && !known.has(c.id) && !own.has(c.id)).map(clone);
  const foreignPanels = [];
  for (const t of foreign) {
    const mod = t.content?.mod;
    let block = null;
    walk(old, (n) => { if (!block && n.id && n.content?.mod === mod && n.content?.props?.role !== "toggle") block = n; });
    if (!block) continue;
    let id = block.id;
    for (;;) {
      const up = find(old, id)?.parent;
      if (!up || known.has(up.id) || up.id === "tabs-row") break;
      id = up.id;
    }
    if (!known.has(id) && !own.has(id) && !foreignPanels.some((p) => p.id === id)) foreignPanels.push(clone(find(old, id).node));
  }

  // The tab bar becomes a row: Herdr's tabs, then Loci's buttons, then the others.
  const t = tabs.node, px = t.size?.px ?? 42;
  const row = { id: "tabs-row", type: "row", size: { px }, resizable: false, children: [t] };
  tabs.parent.children[tabs.parent.children.indexOf(t)] = row;
  t.size = { weight: 1 };
  row.children.push(...mine.filter((p) => p.where === "tab-bar").map((p) => p.node), ...foreign);

  // Panels: Loci's, then the others, right after Herdr's own side panel.
  const side = find(out, "panel");
  const host = side?.parent ?? body.node;
  const at = side ? host.children.indexOf(side.node) + 1 : host.children.length;
  host.children.splice(at, 0, ...mine.filter((p) => p.where === "beside-side-panel").map((p) => p.node), ...foreignPanels);

  out.cloned_from = { name: "main", version };
  out.preview = old?.preview ?? "layouts/loci.png";
  return { layout: out };
}

let started = false;
export async function followMain() {
  if (started) return;
  started = true;
  const { readTextFile, writeTextFile, appHome, updates, checking, notify, shared, setShared } = herdr;
  if (![readTextFile, writeTextFile, appHome, updates, shared, setShared].every((f) => typeof f === "function")) return;
  if (typeof checking === "function" && checking()) return;
  let version = null;
  try {
    version = updates()?.app?.version;
    if (!version) return;
    const dir = `${appHome()}/layouts`;
    const oldText = await readTextFile(`${dir}/loci.json`);
    if (!oldText) return;
    const old = JSON.parse(oldText);
    if (old.cloned_from?.name !== "main") return; // not a main clone: someone else's layout, leave it
    const stamp = shared(STAMP);
    if (stamp == null && old.cloned_from?.version === version) { setShared(STAMP, PARTS_SIGNATURE); return; } // first run: as installed
    const herdrChanged = old.cloned_from?.version !== version, partsChanged = stamp !== PARTS_SIGNATURE;
    if (!herdrChanged && !partsChanged) return;
    const mainText = await readTextFile(`${dir}/main.json`);
    if (!mainText) throw new Error("layouts/main.json is missing");
    const { layout, error } = rebuild(JSON.parse(mainText), old, version);
    if (error) throw new Error(error);
    const backup = `.loci.json.bak-${old.cloned_from?.version ?? "old"}${herdrChanged ? "" : "-parts"}`;
    try { await writeTextFile(`${dir}/${backup}`, oldText, null); } catch { /* the first backup stays */ }
    await writeTextFile(`${dir}/loci.json`, JSON.stringify(layout, null, 2) + "\n", oldText);
    setShared(STAMP, PARTS_SIGNATURE);
    setShared(FAILED, null);
    notify?.(herdrChanged
      ? { title: `Loci now follows Herdr ${version}`, body: `The window around the Memory panel is Herdr ${version}'s again. The previous layout is layouts/${backup}.`, level: "info" }
      : { title: "Loci's layout was updated", body: `The Memory button and panel moved to their new places. The previous layout is layouts/${backup}.`, level: "info" });
  } catch (e) {
    if (shared?.(FAILED) === version) return; // already told for this version
    setShared?.(FAILED, version);
    notify?.({ title: `Loci couldn't follow Herdr ${version ?? ""}`.trim(),
      body: `The loci layout keeps its previous look; the Memory panel still works. (${String(e?.message ?? e)})`, level: "warning" });
  }
}
