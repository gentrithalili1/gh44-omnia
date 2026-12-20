import { test } from "node:test";
import assert from "node:assert/strict";
import { getSidebarTree, getDeskTerminals, SIDE, LENS, FOLD } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { withTreeGuides, TREE_GRID } from "../gh44-omnia/mods/gh44-desk/model/treeGuides.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";

const NOW = 1_800_000_000_000;
// A child of 2 · clean-view, so the demo team has three generations.
const GRANDCHILD = {
  address: "t49", name: "readview", parent: "t43", state: "live", status: "working", report: null, status_ms: NOW, turn: 1,
  labels: { "omnia.n": "1" }, program: { agent: true },
};

/** @param {{ side?: string, lens?: string, fold?: Record<string, boolean>, isNested?: boolean }} [opts] */
const tree = ({ side = SIDE.merged, lens = LENS.spaces, fold = getStoreDefault("fold"), isNested = false } = {}) => {
  const base = getDemoInput({ now: NOW });
  const input = isNested ? { ...base, terminals: [...base.terminals, GRANDCHILD] } : base;
  const extras = getDemoSidebar();
  return getSidebarTree({
    side, world: getDeskWorld(input), terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git,
    fold, tab: null, unseen: null, lens, search: null, views: [],
  });
};
const byKey = (rows, key) => rows.find((r) => r.key === key);
const headMid = TREE_GRID.headMark + TREE_GRID.headMarkSize / 2;

test("merged: a space's teams hang off its tile, a lead's children off its icon, elbows end before the first mark", () => {
  const rows = tree();
  const lead = byKey(rows, "ag-t41").guide;
  // The lead hangs off gh44-omnia's tile; its siblings keep the twisty slot (it has one).
  assert.deepEqual(lead.elbow, { x: headMid, toX: headMid + TREE_GRID.boxGap + TREE_GRID.mark - TREE_GRID.elbowGap, isLast: false });
  assert.equal(lead.inset, headMid + TREE_GRID.boxGap);
  assert.equal(lead.iconPad, TREE_GRID.slotIcon);
  // Its own line drops from under its icon.
  const leadMid = lead.inset + TREE_GRID.slotIcon + TREE_GRID.glyph / 2;
  assert.deepEqual(lead.stub, { x: leadMid, fromY: TREE_GRID.midY + TREE_GRID.glyph / 2 + TREE_GRID.stubGap });
  // Children: off the lead's icon middle, their icons where a twisty would be, the last one ends the line.
  const kids = ["ag-t42", "ag-t43", "ag-t44", "ag-t45"].map((k) => byKey(rows, k).guide);
  for (const g of kids) {
    assert.equal(g.elbow.x, leadMid);
    assert.equal(g.inset, leadMid + TREE_GRID.boxGap);
    assert.equal(g.iconPad, TREE_GRID.mark);
    assert.equal(g.elbow.toX, g.inset + g.iconPad - TREE_GRID.elbowGap, "the elbow meets the child's icon");
    // The space's line runs on past them: more of gh44-omnia follows the team.
    assert.deepEqual(g.rails, [headMid]);
    assert.equal(g.stub, null);
  }
  assert.deepEqual(kids.map((g) => g.elbow.isLast), [false, false, false, true]);
  // The space's last item ends its line.
  assert.equal(byKey(rows, "term-t80").guide.elbow.isLast, true);
  // A lone agent beside a lead keeps the slot; its elbow runs on to its icon.
  const lone = byKey(rows, "ag-t46").guide;
  assert.equal(lone.iconPad, TREE_GRID.slotIcon);
  assert.equal(lone.elbow.toX, lone.inset + TREE_GRID.slotIcon - TREE_GRID.elbowGap);
  // Every level lines its icons up across spaces: gh44-brain has no lead, gh44-omnia does.
  assert.equal(byKey(rows, "ag-t61").guide.inset + byKey(rows, "ag-t61").guide.iconPad, lone.inset + lone.iconPad);
  assert.equal(byKey(rows, "sp-omnia").guide.stub.x, headMid);
});

test("no fill covers a line: every row's box starts right of the lines that cross it", () => {
  for (const rows of [tree(), tree({ side: SIDE.sections }), tree({ isNested: true }), tree({ side: SIDE.sections, fold: { ...getStoreDefault("fold"), [FOLD.spaces]: false } })]) {
    for (const r of rows) {
      const g = r.guide;
      const lines = [...g.rails, ...(g.elbow ? [g.elbow.x] : [])];
      for (const x of lines) assert.ok(g.inset > x + 0.5, `${r.key}: box at ${g.inset}, line at ${x}`);
    }
  }
});

test("nested: a child with children carries a twisty and a crown, its children hang off its icon", () => {
  const rows = tree({ isNested: true });
  const mid = byKey(rows, "ag-t43");
  assert.equal(mid.nest, 1);
  assert.equal(mid.isLead, true, "a lead wears the crown");
  assert.equal(mid.hasTwisty, true);
  // Its level now keeps the twisty slot, so every child's icon lines up with its.
  assert.equal(mid.guide.iconPad, TREE_GRID.slotIcon);
  assert.equal(byKey(rows, "ag-t42").guide.iconPad, TREE_GRID.slotIcon);
  const grand = byKey(rows, "ag-t49");
  assert.equal(grand.nest, 2);
  const midMid = mid.guide.inset + TREE_GRID.slotIcon + TREE_GRID.glyph / 2;
  assert.equal(grand.guide.elbow.x, midMid);
  assert.equal(grand.guide.elbow.isLast, true);
  // The lead's line (more children follow) and the space's line run past the grandchild.
  const leadG = byKey(rows, "ag-t41").guide;
  assert.deepEqual(grand.guide.rails, [headMid, leadG.inset + TREE_GRID.slotIcon + TREE_GRID.glyph / 2]);
  // Folding the child hides its own children only.
  const folded = tree({ isNested: true, fold: { ...getStoreDefault("fold"), [FOLD.lead("t43")]: true } });
  assert.equal(byKey(folded, "ag-t49"), undefined);
  assert.ok(byKey(folded, "ag-t44"));
  assert.equal(byKey(folded, "ag-t43").guide.stub, null);
});

test("sections: machine > space > worktree all on lines; flat lists keep the 18px indent and draw none", () => {
  const rows = tree({ side: SIDE.sections, fold: { ...getStoreDefault("fold"), [FOLD.spaces]: false } });
  const space = byKey(rows, "sp-omnia").guide;
  assert.equal(space.elbow.x, headMid);
  const wts = rows.filter((r) => r.kind === "worktree" && r.space === "omnia");
  assert.ok(wts.length > 1);
  const spaceMid = space.inset + space.iconPad + TREE_GRID.glyph / 2;
  for (const w of wts) assert.equal(w.guide.elbow.x, spaceMid);
  assert.equal(wts.at(-1).guide.elbow.isLast, true);
  // By status: flat rows under a head with no mark.
  const status = tree({ side: SIDE.sections, lens: LENS.status });
  for (const r of status.filter((x) => x.kind === "agent")) {
    assert.equal(r.guide.elbow, null);
    assert.equal(r.guide.inset, r.depth * TREE_GRID.indent);
  }
});

test("an empty hint sits on the grid but takes no elbow, and its parent no stub", () => {
  const rows = withTreeGuides([
    { kind: "group", key: "g", depth: 0 },
    { kind: "empty", key: "e", depth: 1 },
  ]);
  assert.equal(rows[1].guide.elbow, null);
  assert.equal(rows[1].guide.inset, headMid + TREE_GRID.boxGap);
  assert.equal(rows[0].guide.stub, null);
});
