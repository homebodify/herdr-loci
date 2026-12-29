// Letta memory beside your agents, after chat.letta.com's memory page: pick an agent, see its
// memory as a graph or a file list, and its recent memory changes (a heatmap, the commit list and
// each commit's diff). Read-only. Data comes from `letta-memview` on the machine that holds the
// agents (props.on), through exec's `on`, so a window on another computer shows the same memory.
// Roles (props.role): the panel (default); "toggle", the tab-bar button that shows or hides the
// layout's "letta-memory-panel" node. follow-main.js rebuilds the loci layout from Herdr's main
// after a Herdr update.
import { View, div, svg, PathBuilder, uniform_list } from "gpui-kit";
import { createSim, step, collide, pin, ALPHA_MIN } from "./force.js";
import { followMain } from "./follow-main.js";
import { VERSION } from "./version.js";
import { checkLatest, compare, helperTooOld, isDevInstall, update, updateHelper, undo, RECORD } from "./update.js";
import { v_flex, h_flex, TextView, Scrollbar, InputState, Input } from "gpui-base";
import { exec, run, machines, shared, setShared, theme, settings, layout, nextCommand, notify, props as blockProps } from "herdr";

const PANEL = "letta-memory-panel";
const PICKED = "lettaMemory.agent.v1";
const PATHS = 'PATH="$HOME/.local/bin:$PATH"; export PATH';
const WIDE = 960;     // panel width at which graph/files and the changes sit side by side; narrower, they stack
const TWO_COL = 520;  // width at which the changes card shows its timeline and the chosen diff side by side
const WEEKS = 26;
const HEAT = "#f97316"; // the heatmap's orange, the same in every theme
// Graph dots in the same warm family: core files orange, skills amber, external files warm white.
const NODE = { core: "#f97316", skill: "#f5b84a", external: "#e6ddd1" };
const HIDDEN = /^(\.letta\/|\.gitignore$|.*\.DS_Store$)/;
const isText = (path) => /\.(md|txt|json|ts|js|mjs|py|sh|ya?ml|toml)$/i.test(path) || !/\.[^/]+$/.test(path);

function S() {
  const b = Number(settings().ui_font_size) || 13;
  return { title: b + 1, body: b + 0.5, secondary: b - 0.5, label: b - 1, tiny: Math.max(8, b - 5) };
}
const mono = () => settings().font_family || "Menlo";
const icon = (name, size, color) => svg(`mods/letta-memory/icons/${name}.svg`).size(size).flex_none().text_color(color);
const stop = (_e, cx) => cx.stop_propagation();
const later = (cx, fn) => cx.spawn(async (cx) => { await cx.sleep(0); return fn(cx); });
const alpha = (c, a) => (/^#[0-9a-f]{6}$/i.test(c) ? c + Math.round(a * 255).toString(16).padStart(2, "0") : c);

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const f = find(child, id); if (f) return f; }
  return null;
}
// Herdr's own zoom (settings.zoom) scales what a mod draws, but sizes and pointer positions
// arrive unscaled: divide them by this to get the units left()/top() use.
const appZoom = () => Number(settings().zoom) || 1;
const panelWidth = () => Number(find(layout(), PANEL)?.size?.px) || 960;
// Where the agents live: the panel block's props.on names a machine connected to Herdr (`hc machine
// ls`); when it isn't connected (e.g. this window runs on that machine), or no name is set, this
// computer. props.pinned lists agent names shown first, under "Pinned".
const hostOn = () => { const on = blockProps()?.on; return on && machines().some((m) => m.name === on) ? on : null; };
const pinnedNames = () => (Array.isArray(blockProps()?.pinned) ? blockProps().pinned : []);

async function memview(args) {
  const r = await exec("sh", ["-c", `${PATHS}\nexec letta-memview "$@"`, "letta-memview", ...args], { on: hostOn(), timeout: 60000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || "letta-memview failed").trim().split("\n").pop());
  return r.stdout;
}

function splitFrontmatter(text) {
  if (!text.startsWith("---")) return { meta: {}, body: text };
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { meta: {}, body: text };
  const meta = {};
  for (const line of text.slice(3, end).split("\n")) {
    const m = line.match(/^(\w+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return { meta, body: text.slice(text.indexOf("\n", end + 1) + 1) };
}

const ago = (secs) => {
  if (!secs) return "";
  const d = Date.now() / 1000 - secs;
  if (d < 3600) return `${Math.max(1, Math.round(d / 60))} minutes ago`;
  if (d < 86400) return `${Math.round(d / 3600)} hours ago`;
  if (d < 86400 * 14) return `${Math.round(d / 86400)} days ago`;
  if (d < 86400 * 60) return `${Math.round(d / 86400 / 7)} weeks ago`;
  return `${Math.round(d / 86400 / 30)} months ago`;
};
const groupLabel = (g) => g.replace(/[-_]/g, " ").toUpperCase();

// ---- The tab-bar button ----

// The button copies the buttons of the tab bar it sits beside. Herdr's current main layout
// (0.1.21+) draws that bar with sheet-tabs: borderless Files and Changes buttons centred in the
// bottom 35 px (strip) of a 46 px bar. Older layouts use tabs: a centred 26 px button.
function toggleLook(root) {
  const row = (node) => (node?.children?.some((c) => c?.id === "letta-memory-toggle") ? node : (node?.children ?? []).reduce((found, c) => found ?? row(c), null));
  return row(root)?.children.some((c) => c?.content?.mod === "sheet-tabs")
    ? { strip: 35, pad: 12, h: 28, px: 9, gap: 6, rounded: 7, text: 12.5, icon: 14 }
    : { strip: 0, pad: 10, h: 26, px: 8, gap: 5, rounded: 6, text: 12, icon: 15 };
}

function toggle(side) {
  const t = theme(), root = layout(), node = find(root, PANEL), on = node && !node.hidden, look = toggleLook(root);
  // A dot when a newer Loci release waits (the panel checks; see update.js).
  const latest = shared("lettaMemory.update.v1")?.latest, waiting = !shared("lettaMemory.dev.v1") && latest && compare(latest, VERSION) > 0;
  const button = h_flex().id("toggle-letta-memory").h(look.h).px(look.px).gap(look.gap).flex_none().items_center().rounded(look.rounded)
    .text_size(look.text).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
    .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
    .on_click(() => run("layout.toggle", { id: PANEL }))
    .child(icon("mark", look.icon, on ? t.foreground : t.muted)).child("Memory")
    .children(waiting ? [div().size(6).rounded_full().bg(HEAT)] : []);
  const bar = h_flex().size_full().when(side === "left", (el) => el.pl(look.pad)).when(side !== "left", (el) => el.pr(look.strip ? 6 : look.pad)).bg(t.chrome);
  return look.strip
    ? bar.items_end().child(h_flex().h(look.strip).items_center().child(button))
    : bar.items_center().border_b(1).border_color(t.border).child(button);
}

// A row of text tabs with a line under the chosen one.
function tabs(t, id, options, value, onPick) {
  return h_flex().flex_none().gap(16).items_end().children(options.map(([k, label]) => {
    const on = k === value;
    return div().id(`${id}-${k}`).h(30).flex().items_center().border_b(2).border_color(on ? t.foreground : alpha(t.foreground, 0))
      .text_size(S().body).text_color(on ? t.foreground : t.muted).when(on, (el) => el.font_semibold()).cursor_pointer()
      .hover((s) => s.text_color(t.foreground)).on_mouse_down("left", stop).on_click((_e, cx) => onPick(k, cx)).child(label);
  }));
}

// A small switch of pills; the picked one sits raised.
function pills(t, id, options, value, onPick) {
  return h_flex().id(id).flex_none().p(2).gap(2).rounded(7).bg(t.chrome).border_1().border_color(t.border).children(options.map(([k, label, ic]) => {
    const on = k === value;
    return h_flex().id(`${id}-${k}`).h(24).px(8).gap(5).items_center().rounded(5).bg(on ? t.raised : t.chrome).text_size(S().label)
      .text_color(on ? t.foreground : t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_mouse_down("left", stop)
      .on_click((_e, cx) => onPick(k, cx)).children([ic ? icon(ic, 12, on ? t.foreground : t.muted) : null, div().child(label)].filter(Boolean));
  }));
}

// One line of a markdown diff, lightly highlighted like the web view: headings and list markers in
// the accent red, [link] and [[reference]] text in purple with dim brackets.
function markdownLine(t, text, removed) {
  const base = removed ? t.muted : alpha(t.foreground, 0.92), mark = t.ansi1, link = t.ansi5, dim = t.muted;
  if (!text) return div().child(" ");
  if (/^#{1,6} /.test(text)) return div().text_color(removed ? dim : mark).child(text);
  const parts = [];
  const m = text.match(/^(\s*(?:[-*+]|\d+\.) )/);
  const rest = m ? text.slice(m[1].length) : text;
  const re = /(\[\[)([^\]]+)(\]\])|(\[)([^\]\[]+)(\])(?!\()/g;
  let last = 0, r;
  while ((r = re.exec(rest))) {
    if (r.index > last) parts.push([rest.slice(last, r.index), base]);
    const [open, inner, close] = r[1] ? [r[1], r[2], r[3]] : [r[4], r[5], r[6]];
    parts.push([open, dim], [inner, removed ? dim : link], [close, dim]);
    last = r.index + r[0].length;
  }
  if (last < rest.length) parts.push([rest.slice(last), base]);
  // Plain text wraps inside one block; with links the pieces flow and each can still wrap.
  const body = parts.length === 1
    ? div().flex_1().min_w(0).text_color(parts[0][1]).child(parts[0][0])
    : h_flex().flex_1().min_w(0).flex_wrap().children(parts.map(([s, c]) => div().min_w(0).max_w_full().text_color(c).child(s)));
  if (!m) return body;
  // A list marker sits in its own column so the item's text wraps beside it.
  return h_flex().items_start().w_full().child(div().flex_none().text_color(removed ? dim : mark).child(m[1].replace(/ $/, "\u00a0"))).child(body);
}

const card = (t) => v_flex().min_h(0).min_w(0).rounded(10).border_1().border_color(t.border).bg(t.background).overflow_hidden();

export default class LettaMemory extends View {
  init(_props, cx) {
    this.role = blockProps()?.role ?? "panel";
    // The tab-bar button is always on screen, so it keeps the loci layout in step with Herdr's main.
    if (this.role === "toggle") { followMain(); return; }
    this.agents = []; this.subagents = []; this.showSubagents = false; this.agentId = shared(PICKED) ?? null; this.picking = false;
    this.data = new Map(); this.diffs = new Map();
    this.scope = "agent"; this.view = "graph"; this.fileTab = "core";
    this.file = null; this.doc = null; this.node = null; this.hover = null; this.commit = null; this.docs = new Map();
    // One search for the whole panel: it lights matching dots, filters Files and the changes.
    this.health = new Map(); // agent id -> { issues, limits, core_characters } | { error }
    this.query = ""; this.search = InputState.new({ placeholder: "Search memory" });
    this.search.on("change", (_e, cx) => { this.query = this.search.value(); cx.notify(); });
    this.day = null; this.heatTip = null; this.k = 1; this.ox = 0; this.oy = 0; this.userView = false; this.drag = null; this.gsize = null;
    this.loading = false; this.error = null; this.token = 0; this.wasHidden = true;
    const hidden = () => Boolean(find(layout(), PANEL)?.hidden);
    // The layout settles a few steps per frame while it still has energy, then the timer idles.
    // Settling runs every frame; afterwards the dots only drift, at half the rate.
    cx.timer.every(33, (cx) => {
      const d = this.current();
      if (!d?.sim || hidden() || this.picking || this.scope !== "agent" || this.view !== "graph" || this.file) return;
      const busy = d.sim.alpha > ALPHA_MIN || this.drag?.node;
      this.frame = (this.frame ?? 0) + 1;
      if (!busy && this.frame % 2) return;
      step(d.sim, busy ? 2 : 1, true);
      cx.notify();
    });
    cx.timer.every(60000, (cx) => { if (!hidden()) this.loadAgent(cx, this.agentId, false); });
    // Updates (update.js): a newer release, this install's kind, the helper's version, and the
    // result of an update that reloaded this panel.
    this.upd = { latest: null, notes: null, dev: false, open: false, busy: false, error: null, helper: undefined, helperNote: null };
    this.startUpdates(cx);
    cx.timer.every(15 * 60000, (cx) => { if (!hidden()) this.checkUpdate(cx, false); });
    cx.timer.every(500, (cx) => {
      const h = hidden(); if (this.wasHidden && !h) { this.retries = 0; this.loadAgents(cx); } this.wasHidden = h;
      // The agent list failed or came back empty: retry after 5, 10, 20 … s (at most every 2 min).
      if (!h && !this.loading && this.agents.length === 0 && this.errorAt
        && Date.now() - this.errorAt > Math.min(120000, 5000 * 2 ** Math.max(0, (this.retries ?? 1) - 1))) this.loadAgents(cx);
      // Health results arrive in the background; redraw once when a new one lands.
      if (this.healthAt && this.healthAt !== this.healthSeen) { this.healthSeen = this.healthAt; cx.notify(); }
    });
    // Commands for keys.json and scripted checks: letta-memory.<command>.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand(), i = this.agents.findIndex((a) => a.id === this.agentId), n = this.agents.length;
        const d = this.current();
        if ((c === "next-agent" || c === "prev-agent") && n) this.pick(this.agents[(i + (c === "next-agent" ? 1 : n - 1)) % n].id, cx);
        else if (c === "open-first" && d) { const f = d.tree.files.find((x) => x.path.endsWith(".md") && x.core); if (f) this.open(cx, f.path); }
        else if (c === "back") { this.file = null; this.doc = null; }
        else if (c === "graph" || c === "files" || c === "health") { this.view = c; this.file = null; }
        else if (c.startsWith("width:")) run("layout.resize", { id: PANEL, px: Number(c.slice(6)) });
        else if (c === "first-commit" && d?.history.commits[0]) this.pickCommit(cx, d.history.commits[0].hash);
        else if (c === "select-node" && d) this.selectNode(cx, [...d.sim.nodes].sort((a, b) => (d.sim.degree.get(b) ?? 0) - (d.sim.degree.get(a) ?? 0))[0]?.path ?? null);
        else if (c === "hover-node" && d) this.hover = [...d.sim.nodes].sort((a, b) => (d.sim.degree.get(b) ?? 0) - (d.sim.degree.get(a) ?? 0))[0]?.path ?? null;
        else if (c === "clear") { this.node = null; this.hover = null; }
        else if (c === "zoom-in" || c === "zoom-out") { const f = c === "zoom-in" ? 1.25 : 0.8; this.userView = true; this.k *= f; }
        else if (c === "fit") this.userView = false;
        else if (c === "picker") this.picking = !this.picking;
        else if (c.startsWith("search:")) { this.search.set_value(c.slice(7)); this.query = c.slice(7); }
        else if (c === "search-clear") { this.search.set_value(""); this.query = ""; }
        else if (c.startsWith("health-open:") && d) {
          const want = c.slice(12), hl = this.health.get(this.agentId);
          const i = (hl?.issues ?? []).filter((x) => x.path && d.sim.at.has(x.path)).find((x) => x.kind === want || x.path === want);
          if (i) this.selectNode(cx, i.path);
        }
        else if (c.startsWith("agent:")) { const a = [...this.agents, ...this.subagents].find((x) => x.name === c.slice(6)); if (a) this.pick(a.id, cx); }
        else if (c === "subagents") this.showSubagents = !this.showSubagents;
        else if ((c === "pick-day" || c === "hover-day") && d) {
          const [key, n] = Object.entries(d.history.counts).sort((a, b) => b[1] - a[1])[0] ?? [];
          if (c === "pick-day") this.day = this.day ? null : key ?? null;
          else this.heatTip = this.heatTip ? null : key ? { key, n, c: Math.max(0, WEEKS - 1 - Math.floor((Date.now() / 1000 - new Date(`${key}T12:00:00`).getTime() / 1000) / 604800)), r: new Date(`${key}T12:00:00`).getDay() } : null;
        }
        else if (c === "refresh") this.loadAgents(cx);
        else if (c === "check-update") this.checkUpdate(cx, true);
        else if (c === "update-open") this.upd.open = !this.upd.open;
        else if (c === "update-go") this.startUpdate(cx);
        else if (c === "undo-update") this.undoUpdate(cx);
        else if (c === "update-helper") this.fixHelper(cx);
        cx.notify();
      }
    });
  }

  // Paths whose name, path or description contain every word of the search, or null without one.
  matches(d) {
    const q = this.query.trim().toLowerCase();
    if (!q || !d) return null;
    const key = `${this.agentId}\u0000${q}\u0000${d.tree.files.length}`;
    if (this.matchKey === key) return this.matchSet;
    const words = q.split(/\s+/);
    const set = new Set();
    for (const f of d.tree.files) {
      const hay = `${f.path} ${f.description ?? ""}`.toLowerCase();
      if (words.every((w) => hay.includes(w))) set.add(f.path);
    }
    this.matchKey = key; this.matchSet = set;
    return set;
  }

  current() { const d = this.data.get(this.agentId); return d && !d.error ? d : null; }

  loadAgents(cx) {
    const token = ++this.token;
    this.loading = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const list = JSON.parse(await memview(["agents"]));
        if (token !== this.token) return;
        const PINNED = pinnedNames(), pin = (a) => { const i = PINNED.indexOf(a.name); return i < 0 ? PINNED.length : i; };
        // Letta Code's own subagents (role:subagent) are helpers of another agent: kept out of the
        // main list, in a folded section at the bottom so they can still be reviewed.
        this.subagents = list.filter((a) => a.subagent).sort((a, b) => (a.parent ?? "").localeCompare(b.parent ?? "") || a.name.localeCompare(b.name));
        this.agents = list.filter((a) => a.name !== a.id && !a.subagent).sort((a, b) => pin(a) - pin(b) || a.name.localeCompare(b.name) || a.kind.localeCompare(b.kind));
        if (![...this.agents, ...this.subagents].some((a) => a.id === this.agentId)) this.agentId = this.agents[0]?.id ?? null;
        this.loading = false; this.error = null;
        if (!list.length) { this.errorAt = Date.now(); this.retries = (this.retries ?? 0) + 1; } else this.retries = 0;
        cx.notify();
        this.loadAgent(cx, this.agentId, true);
        // Warm the pinned agents so switching to them is instant.
        cx.spawn(async (cx) => {
          for (const a of this.agents.filter((x) => pinnedNames().includes(x.name) && !this.data.has(x.id)).concat(pinnedNames().length ? [] : this.agents.slice(0, 3))) await this.fetchAgent(a.id);
          cx.notify();
        });
      } catch (e) {
        if (token !== this.token) return;
        // E.g. Letta restarting while the panel opened. Keep the picked agent's memory on screen
        // and try the list again (the 500 ms timer below), instead of staying on "No agent".
        this.loading = false; this.error = String(e.message ?? e); this.errorAt = Date.now(); this.retries = (this.retries ?? 0) + 1; cx.notify();
      }
    });
  }

  async fetchAgent(id) {
    try {
      const d = JSON.parse(await memview(["overview", id]));
      memview(["health", id]).then((out) => { this.health.set(id, JSON.parse(out)); this.healthAt = Date.now(); })
        .catch((e) => { this.health.set(id, { error: String(e.message ?? e) }); this.healthAt = Date.now(); });
      // Keep a settled layout across refreshes: same files keep their places, only new ones move in.
      const old = this.data.get(id)?.sim;
      d.sim = createSim(d.graph);
      if (old) {
        // Only where the dot's box hasn't moved; otherwise it starts fresh inside its new box.
        for (const a of d.sim.nodes) { const o = old.at.get(a.path); if (o && o.box.x === a.box.x && o.box.y === a.box.y && o.box.w === a.box.w) { a.x = o.x; a.y = o.y; } }
        d.sim.alpha = d.sim.nodes.every((a) => old.at.has(a.path)) ? Math.min(old.alpha, 0.1) : 0.3;
        collide(d.sim);
      }
      this.data.set(id, d);
    } catch (e) {
      if (!this.data.get(id) || this.data.get(id).error) this.data.set(id, { error: String(e.message ?? e) });
    }
  }

  loadAgent(cx, id, showLoading) {
    if (!id) return;
    if (showLoading && !this.data.has(id)) { this.loading = true; cx.notify(); }
    cx.spawn(async (cx) => {
      await this.fetchAgent(id);
      if (this.agentId !== id) return;
      this.loading = false; cx.notify();
    });
  }

  open(cx, path) {
    const id = this.agentId;
    this.file = path; this.doc = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const text = await memview(["read", id, path]);
        if (this.file !== path || this.agentId !== id) return;
        this.doc = { path, text }; cx.notify();
      } catch (e) {
        if (this.file !== path) return;
        this.doc = { path, error: String(e.message ?? e) }; cx.notify();
      }
    });
  }

  pickCommit(cx, hash) {
    const id = this.agentId, key = `${id}:${hash}`;
    this.commit = hash; cx.notify();
    if (this.diffs.has(key)) return;
    cx.spawn(async (cx) => {
      try { this.diffs.set(key, JSON.parse(await memview(["diff", id, hash]))); }
      catch (e) { this.diffs.set(key, { error: String(e.message ?? e) }); }
      cx.notify();
    });
  }

  pick(id, cx) {
    this.picking = false;
    if (id === this.agentId) return cx.notify();
    this.agentId = id; setShared(PICKED, id);
    this.file = null; this.doc = null; this.node = null; this.hover = null; this.commit = null; this.userView = false; this.drag = null; this.day = null; this.heatTip = null;
    cx.notify();
    this.loadAgent(cx, id, true);
  }

  // ---- Updates ----

  startUpdates(cx) {
    cx.spawn(async (cx) => {
      // An update or undo that reloaded this panel: say how it went, once.
      const rec = shared(RECORD);
      if (rec?.to) {
        if (String(rec.to) === VERSION) {
          setShared(RECORD, null);
          notify(rec.undo
            ? { title: `Back to Loci v${VERSION}`, body: "The update was undone.", level: "info" }
            : { title: `Updated Loci to v${VERSION}`, body: [`Click this notice to undo. Your previous files are in mods/letta-memory/.bak-update-${rec.from}.`, rec.helper].filter(Boolean).join(" "),
                level: rec.helper ? "warning" : "success", action: { name: "letta-memory.undo-update" } });
          if (!rec.undo) setShared("lettaMemory.undoFrom.v1", rec.from);
        } else if (Date.now() - (rec.at ?? 0) > 5 * 60000) setShared(RECORD, null); // never finished
      }
      this.upd.dev = await isDevInstall();
      setShared("lettaMemory.dev.v1", this.upd.dev);
      try { const v = (await memview(["version"])).trim(); this.upd.helper = /^\d+\.\d+\.\d+$/.test(v) ? v : null; } catch { this.upd.helper = null; }
      cx.notify();
      await this.checkUpdate(cx, false);
    });
  }

  async checkUpdate(cx, force) {
    if (this.upd.dev && !force) return;
    try {
      const r = await checkLatest(force);
      this.upd.latest = r.latest; this.upd.notes = r.notes;
    } catch { /* offline: try again later */ }
    cx.notify();
  }

  newer() { return this.upd.latest && compare(this.upd.latest, VERSION) > 0 ? this.upd.latest : null; }

  startUpdate(cx) {
    const tag = this.newer();
    if (!tag || this.upd.busy) return;
    this.upd.busy = true; this.upd.error = null; cx.notify();
    cx.spawn(async (cx) => {
      // On success the new files reload this panel and this task ends; the new build reports.
      try { await update(tag, hostOn()); }
      catch (e) { this.upd.busy = false; this.upd.error = String(e?.message ?? e); cx.notify(); }
    });
  }

  undoUpdate(cx) {
    const from = shared("lettaMemory.undoFrom.v1");
    if (!from) { notify({ title: "Nothing to undo", body: "No Loci update was installed from this panel.", level: "info" }); return; }
    cx.spawn(async () => {
      try { await undo(from); }
      catch (e) { notify({ title: "Couldn't undo the update", body: String(e?.message ?? e), level: "warning" }); }
    });
  }

  fixHelper(cx) {
    if (this.upd.busy) return;
    this.upd.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const out = await updateHelper(hostOn());
        if (out.startsWith("source ")) notify({ title: "The helper is a source install", body: `Update it with git pull: ${out.slice(7)}`, level: "info" });
        else notify({ title: "Helper updated", body: out.replace(/^updated /, "letta-memview "), level: "success" });
        this.upd.helper = (await memview(["version"])).trim();
      } catch (e) { notify({ title: "Couldn't update the helper", body: String(e?.message ?? e), level: "warning" }); }
      this.upd.busy = false; cx.notify();
    });
  }

  // The header's update buttons: a newer release, or a helper too old for this panel.
  updateButtons(t) {
    const pill = (id, label, color, onClick) => h_flex().id(id).h(24).px(9).gap(5).flex_none().items_center().rounded(12).border_1()
      .border_color(alpha(color, 0.55)).bg(alpha(color, 0.08)).text_size(S().label).text_color(color).cursor_pointer()
      .hover((s) => s.bg(alpha(color, 0.16))).on_mouse_down("left", stop).on_click(onClick).child(label);
    const out = [], tag = this.newer();
    if (tag && !this.upd.dev) out.push(pill("lm-update", `Update to ${tag}`, HEAT, (_e, cx) => { this.upd.open = !this.upd.open; cx.notify(); }));
    else if (!this.upd.dev && this.upd.helper !== undefined && helperTooOld(this.upd.helper))
      out.push(pill("lm-helper", this.upd.busy ? "Updating helper…" : "Update helper", t.ansi3 ?? HEAT, (_e, cx) => this.fixHelper(cx)));
    return out;
  }

  // A card under the header: what the update brings, where the old files go, Update / Not now.
  updateCard(t) {
    const tag = this.newer();
    if (!this.upd.open || !tag) return null;
    // Release notes: a wrapped line (indented) joins the line above it; at most 10 lines.
    const notes = String(this.upd.notes ?? "").split("\n").reduce((out, l) => {
      if (/^\s+\S/.test(l) && out.length) out[out.length - 1] += " " + l.trim(); else if (l.trim()) out.push(l.trim());
      return out;
    }, []).slice(0, 10);
    const button = (id, label, primary, onClick) => h_flex().id(id).h(28).px(12).flex_none().items_center().rounded(7).border_1()
      .border_color(primary ? HEAT : t.border).bg(primary ? HEAT : t.background).text_size(S().secondary)
      .text_color(primary ? "#ffffff" : t.foreground).cursor_pointer().hover((s) => s.opacity(0.9)).on_mouse_down("left", stop).on_click(onClick).child(label);
    return v_flex().absolute().top(42).right(10).w(380).p(14).gap(10).rounded(10).border_1().border_color(t.input ?? t.border)
      .bg(t.popover ?? t.chrome).shadow_lg()
      .on_mouse_down_out((_e, cx) => { if (!this.upd.busy) { this.upd.open = false; cx.notify(); } })
      .child(div().font_semibold().child(`Update Loci to ${tag}`))
      .child(div().text_size(S().label).text_color(t.muted).child(`You have v${VERSION}.`))
      .children(notes.length ? [v_flex().gap(2).text_size(S().secondary).text_color(alpha(t.foreground, 0.85)).children(notes.map((l) => div().child(l)))] : [])
      .child(div().text_size(S().label).text_color(t.muted)
        .child(`Your current files are kept in mods/letta-memory/.bak-update-${VERSION}, so you can undo it. The helper on ${hostOn() ?? "this machine"} is updated too.`))
      .children(this.upd.error ? [div().text_size(S().label).text_color(t.ansi1).child(this.upd.error)] : [])
      .child(h_flex().gap(8).justify_end()
        .child(button("lm-update-later", "Not now", false, (_e, cx) => { this.upd.open = false; cx.notify(); }))
        .child(button("lm-update-go", this.upd.busy ? "Updating…" : "Update", true, (_e, cx) => this.startUpdate(cx))));
  }

  render(cx) {
    if (this.role === "toggle") return toggle(blockProps()?.side);
    const t = theme(), agent = [...this.agents, ...this.subagents].find((a) => a.id === this.agentId), wide = panelWidth() >= WIDE;
    // The agent picker is a dropdown over the panel, so the view under it stays put.
    const root = v_flex().relative().size_full().min_h(0).bg(t.canvas ?? t.background).text_size(S().body).text_color(t.foreground)
      .child(this.header(t, agent, wide, cx));
    return root.child(this.content(t, agent, wide)).children(this.picking ? [this.agentMenu(t)] : []).children([this.updateCard(t)].filter(Boolean));
  }

  content(t, agent, wide) {
    if (this.scope === "shared") return card(t).flex_1().mx(8).mb(8).child(this.sharedView(t, agent));
    const d = this.data.get(this.agentId);
    if (!d || d.error) return card(t).flex_1().mx(8).mb(8).child(this.status(t, d));
    const left = this.file ? this.reader(t) : this.view === "graph" ? this.graphView(t, d, wide) : this.view === "health" ? this.healthView(t, d) : this.filesView(t, d);
    // A file chosen in the graph or the Files list opens in the right card, in place of the changes.
    const nodeOpen = this.node && d.sim.at.has(this.node);
    if (wide) return h_flex().flex_1().min_h(0).px(8).pb(8).gap(8)
      .child(card(t).flex_1().h_full().child(left))
      .child(card(t).flex_1().h_full().child(nodeOpen ? this.nodePane(t, d) : this.changesView(t, d, wide)));
    // Narrow: one screen, graph or files on top and the changes (or the chosen file) below, so a
    // pick above shows its result right underneath.
    return v_flex().flex_1().min_h(0).px(8).pb(8).gap(8)
      // 40 / 60: the graph needs less height than the heatmap, timeline and diff below it.
      .child(card(t).flex_basis(0).flex_grow(2).min_h(0).w_full().child(left))
      .child(card(t).flex_basis(0).flex_grow(3).min_h(0).w_full().child(nodeOpen ? this.nodePane(t, d) : this.changesView(t, d, wide)));
  }

  header(t, agent, wide, cx) {
    const iconButton = (id, name, onClick) => h_flex().id(id).size(26).flex_none().justify_center().items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click(onClick).child(icon(name, 14, t.muted));
    // Without the list (still loading, or it failed) show the picked agent's short id, not "No agent".
    const name = agent?.name ?? (this.loading ? "Loading…" : this.agentId ? this.agentId.replace(/^agent-(local-)?/, "").slice(0, 8) + "…" : "No agent");
    const hl = this.health.get(this.agentId), worth = hl?.issues?.filter((i) => i.severity !== "low").length ?? 0;
    const views = [["graph", "Graph", "graph"], ["files", "Files", "files"], ["health", worth ? `Health ${worth}` : "Health", "alert"]];
    const value = this.view;
    return v_flex().flex_none().px(10).pt(8).pb(8).gap(6)
      .child(h_flex().h(30).gap(8).items_center()
        .child(icon("mark", 16, t.foreground))
        .child(h_flex().id("lm-agent").h(28).pl(10).pr(6).gap(6).items_center().rounded(7).border_1().border_color(t.border)
          .bg(this.picking ? t.selected : t.background).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_mouse_down("left", stop).on_click((_e, cx) => {
            if (!this.picking && Date.now() - (this.menuClosedAt ?? 0) < 250) return; // the press that just closed it
            this.picking = !this.picking; cx.notify();
          })
          .child(div().max_w(220).truncate().font_medium().child(name))
          .children([agent ? div().text_size(S().label).text_color(t.muted).child(agent.kind) : null].filter(Boolean))
          .child(icon(this.picking ? "chevron-down" : "chevron-right", 13, t.muted)))
        .child(h_flex().h(20).px(8).items_center().rounded(10).bg(t.selected).text_size(S().label).text_color(t.muted).child(hostOn() ?? "this machine"))
        .child(div().flex_1())
        .children(this.updateButtons(t))
        .child(this.searchBox(t))
        .child(iconButton("lm-refresh", "refresh", (_e, cx) => { this.data.delete(this.agentId); this.loadAgents(cx); }))
        .child(iconButton("lm-close", "close", () => run("layout.hide", { id: PANEL }))))
      .child(h_flex().gap(8).items_end().border_b(1).border_color(t.border)
        .child(tabs(t, "lm-scope", [["agent", `${agent?.name ?? "Agent"}'s memory`], ["shared", "Shared memory"]], this.scope,
          (k, cx) => { this.scope = k; this.picking = false; cx.notify(); }))
        .child(div().flex_1())
        .children([this.scope === "agent" ? div().pb(4).child(pills(t, "lm-view", views, value, (k, cx) => {
          this.view = k; this.file = null;
          cx.notify();
        })) : null].filter(Boolean)));
  }

  searchBox(t) {
    const m = this.matches(this.current());
    return h_flex().w(260).flex_shrink(1).min_w(140).h(28).pl(9).pr(4).gap(6).items_center().rounded(7).border_1()
      .border_color(m ? alpha(HEAT, 0.6) : t.border).bg(t.background)
      .child(icon("search", 13, m ? HEAT : t.muted))
      .child(Input.new(this.search).flex_1().min_w(0).h_full().text_size(S().secondary).text_color(t.foreground))
      .children(m ? [
        div().flex_none().text_size(S().label).text_color(m.size ? t.muted : t.ansi1).child(`${m.size} file${m.size === 1 ? "" : "s"}`),
        h_flex().id("lm-search-clear").size(20).flex_none().justify_center().items_center().rounded_full().cursor_pointer().hover((s) => s.bg(t.hover))
          .on_mouse_down("left", stop).on_click((_e, cx) => { this.search.set_value(""); this.query = ""; cx.notify(); }).child(icon("close", 11, t.muted)),
      ] : []);
  }

  status(t, d) {
    if (d?.error) return v_flex().p(16).gap(8).child(div().text_color(t.ansi1).child("Couldn't read memory"))
      .child(div().text_size(S().secondary).text_color(t.muted).font_family(mono()).child(d.error));
    return v_flex().p(16).child(div().text_color(t.muted).loop("opacity", { from: 0.4, to: 1, period: 1200 }).child("Reading memory…"));
  }

  agentMenu(t) {
    const row = (a) => {
      const on = a.id === this.agentId;
      return h_flex().id(`lm-a-${a.id}`).h(32).mx(8).px(10).gap(8).items_center().rounded(6).cursor_pointer()
        .bg(on ? t.selected : alpha(t.foreground, 0)).hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.pick(a.id, cx))
        .child(div().flex_1().min_w(0).truncate().when(on, (el) => el.font_semibold()).child(a.name))
        .child(div().flex_none().text_size(S().label).text_color(t.muted).child(a.kind));
    };
    const PINNED = pinnedNames(), pinned = this.agents.filter((a) => PINNED.includes(a.name)), rest = this.agents.filter((a) => !PINNED.includes(a.name));
    const label = (text) => div().px(18).pt(8).pb(4).text_size(S().label).font_semibold().text_color(t.muted).child(text);
    const subs = this.subagents, open = this.showSubagents;
    const subRow = (a) => {
      const on = a.id === this.agentId;
      return h_flex().id(`lm-s-${a.id}`).min_h(40).mx(8).pl(22).pr(10).py(4).gap(8).items_center().rounded(6).cursor_pointer()
        .bg(on ? t.selected : alpha(t.foreground, 0)).hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.pick(a.id, cx))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().truncate().text_color(alpha(t.foreground, 0.85)).when(on, (el) => el.font_semibold()).child(a.name))
          .child(div().truncate().text_size(S().label).text_color(t.muted).child(`${a.parent ?? "unknown"}'s helper · memory changed ${ago(a.updated)}`)));
    };
    const subHead = subs.length ? h_flex().id("lm-subagents").mx(8).mt(8).px(10).h(30).gap(6).items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click((_e, cx) => { this.showSubagents = !open; cx.notify(); })
      .child(icon(open ? "chevron-down" : "chevron-right", 12, t.muted))
      .child(div().flex_1().text_size(S().label).font_semibold().text_color(t.muted).child(`SUBAGENTS (${subs.length})`))
      .child(div().text_size(S().label).text_color(t.muted).child("hidden helpers")) : null;
    // A dropdown under the picker button: fixed width, capped height, scrolls inside. A press
    // anywhere else closes it.
    return v_flex().absolute().top(42).left(10).w(320).max_h(460).rounded(10).border_1().border_color(t.input ?? t.border)
      .bg(t.popover ?? t.chrome).shadow_lg().overflow_hidden()
      .on_mouse_down_out((_e, cx) => { this.picking = false; this.menuClosedAt = Date.now(); cx.notify(); })
      .child(div().id("lm-agents").max_h(458).overflow_y_scrollbar()
        .child(v_flex().py(6).children(pinned.length ? [label("PINNED"), ...pinned.map(row), label("OTHER AGENTS")] : [label("AGENTS")]).children(rest.map(row))
          .children([subHead].filter(Boolean)).children(open ? subs.map(subRow) : [])));
  }

  sharedView(t, agent) {
    return v_flex().flex_1().justify_center().items_center().gap(6).p(24)
      .child(div().font_semibold().child("No shared memory yet"))
      .child(div().text_size(S().secondary).text_color(t.muted).child(`${agent?.name ?? "This agent"} has no shared memory attached on ${hostOn() ?? "this machine"}.`));
  }

  // ---- Graph ----
  // The graph's camera: screen = world * k + (ox, oy). Until the person zooms or pans, it keeps
  // fitting the whole graph into the box while the layout settles.
  camera(sim) {
    const g = this.gsize ?? { width: 600, height: 600 };
    if (!this.userView) {
      const b = sim.bounds, w = b.x1 - b.x0 + 40, h = b.y1 - b.y0 + 40;
      this.k = Math.max(0.2, Math.min(3, Math.min(g.width / w, g.height / h)));
      this.ox = g.width / 2 - ((b.x0 + b.x1) / 2) * this.k;
      this.oy = g.height / 2 - ((b.y0 + b.y1) / 2) * this.k;
    }
    return { k: this.k, ox: this.ox, oy: this.oy };
  }

  hit(sim, lx, ly) {
    const { k, ox, oy } = this.camera(sim);
    let best = null, bestD = Infinity;
    for (const a of sim.nodes) {
      const dx = a.x * k + ox - lx, dy = a.y * k + oy - ly, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= Math.max(5, a.r * k) + 3 && d < bestD) { best = a; bestD = d; }
    }
    return best;
  }

  graphView(t, d, wide) {
    const sim = d.sim, colors = NODE;
    const { k, ox, oy } = this.camera(sim);
    const X = (a) => a.x * k + ox, Y = (a) => a.y * k + oy;
    const focus = this.hover ?? this.node, found = this.matches(d), flags = this.flags();
    const near = focus ? sim.neighbours.get(focus) ?? new Set([focus]) : null;
    const g = this.gsize ?? { width: 600, height: 600 };
    const lines = (links, color, width) => {
      if (!links.length) return null;
      let pb = PathBuilder.stroke(width);
      for (const { s, t: q } of links) pb = pb.move_to(X(s), Y(s)).line_to(X(q), Y(q));
      return globalThis.window.paint_path(pb.build(), color).absolute().top(0).left(0).size_full();
    };
    const touching = (l) => focus && (l.s.path === focus || l.t.path === focus);
    const dimLinks = sim.links.filter((l) => !touching(l)), litLinks = focus ? sim.links.filter(touching) : [];
    const dots = sim.nodes.map((a) => {
      const r = Math.max(2.5, a.r * k), on = a.path === this.node, hov = a.path === this.hover;
      const lit = (!found || found.has(a.path)) && (!near || near.has(a.path));
      return div().absolute().left(X(a) - r).top(Y(a) - r).w(2 * r).h(2 * r).rounded_full()
        .bg(colors[a.kind] ?? t.foreground).opacity(lit ? (a.kind === "external" && !near && !found ? 0.82 : 1) : 0.3)
        .when(on || hov, (el) => el.border_2().border_color(on ? "#fdba74" : t.foreground))
        .when(!on && !hov && flags.has(a.path), (el) => el.border_1().border_color(flags.get(a.path) === "high" ? t.ansi1 : "#facc15"));
    });
    const boxLit = (b) => sim.members.get(b).some((a) => (!found || found.has(a.path)) && (!near || near.has(a.path)));
    const boxes = sim.boxes.map((b) => div().absolute().left(b.x * k + ox).top(b.y * k + oy).w(b.w * k).h(b.h * k).rounded(Math.max(3, 6 * k))
      .border_1().border_color(alpha(t.foreground, boxLit(b) ? 0.14 : 0.09)).bg(alpha(t.foreground, 0.015)));
    const labels = sim.boxes.map((b) => div().absolute().left(b.x * k + ox).top(b.y * k + oy - 14).max_w(Math.max(70, b.slot * k + 10)).truncate()
      .text_size(S().tiny).text_color(t.muted).opacity(boxLit(b) ? 0.95 : 0.5).child(b.label));
    // The hovered file's name, in a small tag beside its dot.
    const h = this.hover ? sim.at.get(this.hover) : null;
    const tag = h ? h_flex().absolute().left(Math.min(X(h) + h.r * k + 6, g.width - 220)).top(Y(h) - 12).max_w(260).px(8).py(3).rounded(6)
      .bg(t.popover ?? t.chrome).border_1().border_color(t.border).text_size(S().label).text_color(t.foreground).child(div().truncate().child(h.path)) : null;
    const canvas = div().id("lm-graph-canvas").relative().flex_1().w_full().min_w(0).min_h(0).overflow_hidden()
      .when(Boolean(this.drag?.moved), (el) => el.cursor_grabbing()).when(!this.drag?.moved && Boolean(this.hover), (el) => el.cursor_pointer())
      .on_size_change((size, cx) => { const z = appZoom(); this.gsize = { width: size.width / z, height: size.height / z }; cx.notify(); })
      .on_scroll_wheel((e, cx) => {
        const z = appZoom(), lx = e.local_position ? e.local_position.x / z : g.width / 2, ly = e.local_position ? e.local_position.y / z : g.height / 2;
        const dy = e.delta_lines ? e.delta_lines.y * 40 : e.delta.y;
        const k2 = Math.max(0.15, Math.min(6, this.k * Math.exp(dy * 0.0025)));
        const wx = (lx - this.ox) / this.k, wy = (ly - this.oy) / this.k;
        this.userView = true; this.k = k2; this.ox = lx - wx * k2; this.oy = ly - wy * k2;
        cx.stop_propagation(); cx.notify();
      })
      .on_mouse_down("left", (e, cx) => {
        const z = appZoom(), n = e.local_position ? this.hit(sim, e.local_position.x / z, e.local_position.y / z) : null;
        this.drag = { x: e.position.x, y: e.position.y, ox: this.ox, oy: this.oy, moved: false, node: n?.path ?? null };
        cx.stop_propagation();
      })
      .on_mouse_move((e, cx) => {
        if (this.drag) {
          const dx = (e.position.x - this.drag.x) / appZoom(), dy = (e.position.y - this.drag.y) / appZoom();
          if (this.drag.moved || Math.abs(dx) + Math.abs(dy) > 3) {
            this.drag.moved = true;
            if (this.drag.node) {
              // Move the dot under the pointer; its neighbours give way through the simulation.
              const z = appZoom();
              pin(sim, this.drag.node, (e.local_position.x / z - this.ox) / this.k, (e.local_position.y / z - this.oy) / this.k);
              this.hover = this.drag.node;
            } else { this.userView = true; this.ox = this.drag.ox + dx; this.oy = this.drag.oy + dy; this.hover = null; }
            cx.notify();
          }
          return;
        }
        const n = this.hit(sim, e.local_position.x / appZoom(), e.local_position.y / appZoom()), path = n?.path ?? null;
        if (path !== this.hover) { this.hover = path; cx.notify(); }
      })
      .on_mouse_up("left", (e, cx) => {
        const drag = this.drag; this.drag = null;
        if (drag?.node && drag.moved) pin(sim, drag.node, null, null);
        if (drag && !drag.moved) {
          const n = e.local_position ? this.hit(sim, e.local_position.x / appZoom(), e.local_position.y / appZoom()) : null;
          this.selectNode(cx, n?.path ?? null);
        }
        cx.notify();
      })
      .on_hover((inside, cx) => { if (!inside) { if (this.drag?.node) pin(sim, this.drag.node, null, null); this.drag = null; if (this.hover) { this.hover = null; cx.notify(); } } })
      .children(boxes).children(labels)
      .children([lines(dimLinks, alpha(t.foreground, focus ? 0.08 : 0.13), 0.8), lines(litLinks, alpha(HEAT, 0.85), 1.4)].filter(Boolean))
      .children(dots).children([tag].filter(Boolean));
    const legendDot = (c, label, size = 9) => h_flex().gap(6).items_center().child(div().w(size).h(size).flex_none().rounded_full().bg(c)).child(div().child(label));
    const button = (id, label, onClick) => h_flex().id(id).h(26).min_w(26).px(6).justify_center().items_center().rounded(6).border_1().border_color(t.border)
      .text_color(t.foreground).text_size(S().label).cursor_pointer().hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click(onClick).child(label);
    const zoomBy = (f) => (_e, cx) => {
      const cxp = g.width / 2, cyp = g.height / 2, k2 = Math.max(0.15, Math.min(6, this.k * f));
      const wx = (cxp - this.ox) / this.k, wy = (cyp - this.oy) / this.k;
      this.userView = true; this.k = k2; this.ox = cxp - wx * k2; this.oy = cyp - wy * k2; cx.notify();
    };
    const legend = h_flex().flex_none().gap(18).px(12).py(8).mx(12).mb(10).rounded(8).border_1().border_color(t.border).text_size(S().label).text_color(t.muted)
      .child(v_flex().gap(3).child(div().font_semibold().text_color(t.foreground).child("Nodes"))
        .child(legendDot(colors.core, "Core")).child(legendDot(colors.external, "External")).child(legendDot(colors.skill, "Skills")))
      .child(v_flex().gap(3).child(div().font_semibold().text_color(t.foreground).child("File length"))
        .child(legendDot(t.muted, "10k", 13)).child(legendDot(t.muted, "5k", 9)).child(legendDot(t.muted, "0k", 5)))
      .child(v_flex().gap(3).child(div().font_semibold().text_color(t.foreground).child("Map"))
        .child(h_flex().gap(6).items_center().child(div().w(16).h(1).bg(t.muted)).child("Reference"))
        .child(div().text_size(S().tiny).pt(2).child("Scroll to zoom · drag to move")))
      .child(div().flex_1())
      .child(v_flex().gap(4).justify_end()
        .child(button("lm-zoom-in", "+", zoomBy(1.25))).child(button("lm-zoom-out", "−", zoomBy(0.8)))
        .child(button("lm-zoom-fit", "Fit", (_e, cx) => { this.userView = false; cx.notify(); })));
    return v_flex().flex_1().min_h(0).child(canvas).child(legend);
  }

  selectNode(cx, path) {
    this.node = path;
    if (!path) return;
    const id = this.agentId, key = `${id}:${path}`;
    if (this.docs.has(key)) return;
    cx.spawn(async (cx) => {
      try { this.docs.set(key, { text: await memview(["read", id, path]) }); }
      catch (e) { this.docs.set(key, { error: String(e.message ?? e) }); }
      cx.notify();
    });
  }

  // The selected dot's file, where the recent changes were; empty space brings them back.
  nodePane(t, d) {
    const n = d.sim.at.get(this.node), doc = this.docs.get(`${this.agentId}:${this.node}`);
    const colors = NODE;
    const links = [...(d.sim.neighbours.get(this.node) ?? [])].filter((p) => p !== this.node);
    const own = (this.health.get(this.agentId)?.issues ?? []).filter((i) => i.path === this.node);
    const issueBox = own.length ? v_flex().mx(16).mt(12).px(12).py(8).gap(4).rounded(8).border_1().border_color(alpha("#facc15", 0.4)).bg(alpha("#facc15", 0.06))
      .children(own.map((i) => h_flex().gap(8).items_start().child(div().mt(5).w(6).h(6).flex_none().rounded_full().bg(i.severity === "high" ? t.ansi1 : i.severity === "medium" ? "#facc15" : t.muted))
        .child(div().flex_1().text_size(S().secondary).text_color(t.foreground).child(i.detail)))) : null;
    const head = h_flex().h(44).pl(14).pr(8).gap(10).items_center().border_b(1).border_color(t.border).flex_none()
      .child(div().w(10).h(10).flex_none().rounded_full().bg(colors[n?.kind] ?? t.foreground))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().font_semibold().child(this.node))
        .child(div().text_size(S().label).text_color(t.muted).child(`${n?.kind ?? ""} · ${((n?.size ?? 0) / 1024).toFixed(1)} KB · ${links.length} reference${links.length === 1 ? "" : "s"}`)))
      .child(h_flex().id("lm-node-close").size(26).flex_none().justify_center().items_center().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click((_e, cx) => { this.node = null; cx.notify(); }).child(icon("close", 14, t.muted)));
    if (!doc) return v_flex().flex_1().min_h(0).child(head).child(div().p(16).text_color(t.muted).child("Reading…"));
    if (doc.error) return v_flex().flex_1().min_h(0).child(head).child(div().p(16).text_color(t.ansi1).child(doc.error));
    const { meta, body } = splitFrontmatter(doc.text);
    const refs = links.length ? v_flex().mx(16).mt(10).gap(4)
      .child(div().text_size(S().label).font_semibold().text_color(t.muted).child("REFERENCES"))
      .children(links.slice(0, 30).map((p) => div().id(`lm-ref-${p}`).text_size(S().secondary).text_color(HEAT).cursor_pointer()
        .hover((s) => s.text_color(t.foreground)).on_mouse_down("left", stop).on_click((_e, cx) => { this.selectNode(cx, p); cx.notify(); }).child(p))) : null;
    return v_flex().flex_1().min_h(0).child(head)
      .child(div().id(`lm-node-doc-${this.node}`).flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().pb(16)
        .children([issueBox, meta.description ? div().mx(16).mt(12).px(12).py(8).rounded(8).bg(t.chrome).text_size(S().secondary).text_color(t.muted).child(meta.description) : null, refs].filter(Boolean))
        .child(div().px(16).pt(12).child(TextView.markdown(`lm-node-md-${this.node}`, body).selectable(true)))));
  }
  // ---- Files ----

  // Worst non-low severity per file, for the graph's warning rings.
  flags() {
    const hl = this.health.get(this.agentId), m = new Map();
    for (const i of hl?.issues ?? []) if (i.path && i.severity !== "low" && m.get(i.path) !== "high") m.set(i.path, i.severity);
    return m;
  }

  healthView(t, d) {
    const hl = this.health.get(this.agentId);
    if (!hl) return v_flex().p(16).child(div().text_color(t.muted).loop("opacity", { from: 0.4, to: 1, period: 1200 }).child("Checking memory…"));
    if (hl.error) return v_flex().p(16).gap(6).child(div().text_color(t.ansi1).child("Couldn't check memory")).child(div().text_size(S().secondary).text_color(t.muted).child(hl.error));
    const found = this.matches(d);
    const issues = hl.issues.filter((i) => !found || !i.path || found.has(i.path));
    const titles = { secret: "Possible secrets", "broken-ref": "Broken links", sync: "Not saved or out of sync", size: "Size", "gone-agent": "Deleted agents still mentioned",
      "missing-path": "Paths that no longer exist", orphan: "Hidden from the agent (no MEMORY.md index)", stale: "Due for a recheck", format: "Missing or weak descriptions",
      "verify-format": "Unreadable verification lines" };
    // A file's verification line (helper check 8): when it was last checked against reality, and how much.
    const checked = (i) => [i.verified && i.verified !== "never" ? `verified ${i.verified}` : null, i.scope ? `scope: ${i.scope}` : null].filter(Boolean).join(" · ");
    const order = Object.keys(titles), sevColor = { high: t.ansi1, medium: "#facc15", low: t.muted };
    const coreLimit = hl.limits?.maxCoreMemoryCharacters ?? 65536, core = hl.core_characters ?? 0, ratio = Math.min(1, core / coreLimit);
    const rows = [];
    for (const kind of order) {
      const list = issues.filter((i) => i.kind === kind);
      if (!list.length) continue;
      rows.push(h_flex().px(16).pt(12).pb(4).gap(6).items_center()
        .child(div().text_size(S().label).font_semibold().text_color(t.muted).child(titles[kind].toUpperCase()))
        .child(div().text_size(S().label).text_color(t.muted).child(String(list.length))));
      list.forEach((i, n) => {
        const openable = i.path && d.sim.at.has(i.path), chosen = this.node === i.path;
        rows.push(h_flex().id(`lm-h-${kind}-${n}`).mx(8).px(8).py(5).gap(10).items_start().rounded(6)
          .bg(chosen ? t.selected : alpha(t.foreground, 0))
          .when(openable, (el) => el.cursor_pointer().hover((s) => s.bg(chosen ? t.selected : t.hover)).on_mouse_down("left", stop)
            .on_click((_e, cx) => { this.selectNode(cx, chosen ? null : i.path); cx.notify(); }))
          .child(div().mt(5).w(7).h(7).flex_none().rounded_full().bg(sevColor[i.severity]))
          .child(v_flex().flex_1().min_w(0).gap(1)
            .children([i.path ? div().truncate().font_family(mono()).text_size(S().secondary).child(i.path) : null].filter(Boolean))
            .child(div().text_size(S().secondary).text_color(t.muted).child(i.detail))
            .children(kind === "stale" && checked(i) ? [div().text_size(S().label).text_color(t.muted).child(checked(i))] : [])));
      });
    }
    const counts = ["high", "medium", "low"].map((sv) => [sv, issues.filter((i) => i.severity === sv).length]);
    const prompt = () => "Please tidy your memory. A checker found:\n" + issues.filter((i) => i.severity !== "low")
      .map((i) => `- [${i.severity}] ${titles[i.kind]}${i.path ? ` — ${i.path}` : ""}: ${i.detail}`).join("\n")
      + "\nFix what is real (update or remove stale paths, add missing descriptions, link or archive unreachable files, split oversized files, commit), and tell me what you changed and what you left on purpose.";
    const head = v_flex().flex_none().px(16).pt(12).pb(10).gap(8).border_b(1).border_color(t.border)
      .child(h_flex().gap(12).items_center()
        .children(counts.map(([sv, n]) => h_flex().gap(5).items_center().child(div().w(7).h(7).rounded_full().bg(sevColor[sv])).child(div().text_size(S().label).text_color(t.muted).child(`${n} ${sv}`))))
        .child(div().flex_1())
        .child(h_flex().id("lm-health-copy").h(26).px(10).gap(6).items_center().rounded(6).border_1().border_color(t.border).text_size(S().label).cursor_pointer()
          .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click((_e, cx) => { cx.write_to_clipboard(prompt()); this.copiedAt = Date.now(); cx.notify(); })
          .child(icon("copy", 12, t.muted)).child(Date.now() - (this.copiedAt ?? 0) < 2500 ? "Copied" : "Copy cleanup request")))
      .child(v_flex().gap(4)
        .child(h_flex().text_size(S().label).text_color(t.muted).child(div().flex_1().child("Core memory (always in the prompt)")).child(`${core.toLocaleString()} / ${coreLimit.toLocaleString()} chars`))
        .child(div().h(5).rounded(3).bg(t.raised).child(div().h_full().rounded(3).w(`${Math.round(ratio * 100)}%`).bg(ratio > 1 - 1e-9 ? t.ansi1 : ratio > 0.8 ? "#facc15" : HEAT))));
    return v_flex().flex_1().min_h(0).child(head)
      .child(rows.length ? div().id(`lm-health-${this.agentId}`).flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().pb(12).children(rows))
        : div().p(16).text_color(t.muted).child(found ? "No issues in the matching files." : "No issues found."));
  }

  filesView(t, d) {
    const found = this.matches(d);
    const files = d.tree.files.filter((f) => !HIDDEN.test(f.path) && f.path.endsWith(".md") && (!found || found.has(f.path)));
    const core = files.filter((f) => f.core), ext = files.filter((f) => !f.core);
    const list = this.fileTab === "core" ? core : ext;
    const rows = [];
    let folder = null;
    for (const f of list) {
      const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
      const shownDir = dir.replace(/^system\/?/, "");
      if (shownDir !== folder) {
        folder = shownDir;
        if (shownDir) rows.push(div().px(16).pt(10).pb(2).text_size(S().label).font_semibold().text_color(t.muted).child(shownDir));
      }
      const name = f.path.slice(f.path.lastIndexOf("/") + 1).replace(/\.md$/, "");
      const chosen = this.node === f.path;
      rows.push(v_flex().id(`lm-f-${f.path}`).mx(8).px(10).py(6).gap(2).rounded(6).cursor_pointer()
        .bg(chosen ? t.selected : alpha(t.foreground, 0)).hover((s) => s.bg(chosen ? t.selected : t.hover))
        .on_mouse_down("left", stop).on_click((_e, cx) => {
          this.selectNode(cx, chosen ? null : f.path); cx.notify();
        })
        .child(div().truncate().font_medium().child(name))
        .children([f.description ? div().text_size(S().secondary).text_color(t.muted).child(f.description) : null].filter(Boolean)));
    }
    return v_flex().flex_1().min_h(0)
      .child(div().px(12).pt(8).child(pills(t, "lm-files", [["core", `Core (${core.length})`], ["external", `External (${ext.length})`]], this.fileTab,
        (k, cx) => { this.fileTab = k; cx.notify(); })))
      .child(div().id(`lm-files-${this.fileTab}`).flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().py(8).children(rows)));
  }

  reader(t) {
    const d = this.doc, path = this.file;
    const head = h_flex().h(38).pl(8).pr(12).gap(6).items_center().border_b(1).border_color(t.border).flex_none()
      .child(h_flex().id("lm-back").size(26).flex_none().justify_center().items_center().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click((_e, cx) => { this.file = null; this.doc = null; cx.notify(); })
        .child(icon("back", 14, t.muted)))
      .child(div().flex_1().min_w(0).truncate().font_family(mono()).text_size(S().secondary).child(path));
    if (!d) return v_flex().flex_1().min_h(0).child(head).child(div().p(16).text_color(t.muted).child("Reading…"));
    if (d.error) return v_flex().flex_1().min_h(0).child(head).child(div().p(16).text_color(t.ansi1).child(d.error));
    const { meta, body } = splitFrontmatter(d.text);
    const info = meta.description ? div().mx(16).mt(12).px(12).py(8).rounded(8).bg(t.chrome).text_size(S().secondary).text_color(t.muted).child(meta.description) : null;
    const content = path.endsWith(".md")
      ? TextView.markdown(`lm-doc-${path}`, body).selectable(true)
      : div().font_family(mono()).text_size(S().secondary).child(body);
    return v_flex().flex_1().min_h(0).child(head)
      .child(div().id("lm-doc").flex_1().min_h(0).overflow_y_scrollbar()
        .child(v_flex().pb(16).children([info].filter(Boolean)).child(div().px(16).pt(12).child(content))));
  }

  // ---- Recent memory changes ----

  changesView(t, d, wide) {
    const h0 = d.history, orange = HEAT, found = this.matches(d);
    // With a search, the heatmap and timeline count only changes that touched a matching file.
    let h = h0;
    if (found) {
      const commits = h0.commits.filter((c) => (c.paths ?? []).some((p) => found.has(p)));
      const counts = {};
      for (const c of commits) { const dt = new Date(c.time * 1000); const k2 = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`; counts[k2] = (counts[k2] ?? 0) + 1; }
      h = { ...h0, commits, counts, total: commits.length };
    }
    const level = (n) => (n <= 0 ? null : n <= 1 ? 0.35 : n <= 3 ? 0.55 : n <= 6 ? 0.78 : 1);
    const today = new Date(`${h.today}T12:00:00`), dayMs = 86400000;
    const end = new Date(today.getTime() + (6 - today.getDay()) * dayMs);
    const start = new Date(end.getTime() - (WEEKS * 7 - 1) * dayMs);
    const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const longMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const longDay = (key) => { const [y, m, dd] = key.split("-").map(Number); return `${longMonths[m - 1]} ${dd}, ${y}`; };
    const shortDay = (key) => { const [, m, dd] = key.split("-").map(Number); return `${months[m - 1]} ${dd}`; };
    const paneW = (wide ? panelWidth() / 2 : panelWidth()) - 40;
    // Cells are wider than tall (about half their width): a low strip that is still easy to click.
    const gapPx = 3, cell = Math.max(9, Math.min(17, Math.floor((paneW - 40) / WEEKS) - gapPx)), cellH = Math.max(6, Math.round(cell * 0.55)), rowGap = 2, cols = [], monthLabels = [];
    let lastMonth = -1;
    for (let c = 0; c < WEEKS; c++) {
      const first = new Date(start.getTime() + c * 7 * dayMs);
      const m = first.getMonth();
      if (m !== lastMonth && c < WEEKS - 2) monthLabels.push(div().absolute().top(0).left(c * (cell + gapPx)).whitespace_nowrap().text_size(S().tiny).text_color(t.muted).child(months[m]));
      lastMonth = m;
      cols.push(v_flex().gap(rowGap).flex_none().children(Array.from({ length: 7 }, (_, r) => {
        const dt = new Date(first.getTime() + r * dayMs);
        const key = iso(dt), n = dt > today ? -1 : h.counts[key] ?? 0, a = level(n);
        if (n < 0) return div().w(cell).h(cellH);
        const picked = this.day === key;
        // Hover tells the count; a click shows only that day's changes, a second click shows all again.
        return div().id(`lm-day-${key}`).w(cell).h(cellH).rounded(1).bg(a ? alpha(orange, a) : t.raised).cursor_pointer()
          .when(picked, (el) => el.border_2().border_color(t.foreground))
          .hover((st) => st.border_1().border_color(alpha(t.foreground, 0.6)))
          .on_hover((inside, cx) => {
            if (inside) this.heatTip = { key, n, c, r };
            else if (this.heatTip?.key === key) this.heatTip = null;
            cx.notify();
          })
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => { this.day = this.day === key ? null : key; cx.notify(); });
      })));
    }
    // Day names are taller than a row now, so they sit on their row's centre and overflow it.
    const dayLabels = div().relative().w(30).h(7 * cellH + 6 * rowGap).flex_none().children([[1, "Mon"], [3, "Wed"], [5, "Fri"]].map(([r, l]) =>
      div().absolute().left(0).top(r * (cellH + rowGap) + cellH / 2 - 6).h(12).flex().items_center().whitespace_nowrap().text_size(S().tiny).text_color(t.muted).child(l)));
    const tip = this.heatTip ? (() => {
      const { key, n, c, r } = this.heatTip, text = `${n} change${n === 1 ? "" : "s"} on ${longDay(key)}`;
      const w = text.length * 6.6 + 20, x = 30 + c * (cell + gapPx) + cell / 2 - w / 2, y = 14 + 4 + r * (cellH + rowGap) - 32;
      return h_flex().absolute().left(Math.max(0, Math.min(x, 30 + WEEKS * (cell + gapPx) - w))).top(y).w(w).h(26).justify_center().items_center()
        .rounded(6).bg(t.foreground).text_size(S().label).text_color(t.background).whitespace_nowrap().child(text);
    })() : null;
    const heat = v_flex().flex_none().px(14).pt(6).gap(4).relative()
      .child(div().relative().h(14).ml(30).w(WEEKS * (cell + gapPx)).children(monthLabels))
      .child(h_flex().child(dayLabels).child(h_flex().gap(gapPx).children(cols)))
      .child(h_flex().pt(4).items_center().text_size(S().label).text_color(t.muted)
        .child(div().flex_1().child(found ? `${h.total} changes to ${found.size} matching file${found.size === 1 ? "" : "s"}` : `${h.total} changes in the last 6 months`))
        .child(div().pr(6).child("Less"))
        .child(h_flex().gap(3).children([null, 0.35, 0.55, 0.78, 1].map((a) => div().w(cell).h(cellH).rounded(1).bg(a ? alpha(orange, a) : t.raised))))
        .child(div().pl(6).child("More")))
      .children([tip].filter(Boolean));
    const dayKey = (secs) => iso(new Date(secs * 1000));
    const shown = this.day ? h.commits.filter((c) => dayKey(c.time) === this.day) : h.commits;
    // While a day is picked, a chip over the list says which and clears it.
    const chip = this.day ? h_flex().flex_none().mx(10).mt(8).mb(2).h(28).pl(10).pr(4).gap(6).items_center().rounded(14)
      .bg(alpha(orange, 0.16)).border_1().border_color(alpha(orange, 0.5)).text_size(S().label)
      .child(div().flex_1().truncate().child(`${shortDay(this.day)} · ${shown.length} change${shown.length === 1 ? "" : "s"}`))
      .child(h_flex().id("lm-day-clear").size(20).justify_center().items_center().rounded_full().cursor_pointer().hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop).on_click((_e, cx) => { this.day = null; cx.notify(); }).child(icon("close", 11, t.foreground))) : null;
    // A timeline: a thin rail through every change, a dot per change, a ring on the chosen one.
    // Only the rows on screen are built (an agent can have hundreds of changes, and the graph
    // redraws the panel while it drifts). Rows carry no handlers; the list reports the click.
    const row = (c, i) => {
      const on = c.hash === this.commit, last = i === shown.length - 1;
      const mark = on
        ? h_flex().size(16).justify_center().items_center().rounded_full().border_2().border_color(t.ansi1).bg(t.chrome).child(div().size(6).rounded_full().bg(t.ansi1))
        : div().size(7).rounded_full().bg(alpha(t.foreground, 0.28));
      return h_flex().id(`lm-c-${c.hash}`).mx(6).h(54).gap(10).items_center().rounded(6).cursor_pointer()
        .bg(on ? t.selected : t.chrome).hover((s) => s.bg(on ? t.selected : t.hover))
        .child(v_flex().w(26).h_full().flex_none().items_center()
          .child(div().w(1).flex_1().bg(i === 0 ? alpha(t.foreground, 0) : t.border))
          .child(mark)
          .child(div().w(1).flex_1().bg(last ? alpha(t.foreground, 0) : t.border)))
        .child(v_flex().flex_1().min_w(0).pr(10).gap(3)
          .child(div().truncate().text_color(on ? t.foreground : alpha(t.foreground, 0.88)).child(c.subject))
          .child(div().text_size(S().label).text_color(t.muted).child(ago(c.time))));
    };
    const listId = `lm-commits-${this.agentId}-${this.day ?? "all"}`;
    const list = v_flex().relative().flex_1().min_h(0).pt(8)
      .child(uniform_list(listId, shown.length, (i) => shown[i].hash, (range) => shown.slice(range.start, range.end).map((c, j) => row(c, range.start + j)))
        .size_full().on_item_click((key, cx) => this.pickCommit(cx, key)))
      .child(Scrollbar.vertical(listId).absolute().inset_0());
    const detailOpen = Boolean(this.commit);
    const twoCol = (wide ? panelWidth() / 2 : panelWidth()) >= TWO_COL;
    const narrowDetail = !twoCol && detailOpen;
    const head = h_flex().h(40).px(14).gap(8).items_center().flex_none()
      .children([narrowDetail ? h_flex().id("lm-c-back").size(24).justify_center().items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop).on_click((_e, cx) => { this.commit = null; cx.notify(); }).child(icon("back", 14, t.muted)) : null].filter(Boolean))
      .child(div().flex_1().font_semibold().child("Recent memory changes"))
      .child(div().text_size(S().label).text_color(t.muted).child(d.tree.kind === "cloud" ? "server" : "local"));
    if (narrowDetail) return v_flex().flex_1().min_h(0).child(head).child(this.commitDetail(t));
    const lower = twoCol
      ? h_flex().flex_1().min_h(0).border_t(1).border_color(t.border)
        .child(v_flex().w(200).flex_none().h_full().bg(t.chrome).border_r(1).border_color(t.border).children([chip].filter(Boolean)).child(list))
        .child(v_flex().flex_1().min_w(0).h_full().child(detailOpen ? this.commitDetail(t) : div().p(16).text_color(t.muted).child("Pick a change to see what it did.")))
      : v_flex().flex_1().min_h(0).border_t(1).border_color(t.border).children([chip].filter(Boolean)).child(list);
    return v_flex().flex_1().min_h(0).child(head).child(heat).child(div().h(10)).child(lower);
  }

  commitDetail(t) {
    const d = this.diffs.get(`${this.agentId}:${this.commit}`);
    if (!d) return div().p(16).text_color(t.muted).child("Reading…");
    if (d.error) return div().p(16).text_color(t.ansi1).child(d.error);
    const blocks = [];
    for (const f of d.files) {
      const rows = [];
      let next = 1;
      const gap = (n) => rows.push(div().px(14).py(6).bg(t.raised).text_size(S().secondary).text_color(t.muted).child(`${n} unmodified line${n === 1 ? "" : "s"}`));
      for (const hk of f.hunks) {
        if (hk.new - next > 0) gap(hk.new - next);
        let o = hk.old, n = hk.new;
        for (const [k, text] of hk.lines) {
          const add = k === "+", del = k === "-";
          rows.push(h_flex().items_start().py(2).bg(add ? alpha(t.ansi2, 0.14) : del ? alpha(t.ansi1, 0.14) : t.chrome)
            .child(div().w(4).flex_none().self_stretch().bg(add ? t.ansi2 : del ? t.ansi1 : alpha(t.foreground, 0)))
            .child(div().w(44).flex_none().pr(12).text_right().text_color(add ? t.ansi2 : del ? t.ansi1 : t.muted).child(String(del ? o : n)))
            .child(div().flex_1().min_w(0).pr(12).child(markdownLine(t, text, del))));
          if (!add) o++;
          if (!del) n++;
        }
        next = n;
      }
      if (f.truncated) rows.push(div().px(14).py(6).bg(t.raised).text_size(S().secondary).text_color(t.muted).child("More lines not shown"));
      const tag = f.status === "added" || f.status === "deleted" ? div().text_size(S().label).text_color(f.status === "added" ? t.ansi2 : t.ansi1).child(f.status) : null;
      blocks.push(v_flex().mx(14).mt(14).rounded(8).border_1().border_color(t.border).overflow_hidden()
        .child(h_flex().h(40).px(14).gap(8).items_center().bg(t.background).border_b(1).border_color(t.border)
          .child(div().flex_1().truncate().font_family(mono()).text_size(S().secondary).child(f.path)).children([tag].filter(Boolean)))
        .child(v_flex().bg(t.chrome).font_family(mono()).text_size(S().secondary).children(rows)));
    }
    const hash = d.hash.slice(0, 12);
    const head = h_flex().flex_none().px(16).py(12).gap(12).items_start().border_b(1).border_color(t.border)
      .child(v_flex().flex_1().min_w(0).gap(4)
        .child(div().font_medium().child(d.subject))
        .child(h_flex().gap(6).items_center().text_color(t.ansi2).child(icon("mark", 14, t.ansi2)).child(div().child(d.author))))
      .child(h_flex().id("lm-copy-hash").flex_none().gap(6).items_center().pt(2).cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground))
        .on_mouse_down("left", stop).on_click((_e, cx) => { cx.write_to_clipboard(d.hash); })
        .child(div().font_family(mono()).text_size(S().secondary).child(hash)).child(icon("copy", 14, t.muted)));
    return v_flex().flex_1().min_h(0).child(head)
      .child(div().id(`lm-diff-${this.commit}`).flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().pb(16).children(blocks)));
  }
}
