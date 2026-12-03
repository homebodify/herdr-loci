// Tests for mods/letta-memory/follow-main.js's rebuild(), run with plain node (no Herdr):
//   node tests/follow-main.test.mjs
// The mod imports "herdr", which only exists inside Herdr, so the test loads a copy with that
// import replaced by an empty object. Fixtures: Herdr's shipped main layout for 0.1.18 and
// 0.1.20, and Loci's public layout as it was for 0.1.18.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "mods/letta-memory/follow-main.js"), "utf8");
assert.ok(src.includes('import * as herdr from "herdr";'), "follow-main.js imports herdr as a namespace");
const tmp = mkdtempSync(join(tmpdir(), "loci-test-"));
const file = join(tmp, "follow-main.mjs");
writeFileSync(file, src.replace('import * as herdr from "herdr";', "const herdr = {};"));
const { rebuild, PARTS } = await import(pathToFileURL(file).href);
rmSync(tmp, { recursive: true });

const json = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const main18 = json("tests/fixtures/main-0.1.18.json"), main20 = json("tests/fixtures/main-0.1.20.json");
const loci18 = json("tests/fixtures/loci-0.1.18.json"), repo = json("layouts/loci.json");
const find = (n, id, parent = null) => {
  if (n?.id === id) return { node: n, parent };
  for (const c of n?.children ?? []) { const f = find(c, id, n); if (f) return f; }
  return null;
};
let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); } };

test("the public layout is main 0.1.20 + PARTS", () => {
  assert.equal(JSON.stringify(rebuild(main20, null, "0.1.20").layout), JSON.stringify(repo));
});
test("an old 0.1.18 loci becomes the public 0.1.20 layout", () => {
  assert.equal(JSON.stringify(rebuild(main20, loci18, "0.1.20").layout), JSON.stringify(repo));
});
test("rebuilding a rebuilt layout changes nothing", () => {
  const once = rebuild(main20, loci18, "0.1.20").layout;
  assert.equal(JSON.stringify(rebuild(main20, once, "0.1.20").layout), JSON.stringify(once));
});
test("every part is in the layout, in its place", () => {
  const out = rebuild(main20, null, "0.1.20").layout;
  for (const p of PARTS) {
    const hit = find(out, p.node.id);
    assert.ok(hit, `${p.node.id} missing`);
    if (p.where === "tab-bar") assert.equal(hit.parent.id, "tabs-row");
    if (p.where === "beside-side-panel") {
      const side = find(out, "panel");
      assert.equal(hit.parent, side.parent, `${p.node.id} is not beside Herdr's panel`);
    }
  }
  assert.deepEqual(out.cloned_from, { name: "main", version: "0.1.20" });
});
test("the user's sizes and props stay", () => {
  const old = rebuild(main18, null, "0.1.18").layout;
  find(old, "letta-memory-panel").node.size = { px: 1234 };
  find(old, "letta-memory").node.content.props = { on: "box", pinned: ["A", "B"] };
  const out = rebuild(main20, old, "0.1.20").layout;
  assert.deepEqual(find(out, "letta-memory-panel").node.size, { px: 1234 });
  assert.deepEqual(find(out, "letta-memory").node.content.props, { on: "box", pinned: ["A", "B"] });
});
test("another mod's button and panel come along", () => {
  const old = rebuild(main18, null, "0.1.18").layout;
  find(old, "tabs-row").node.children.push({ id: "other-toggle", type: "block", size: { px: 90 }, content: { mod: "other", props: { role: "toggle" } } });
  find(old, "work-body").node.children.push({ id: "other-panel", type: "column", hidden: true, children: [{ id: "other", type: "block", content: { mod: "other" } }] });
  const out = rebuild(main20, old, "0.1.20").layout;
  assert.equal(find(out, "other-toggle")?.parent.id, "tabs-row");
  assert.equal(find(out, "other-panel")?.parent, find(out, "panel").parent);
});
test("Herdr's removed nodes don't come back", () => {
  const out = rebuild(main20, loci18, "0.1.20").layout;
  for (const id of ["brand", "status"]) assert.equal(find(out, id), null, `${id} came back`);
});
test("a main without tabs is refused, not half-built", () => {
  const broken = JSON.parse(JSON.stringify(main20));
  const t = find(broken, "tabs"); t.parent.children.splice(t.parent.children.indexOf(t.node), 1);
  assert.ok(rebuild(broken, loci18, "0.1.21").error);
});

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log("all passed");
