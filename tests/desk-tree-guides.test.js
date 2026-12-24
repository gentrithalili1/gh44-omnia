import { test } from "node:test";
import assert from "node:assert/strict";
import { getSidebarTree, getDeskTerminals, getSpaceParents, getRepoPlace, getMissingMains, withSharedFolders, SIDE, LENS, FOLD } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { withDemoStarts } from "../gh44-omnia/mods/gh44-desk/model/newWork.js";
import { withTreeGuides, TREE_GRID } from "../gh44-omnia/mods/gh44-desk/model/treeGuides.js";
import { getDeskWorld, isProbeSpace } from "../gh44-omnia/mods/gh44-desk/model/world.js";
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

test("merged: a space's teams hang off its tile, a lead's children off its icon, elbows end before the chevron's spot", () => {
  const rows = tree();
  const lead = byKey(rows, "ag-t41").guide;
  // The lead hangs off gh44-omnia's tile; its icon sits after its twisty.
  assert.deepEqual(lead.elbow, { x: headMid, toX: headMid + TREE_GRID.boxGap + TREE_GRID.mark - TREE_GRID.elbowGap, isLast: false });
  assert.equal(lead.inset, headMid + TREE_GRID.boxGap);
  assert.equal(lead.iconPad, TREE_GRID.slotIcon);
  // Its own line drops from under its icon.
  const leadMid = lead.inset + TREE_GRID.slotIcon + TREE_GRID.glyph / 2;
  assert.deepEqual(lead.stub, { x: leadMid, fromY: TREE_GRID.midY + TREE_GRID.glyph / 2 + TREE_GRID.stubGap });
  // Children: off the lead's icon middle, their icons where a chevron would be (gh44-omnia's
  // subRow), the last one ends the line.
  const kids = ["ag-t42", "ag-t43", "ag-t44", "ag-t45"].map((k) => byKey(rows, k).guide);
  for (const g of kids) {
    assert.equal(g.elbow.x, leadMid);
    assert.equal(g.inset, leadMid + TREE_GRID.boxGap);
    assert.equal(g.iconPad, TREE_GRID.subIcon);
    assert.equal(g.elbow.toX, g.inset + TREE_GRID.mark - TREE_GRID.elbowGap);
    // The space's line runs on past them: more of gh44-omnia follows the team.
    assert.deepEqual(g.rails, [headMid]);
    assert.equal(g.stub, null);
  }
  assert.deepEqual(kids.map((g) => g.elbow.isLast), [false, false, false, true]);
  // The space's last item ends its line.
  assert.equal(byKey(rows, "term-t80").guide.elbow.isLast, true);
  // A lone agent beside a lead: its icon where the lead's chevron is, its elbow as long as the lead's.
  const lone = byKey(rows, "ag-t46").guide;
  assert.equal(lone.iconPad, TREE_GRID.subIcon);
  assert.equal(byKey(rows, "term-t80").guide.iconPad, TREE_GRID.subIcon);
  assert.equal(lone.elbow.toX - lone.elbow.x, lead.elbow.toX - lead.elbow.x);
  // Folding gh44-omnia does not move gh44-brain's rows.
  const brain = byKey(rows, "ag-t61").guide;
  assert.equal(brain.iconPad, TREE_GRID.subIcon);
  const folded = tree({ fold: { ...getStoreDefault("fold"), [FOLD.mergedSpace("omnia")]: true } });
  assert.deepEqual(byKey(folded, "ag-t61").guide, brain);
  assert.equal(byKey(rows, "sp-omnia").guide.stub.x, headMid);
});

test("every elbow has one width, at every level and on every kind of row", () => {
  for (const rows of [wtTree(), wtTree({ side: SIDE.sections }), tree(), tree({ side: SIDE.sections }), tree({ isNested: true }), tree({ side: SIDE.sections, lens: LENS.status }), tree({ side: SIDE.sections, lens: LENS.lead })]) {
    const widths = new Set(rows.flatMap((r) => (r.guide.elbow ? [r.guide.elbow.toX - r.guide.elbow.x] : [])));
    assert.deepEqual([...widths], [TREE_GRID.boxGap + TREE_GRID.mark - TREE_GRID.elbowGap]);
  }
});

test("a guided row's icon sits one gap after its line: at the chevron's spot without one, a slot further with one", () => {
  const kinds = new Set();
  const open = { ...getStoreDefault("fold"), [FOLD.spaces]: false };
  for (const rows of [wtTree(), wtTree({ side: SIDE.sections, fold: open }), tree({ isNested: true }), tree({ side: SIDE.sections, fold: open }), tree({ side: SIDE.sections, lens: LENS.status }), tree({ side: SIDE.sections, lens: LENS.lead })]) {
    for (const r of rows.filter((x) => x.guide.elbow && ["space", "worktree", "agent", "terminal", "closed"].includes(x.kind))) {
      kinds.add(r.kind);
      assert.equal(r.guide.iconPad, r.hasTwisty ? TREE_GRID.slotIcon : TREE_GRID.subIcon, r.key);
    }
  }
  for (const kind of ["space", "worktree", "agent", "terminal"]) assert.ok(kinds.has(kind), kind);
});

test("no fill covers a line: every row's box starts right of the lines that cross it", () => {
  for (const rows of [wtTree(), wtTree({ side: SIDE.sections }), tree(), tree({ side: SIDE.sections }), tree({ isNested: true }), tree({ side: SIDE.sections, fold: { ...getStoreDefault("fold"), [FOLD.spaces]: false } })]) {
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
  // Its icon sits after its twisty; a sibling's stays where it was (per row, as gh44-omnia).
  assert.equal(mid.guide.iconPad, TREE_GRID.slotIcon);
  assert.equal(byKey(rows, "ag-t42").guide.iconPad, TREE_GRID.subIcon);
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

test("sections: machine > space > worktree all on lines", () => {
  const rows = tree({ side: SIDE.sections, fold: { ...getStoreDefault("fold"), [FOLD.spaces]: false } });
  const space = byKey(rows, "sp-omnia").guide;
  assert.equal(space.elbow.x, headMid);
  const wts = rows.filter((r) => r.kind === "worktree" && r.space === "omnia");
  assert.ok(wts.length > 1);
  const spaceMid = space.inset + space.iconPad + TREE_GRID.glyph / 2;
  for (const w of wts) assert.equal(w.guide.elbow.x, spaceMid);
  assert.equal(wts.at(-1).guide.elbow.isLast, true);
});

test("By status: each group's head wears its status's square, its teams hang off it, a lead's team off the lead (gh44-agents)", () => {
  const rows = tree({ side: SIDE.sections, lens: LENS.status });
  const heads = rows.filter((r) => r.kind === "stateGroup" && r.key.startsWith("st-"));
  assert.ok(heads.length > 1);
  for (const head of heads) {
    assert.equal(head.hasTile, true);
    assert.equal(typeof head.mark, "string");
    const at = rows.indexOf(head);
    const end = rows.findIndex((r, i) => i > at && r.kind !== "agent");
    const tops = rows.slice(at + 1, end === -1 ? undefined : end).filter((r) => !r.isChild);
    assert.ok(tops.length > 0, head.key);
    assert.equal(head.guide.stub?.x, headMid);
    for (const k of tops) {
      assert.equal(k.guide.elbow?.x, headMid);
      assert.equal(k.guide.inset, headMid + TREE_GRID.boxGap);
      assert.equal(k.guide.iconPad, k.hasTwisty ? TREE_GRID.slotIcon : TREE_GRID.subIcon);
    }
    assert.equal(tops.at(-1).guide.elbow.isLast, true);
  }
  assert.equal(byKey(rows, "st-needs")?.mark, "needs");
  // Omnia redesign's team: its children hang off the lead's icon, as in By space.
  const lead = byKey(rows, "st-needs-t41").guide;
  const leadMid = lead.inset + TREE_GRID.slotIcon + TREE_GRID.glyph / 2;
  assert.deepEqual(lead.stub, { x: leadMid, fromY: TREE_GRID.midY + TREE_GRID.glyph / 2 + TREE_GRID.stubGap });
  for (const k of ["st-needs-t42", "st-needs-t45"]) assert.equal(byKey(rows, k).guide.elbow.x, leadMid);
  // learn tidy follows the team, so the group's line runs past the children.
  assert.deepEqual(byKey(rows, "st-needs-t42").guide.rails, [headMid]);
});

test("By leader: a lead's team hangs off its icon, the lone agents off No lead's mark (gh44-agents By lead)", () => {
  const rows = tree({ side: SIDE.sections, lens: LENS.lead });
  const lead = byKey(rows, "ld-t41").guide;
  assert.equal(lead.elbow, null, "a lead is a head of its own");
  const leadMid = lead.inset + lead.iconPad + TREE_GRID.glyph / 2;
  assert.equal(lead.stub.x, leadMid);
  for (const k of ["ld-t42", "ld-t43", "ld-t44", "ld-t45"]) assert.equal(byKey(rows, k).guide.elbow.x, leadMid);
  assert.equal(byKey(rows, "ld-t45").guide.elbow.isLast, true);
  const noLead = byKey(rows, "ld-none");
  assert.equal(noLead.guide.stub.x, headMid);
  const lone = rows.slice(rows.indexOf(noLead) + 1).filter((r) => r.kind === "agent");
  assert.ok(lone.length > 1);
  for (const r of lone) {
    assert.equal(r.guide.elbow.x, headMid);
    assert.equal(r.guide.iconPad, TREE_GRID.subIcon);
  }
  assert.equal(lone.at(-1).guide.elbow.isLast, true);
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

// Round 5: a worktree's space under its checkout's (r5-tree-original-omnia.png).
const WT = { id: "demo-wt", index: 5, name: "tree-lines", branch: "tree-lines", machine: null, parent: "omnia" };
const wtAgent = (address, name, parent, n) => ({
  address, name, parent: parent ?? null, state: "live", status: "working", report: null, status_ms: NOW, turn: 1, program: { agent: true },
  labels: { "herdr.space": WT.id, ...(n ? { "omnia.n": String(n) } : { "omnia.role": "lead" }) },
});
const WT_STARTED = [{ ...wtAgent("t90", "Tree lines"), newSpace: WT }, wtAgent("t91", "guides", "t90", 1), wtAgent("t92", "crown", "t90", 2)];
const wtTree = ({ side = SIDE.merged, fold = { ...getStoreDefault("fold"), [FOLD.spaces]: false } } = {}) => {
  const input = withDemoStarts({ input: getDemoInput({ now: NOW }), started: WT_STARTED });
  const extras = getDemoSidebar({ started: WT_STARTED });
  return getSidebarTree({
    side, world: getDeskWorld(input), terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git,
    fold, tab: null, unseen: null, lens: LENS.spaces, search: null, views: [],
  });
};

test("worktree spaces: git's repo and linked flag name a worktree's checkout space, on the same machine", () => {
  assert.deepEqual(getRepoPlace({ on: null, text: "/r/app/.git\n/r/app\n" }), { repo: JSON.stringify([null, "/r/app/.git"]), isLinked: false, top: "/r/app" });
  assert.deepEqual(getRepoPlace({ on: "mini", text: "/r/app/.git\n/w/app/feat\n" }), { repo: JSON.stringify(["mini", "/r/app/.git"]), isLinked: true, top: "/w/app/feat" });
  assert.deepEqual(getRepoPlace({ on: null, text: "" }), { repo: null, isLinked: false, top: null });
  const repo = JSON.stringify([null, "/r/app/.git"]);
  const spaces = [{ id: "main" }, { id: "feat" }, { id: "lone" }, { id: "other" }];
  const git = {
    main: { repo, isLinked: false }, feat: { repo, isLinked: true },
    lone: { repo: JSON.stringify([null, "/r/x/.git"]), isLinked: true }, other: { repo: JSON.stringify(["mini", "/r/app/.git"]), isLinked: true },
  };
  // lone's checkout has no space; other's repo is on another machine.
  assert.deepEqual(getSpaceParents({ spaces, git }), { feat: "main" });
  assert.deepEqual(getSpaceParents({ spaces }), {});
});

test("worktree spaces: a demo start brings its space, once", () => {
  const input = withDemoStarts({ input: getDemoInput({ now: NOW }), started: WT_STARTED });
  assert.equal(input.spaces.filter((s) => s.id === WT.id).length, 1);
  assert.deepEqual(getDemoSidebar({ started: WT_STARTED }).git[WT.id], { repo: getDemoSidebar().git.omnia.repo, isLinked: true });
});

test("worktree spaces nest: space > worktree (branch, count) > lead > children, in Merged and both By space sections", () => {
  const merged = wtTree();
  const keys = merged.map((r) => r.key);
  const wt = byKey(merged, "sp-demo-wt");
  assert.equal(wt.isWorktree, true);
  assert.equal(wt.depth, 1);
  assert.equal(wt.count, 3);
  // After gh44-omnia's own rows, last under it, and not on top any more.
  assert.equal(keys.indexOf("sp-demo-wt"), keys.indexOf("term-t80") + 1);
  assert.equal(keys.filter((k) => k === "sp-demo-wt").length, 1);
  assert.equal(byKey(merged, "sp-omnia").count, 6 + 3);
  // The lines: the worktree hangs off gh44-omnia's tile, the lead off the branch, the children off the lead.
  assert.equal(wt.guide.elbow.x, headMid);
  assert.equal(wt.guide.elbow.isLast, true);
  const lead = byKey(merged, "ag-t90");
  assert.equal(lead.isLead, true);
  assert.equal(lead.guide.elbow.x, wt.guide.inset + headMid);
  const leadMid = lead.guide.inset + TREE_GRID.slotIcon + TREE_GRID.glyph / 2;
  assert.deepEqual(["ag-t91", "ag-t92"].map((k) => byKey(merged, k).guide.elbow.x), [leadMid, leadMid]);
  // The worktree's lead keeps other leads' children compact.
  assert.equal(byKey(merged, "ag-t42").guide.iconPad, TREE_GRID.mark);
  // Sections: Agents · By space nests it the same way; Spaces lists it as its checkout's worktree row.
  const sections = wtTree({ side: SIDE.sections });
  assert.equal(byKey(sections, "as-demo-wt").isWorktree, true);
  assert.ok(byKey(sections, "ag-t91").guide.elbow);
  assert.equal(sections.filter((r) => r.kind === "space" && r.space === WT.id).length, 0);
  assert.equal(byKey(sections, "wt-omnia-tree-lines").space, WT.id);
  // Folding the worktree hides its team only.
  const folded = wtTree({ fold: { ...getStoreDefault("fold"), [FOLD.mergedSpace(WT.id)]: true } });
  assert.equal(byKey(folded, "ag-t90"), undefined);
  assert.ok(byKey(folded, "ag-t41"));
});

test("round 8: two spaces on one worktree folder show as one row, with the agents and terminals of both", () => {
  const repo = JSON.stringify([null, "/r/app/.git"]);
  const sp = (id) => ({ id, name: "omnia-v2", branch: null, machine: "local", hue: "#000", index: 0 });
  const world = { spaces: [sp("main"), sp("wt"), sp("again"), sp("elsewhere")], members: [{ id: "t1", space: "wt" }, { id: "t2", space: "again" }, { id: "t3", space: null }], now: NOW };
  const git = {
    main: { repo, isLinked: false, top: "/r/app" }, wt: { repo, isLinked: true, top: "/w/omnia-v2" },
    again: { repo, isLinked: true, top: "/w/omnia-v2" }, elsewhere: { repo, isLinked: true, top: "/w/other" },
  };
  const out = withSharedFolders({ world: /** @type {any} */ (world), git, terminals: /** @type {any} */ ([{ id: "z", space: "again" }]) });
  assert.deepEqual(out.world.spaces.map((s) => s.id), ["main", "wt", "elsewhere"]);
  assert.deepEqual(out.world.members.map((m) => m.space), ["wt", "wt", null]);
  assert.deepEqual(out.terminals.map((t) => t.space), ["wt"]);
  // Main checkouts are never folded: two spaces at home or on one repo stay apart.
  const same = { world: /** @type {any} */ (world), git: { main: git.main, wt: { ...git.main } } };
  assert.equal(withSharedFolders(same), same);
});

test("round 8: the render checks' scratch spaces stay out of the live sidebar: desk-shot by name, or only probes in it", () => {
  const panes = [{ tab: "a", terminal: "t1", app: "probe" }, { tab: "b", terminal: "t2", app: "claude-code" }, { tab: "b", terminal: "t3", app: "probe" }, { tab: "c", terminal: null, app: null }];
  assert.equal(isProbeSpace({ space: { name: "omnia-v2", tabs: [{ id: "a" }] }, panes }), true);
  assert.equal(isProbeSpace({ space: { name: "omnia-v2", tabs: [{ id: "b" }] }, panes }), false);
  assert.equal(isProbeSpace({ space: { name: "desk-shot", tabs: [] }, panes }), true);
  assert.equal(isProbeSpace({ space: { name: "desk-shot-r4side", tabs: [] }, panes }), true);
  assert.equal(isProbeSpace({ space: { name: "desk-shotgun", tabs: [{ id: "c" }] }, panes }), false);
});

test("round 7 item 5: a worktree whose main checkout has no space asks for it, once a repo; a bare repo's does not", () => {
  const repo = (common) => JSON.stringify([null, common]);
  const spaces = [{ id: "wt1", machine: null }, { id: "wt2", machine: null }, { id: "bare", machine: "mini" }, { id: "web", machine: null }, { id: "wt3", machine: null }];
  const git = {
    wt1: { repo: repo("/c/gh44-omnia/.git"), isLinked: true },
    wt2: { repo: repo("/c/gh44-omnia/.git"), isLinked: true },
    bare: { repo: repo("/c/tools.git"), isLinked: true },
    web: { repo: repo("/c/web/.git"), isLinked: false },
    wt3: { repo: repo("/c/web/.git"), isLinked: true },
  };
  assert.deepEqual(getMissingMains({ spaces, git }), [{ key: repo("/c/gh44-omnia/.git"), folder: "/c/gh44-omnia", machine: null }]);
  assert.deepEqual(getMissingMains({ spaces, git: {} }), []);
});
