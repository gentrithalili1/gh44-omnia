// Round 5 (item 4): the sidebar's tree is a retained view that redraws only when getTreeBoxKey
// changes. These tests pin the two halves of that promise: an event that leaves the tree alone keeps
// the key (no redraw), and every sidebar behavior that changes what the tree draws changes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getSidebarTree, getDeskTerminals, getTreeBoxKey, SIDE, LENS, FOLD } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { withDemoStarts } from "../gh44-omnia/mods/gh44-desk/model/newWork.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";
import { getTreeStop, stepTree } from "../gh44-omnia/mods/gh44-desk/model/treeNav.js";

const NOW = 1_800_000_000_000;

// A worktree space of gh44-omnia with a team (as tests/desk-tree-guides.test.js).
const WT = { id: "demo-wt", index: 5, name: "tree-lines", branch: "tree-lines", machine: null, parent: "omnia" };
const wtAgent = (address, name, parent, n) => ({
  address, name, parent: parent ?? null, state: "live", status: "working", report: null, status_ms: NOW, turn: 1, program: { agent: true },
  labels: { "herdr.space": WT.id, ...(n ? { "omnia.n": String(n) } : { "omnia.role": "lead" }) },
});
const WT_STARTED = [{ ...wtAgent("t90", "Tree lines"), newSpace: WT }, wtAgent("t91", "guides", "t90", 1)];

/** Rows as the sidebar's render builds them, from fresh input each call (Herdr's getters return new objects). */
const rowsOf = ({ side = SIDE.merged, fold = getStoreDefault("fold"), started = [], edit = (input) => input, search = null } = {}) => {
  const input = edit(withDemoStarts({ input: getDemoInput({ now: NOW }), started }));
  const extras = getDemoSidebar({ started });
  return getSidebarTree({
    side, world: getDeskWorld(input), terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git,
    fold, tab: null, unseen: null, machineNames: null, lens: LENS.spaces, search, views: [],
  });
};

const LOOK = "#111|#eee|false";
/** The key as render computes it; any field can be overridden. */
const keyOf = (over = {}) => {
  const rows = over.rows ?? rowsOf();
  return getTreeBoxKey({
    rows, fold: getStoreDefault("fold"), selIds: [], keyRow: null, isKeyOn: false, hovered: null, held: null, settle: null,
    ports: getDemoSidebar().ports, icons: null, namingView: null, viewNameId: null, renameId: null, hoverDemo: null, isViewMenuOpen: false, look: LOOK, ...over,
  });
};

test("no redraw: the same world read twice into fresh objects gives the same key", () => {
  assert.equal(keyOf({ rows: rowsOf() }), keyOf({ rows: rowsOf() }));
});

test("no redraw: a terminal's output and a store write the tree does not read leave the key alone", () => {
  // Output moves a terminal's screen and its last-output time, neither of which the tree draws.
  const busy = rowsOf({ edit: (input) => ({ ...input, terminals: input.terminals.map((t) => ({ ...t, output_ms: NOW + 5_000 })) }) });
  assert.equal(keyOf({ rows: busy }), keyOf());
});

test("redraw: an agent's status change", () => {
  const done = rowsOf({ edit: (input) => ({ ...input, terminals: input.terminals.map((t) => (t.address === "t44" ? { ...t, status: "done" } : t)) }) });
  assert.notEqual(keyOf({ rows: done }), keyOf());
});

test("redraw: the view control's menu opens or closes", () => {
  assert.notEqual(keyOf({ isViewMenuOpen: true }), keyOf());
});

test("redraw: both views, a fold and the tree lines they move", () => {
  const merged = rowsOf({ side: SIDE.merged });
  const sections = rowsOf({ side: SIDE.sections });
  assert.notEqual(keyOf({ rows: merged }), keyOf({ rows: sections }));
  const fold = { ...getStoreDefault("fold"), "ld:t41": true };
  const folded = rowsOf({ fold });
  // Folding the lead drops its children's rows and their guides.
  assert.ok(folded.length < merged.length);
  assert.notEqual(keyOf({ rows: folded, fold }), keyOf());
});

test("redraw: a nested worktree space and its team appear under their checkout", () => {
  const fold = { ...getStoreDefault("fold"), [FOLD.spaces]: false };
  const plain = rowsOf({ fold });
  const nested = rowsOf({ fold, started: WT_STARTED });
  assert.ok(nested.some((r) => r.key.includes("t90")), "the worktree's lead has a row");
  assert.notEqual(keyOf({ rows: nested, fold }), keyOf({ rows: plain, fold }));
});

test("redraw: the keyboard takes the tree, then moves its row", () => {
  const rows = rowsOf();
  const stop = getTreeStop({ rows, stop: null });
  const off = keyOf({ rows });
  const on = keyOf({ rows, isKeyOn: true, keyRow: stop });
  assert.notEqual(on, off);
  const next = stepTree({ rows, key: stop, step: "next" });
  assert.ok(next && next !== stop);
  assert.notEqual(keyOf({ rows, isKeyOn: true, keyRow: next }), on);
});

test("redraw: hover, selection, rename and naming a view", () => {
  const base = keyOf();
  assert.notEqual(keyOf({ hovered: "row-ag-t42" }), base);
  assert.notEqual(keyOf({ selIds: ["t42", "t43"] }), base);
  assert.notEqual(keyOf({ renameId: "t42" }), base);
  assert.notEqual(keyOf({ namingView: { id: "v1", at: NOW }, viewNameId: "v1" }), base);
  assert.notEqual(keyOf({ hoverDemo: "ag-t43" }), base);
});

test("redraw: a drag as it is picked up, moves, finds a target, and the settle mark after the drop", () => {
  const held = { id: "t46", x: 60, y: 80, width: 300, at: null };
  const base = keyOf();
  const picked = keyOf({ held });
  assert.notEqual(picked, base);
  const moved = keyOf({ held: { ...held, y: 120 } });
  assert.notEqual(moved, picked, "the hint follows the pointer");
  const over = keyOf({ held: { ...held, y: 120, at: { key: "ag-t41", drop: { isOk: true } } } });
  assert.notEqual(over, moved, "a target lights");
  const refused = keyOf({ held: { ...held, y: 120, at: { key: "ag-t41", drop: { isOk: false } } } });
  assert.notEqual(refused, over, "a refused drop shows its own hint and pointer");
  const lit = keyOf({ settle: { id: "t46", isFading: false } });
  assert.notEqual(lit, base);
  assert.notEqual(keyOf({ settle: { id: "t46", isFading: true } }), lit);
});

test("redraw: search results, ports, the crown setting and the theme", () => {
  const base = keyOf();
  const search = { query: "clean", tokens: [] };
  assert.notEqual(keyOf({ rows: rowsOf({ search }) }), base);
  assert.notEqual(keyOf({ ports: { t50: [4444, 5173] } }), base);
  assert.notEqual(keyOf({ icons: "astronauts" }), base);
  assert.notEqual(keyOf({ look: "#fff|#111|false" }), base);
  assert.notEqual(keyOf({ look: "#111|#eee|true" }), base, "reduced motion");
});
