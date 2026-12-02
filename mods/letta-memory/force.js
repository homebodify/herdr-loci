// The memory graph's layout: one box per group (skills, each external folder, each core file),
// packed into rows like the web view, and inside each box a small force simulation (d3-force's
// ideas, no dependencies). Dots repel each other, references pull their two files together,
// dots stay inside their box and never overlap, and a faint drift keeps them alive after they
// settle. A dot being dragged is pinned to the pointer and pushes its neighbours aside.

export const ALPHA_MIN = 0.02;
const DECAY = 0.03, VELOCITY_KEEP = 0.55, LINK_DISTANCE = 30, CHARGE = -40, CENTER = 0.05, GAP = 7;
const DRIFT = 0.04; // the idle wander, in world units per tick
const LABEL = 14;

export const radius = (size) => 3.5 + 7.5 * Math.sqrt(Math.min(size, 12000) / 12000);
export const groupLabel = (g) => g.replace(/[-_]/g, " ").toUpperCase();

// A stable pseudo-random number per string, so a graph starts the same way every time.
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

// Boxes sized by the room their dots need (never smaller than MIN_BOX), placed biggest first:
// the first sits in the middle and each next one takes the free spot nearest the middle, found
// along an outward spiral, so the big groups form the core and the small ones ring around them.
const MIN_BOX = 87, GAP_BOX = 22;
function layoutBoxes(groups) {
  const boxes = [];
  for (const [key, g] of groups) {
    const room = g.nodes.reduce((s, n) => s + Math.PI * (n.r + GAP) ** 2, 0);
    const side = Math.sqrt(room * (g.nodes.length > 20 ? 2.9 : 2.4));
    const w = Math.max(MIN_BOX, side * 1.25), h = Math.max(MIN_BOX * 0.85, side * 0.85);
    const label = groupLabel(g.label);
    boxes.push({ key, kind: g.kind, label, count: g.nodes.length, w, h, slot: Math.max(w, label.length * 6.3 + 10) });
  }
  boxes.sort((a, b) => b.count - a.count || b.w * b.h - a.w * a.h || a.key.localeCompare(b.key));
  // Each box claims its label strip above it too.
  const rect = (b, cx, cy) => ({ x0: cx - b.slot / 2, x1: cx + b.slot / 2, y0: cy - b.h / 2 - LABEL, y1: cy + b.h / 2 });
  const placed = [];
  const free = (r) => placed.every((q) => r.x1 + GAP_BOX <= q.x0 || q.x1 + GAP_BOX <= r.x0 || r.y1 + GAP_BOX <= q.y0 || q.y1 + GAP_BOX <= r.y0);
  for (const b of boxes) {
    let spot = null;
    for (let i = 0; i < 6000 && !spot; i++) {
      const t = i * 0.35, rr = 4 * t;
      // A slightly flattened spiral: the panel is wider than it is tall.
      const r = rect(b, rr * 1.35 * Math.cos(t), rr * Math.sin(t));
      if (free(r)) spot = r;
    }
    spot ??= rect(b, 0, (placed.length + 1) * 400);
    placed.push(spot);
    b.x = spot.x0 + (b.slot - b.w) / 2; b.y = spot.y0 + LABEL; b.rect = spot;
  }
  // Move everything so the top-left corner is at 0,0.
  const x0 = Math.min(...placed.map((r) => r.x0)), y0 = Math.min(...placed.map((r) => r.y0));
  for (const b of boxes) { b.x -= x0; b.y -= y0; b.rect = { x0: b.rect.x0 - x0, x1: b.rect.x1 - x0, y0: b.rect.y0 - y0, y1: b.rect.y1 - y0 }; }
  return boxes;
}

export function createSim(graph) {
  const groups = new Map();
  for (const n of graph.nodes) {
    const key = n.kind === "core" ? `core:${n.path}` : n.group;
    if (!groups.has(key)) groups.set(key, { kind: n.kind, label: n.kind === "core" ? n.label : n.group, nodes: [] });
    groups.get(key).nodes.push({ ...n, r: radius(n.size) });
  }
  const boxes = layoutBoxes(groups), byKey = new Map(boxes.map((b) => [b.key, b]));
  const nodes = [];
  for (const [key, g] of groups) {
    const b = byKey.get(key);
    for (const n of g.nodes) {
      const a = hash(n.path) * Math.PI * 2, d = 0.35 * hash(`${n.path}#`);
      nodes.push({ ...n, box: b, x: b.x + b.w / 2 + d * b.w * Math.cos(a), y: b.y + b.h / 2 + d * b.h * Math.sin(a), vx: 0, vy: 0, fx: null, fy: null, seed: hash(`${n.path}~`) });
    }
  }
  const at = new Map(nodes.map((n) => [n.path, n]));
  const links = graph.edges.filter(([a, b]) => at.has(a) && at.has(b)).map(([a, b]) => ({ s: at.get(a), t: at.get(b) }));
  const degree = new Map();
  for (const l of links) { degree.set(l.s, (degree.get(l.s) ?? 0) + 1); degree.set(l.t, (degree.get(l.t) ?? 0) + 1); }
  const neighbours = new Map(nodes.map((n) => [n.path, new Set([n.path])]));
  for (const l of links) { neighbours.get(l.s.path).add(l.t.path); neighbours.get(l.t.path).add(l.s.path); }
  const members = new Map(boxes.map((b) => [b, nodes.filter((n) => n.box === b)]));
  let x1 = 0, y1 = 0;
  for (const b of boxes) { x1 = Math.max(x1, b.rect.x1); y1 = Math.max(y1, b.rect.y1); }
  return { nodes, at, links, boxes, members, degree, neighbours, bounds: { x0: 0, y0: 0, x1, y1 }, alpha: 1, tick: 0 };
}

// Keeps a dot inside its box, bouncing softly off the walls.
function contain(a) {
  const b = a.box, x0 = b.x + a.r + 3, x1 = b.x + b.w - a.r - 3, y0 = b.y + a.r + 3, y1 = b.y + b.h - a.r - 3;
  if (x0 > x1) a.x = b.x + b.w / 2; else if (a.x < x0) { a.x = x0; a.vx = Math.abs(a.vx) * 0.5; } else if (a.x > x1) { a.x = x1; a.vx = -Math.abs(a.vx) * 0.5; }
  if (y0 > y1) a.y = b.y + b.h / 2; else if (a.y < y0) { a.y = y0; a.vy = Math.abs(a.vy) * 0.5; } else if (a.y > y1) { a.y = y1; a.vy = -Math.abs(a.vy) * 0.5; }
}

// One frame: forces while there is energy, then only the drift. Returns whether anything moved.
export function step(sim, iterations = 1, drift = true) {
  const { nodes, links, degree, members } = sim;
  const hot = sim.alpha > ALPHA_MIN;
  for (let it = 0; it < iterations; it++) {
    const alpha = Math.max(sim.alpha, ALPHA_MIN);
    // Repulsion between dots of the same box (other boxes can't reach them anyway).
    for (const ns of members.values()) {
      for (let i = 0; i < ns.length; i++) {
        const a = ns[i];
        for (let j = i + 1; j < ns.length; j++) {
          const b = ns[j];
          let dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
          if (d2 > 6400) continue;
          if (d2 < 1) { dx = (hash(a.path + b.path) - 0.5) || 0.1; dy = 0.3; d2 = dx * dx + dy * dy; }
          const f = (CHARGE * alpha) / d2;
          a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
        }
      }
    }
    // References inside a box pull; across boxes they only lean the dots toward each other.
    for (const { s, t } of links) {
      const dx = t.x - s.x, dy = t.y - s.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      const same = s.box === t.box, k = ((d - LINK_DISTANCE) / d) * alpha * (same ? 0.3 : 0.003) / Math.min(degree.get(s), degree.get(t));
      t.vx -= dx * k; t.vy -= dy * k; s.vx += dx * k; s.vy += dy * k;
    }
    for (const a of nodes) {
      const b = a.box;
      // The pull to the box's middle never fades out completely, so idle drift can't pin a dot to a wall.
      // A lone dot keeps a steady pull home so drift can't pin it to a wall; in a shared box the
      // pull fades with the energy, so dots that were pushed apart stay apart.
      const home = members.get(b).length === 1 ? CENTER * 2 * Math.max(alpha, 0.12) : CENTER * alpha * 0.5;
      a.vx += (b.x + b.w / 2 - a.x) * home;
      a.vy += (b.y + b.h / 2 - a.y) * home;
      if (drift) {
        // A slow wander: each dot follows its own gently turning direction.
        const ang = a.seed * 6.283 + sim.tick * 0.02 * (0.6 + a.seed);
        a.vx += Math.cos(ang) * DRIFT; a.vy += Math.sin(ang) * DRIFT;
      }
    }
    for (const a of nodes) {
      if (a.fx !== null) { a.x = a.fx; a.y = a.fy; a.vx = 0; a.vy = 0; continue; }
      a.vx *= VELOCITY_KEEP; a.vy *= VELOCITY_KEEP; a.x += a.vx; a.y += a.vy;
    }
    if (hot) sim.alpha -= sim.alpha * DECAY;
    sim.tick++;
  }
  collide(sim);
  for (const a of nodes) if (a.fx === null) contain(a);
  return hot || drift;
}

// Push overlapping dots apart so none touch; a pinned (dragged) dot doesn't give way.
export function collide(sim, passes = 2) {
  for (let p = 0; p < passes; p++) {
    for (const ns of sim.members.values()) {
      for (let i = 0; i < ns.length; i++) {
        const a = ns[i];
        for (let j = i + 1; j < ns.length; j++) {
          const b = ns[j], min = a.r + b.r + GAP;
          let dx = b.x - a.x, dy = b.y - a.y;
          if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
          let d = Math.sqrt(dx * dx + dy * dy);
          if (d >= min) continue;
          if (d < 0.01) { dx = 0.5; dy = 0.5; d = 0.7; }
          const push = (min - d) / d;
          const wa = a.fx !== null ? 0 : b.fx !== null ? 1 : 0.5, wb = 1 - wa;
          a.x -= dx * push * wa; a.y -= dy * push * wa; b.x += dx * push * wb; b.y += dy * push * wb;
          // Give the pushed dots a little speed too, so the shove ripples outward.
          if (wa) { a.vx -= dx * push * 0.15; a.vy -= dy * push * 0.15; }
          if (wb) { b.vx += dx * push * 0.15; b.vy += dy * push * 0.15; }
        }
      }
    }
  }
}

// Pin a dot to a world position (clamped to its box) while it is dragged; null lets it go.
export function pin(sim, path, x, y) {
  const a = sim.at.get(path);
  if (!a) return;
  if (x === null) { a.fx = null; a.fy = null; return; }
  const b = a.box;
  a.fx = Math.max(b.x + a.r + 3, Math.min(b.x + b.w - a.r - 3, x));
  a.fy = Math.max(b.y + a.r + 3, Math.min(b.y + b.h - a.r - 3, y));
  sim.alpha = Math.max(sim.alpha, 0.3);
}
