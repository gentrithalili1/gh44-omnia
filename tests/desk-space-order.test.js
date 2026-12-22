import { test } from "node:test";
import assert from "node:assert/strict";
import { sortBySaved, getSlotDrop, readSpaceOrder } from "../gh44-omnia/mods/gh44-desk/model/spaceOrder.js";
import { getOrderDrop } from "../gh44-omnia/mods/gh44-desk/model/drop.js";
import { getSidebarTree, getDeskTerminals, SIDE } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";

const H = 32;
const TOP = { y: 12, height: H };
const BOTTOM = { y: 20, height: H };
const REPO = JSON.stringify(["local", "/c/frontend/.git"]);

// The screenshot's space: frontend with two agents, a terminal, and the worktree THU-5508 (one agent);
// lead: the first agent leads one more.
const setup = ({ order = {}, hasLead = false } = {}) => {
  const demo = getDeskWorld(getDemoInput({ now: Date.UTC(2026, 11, 22) }));
  const solo = { ...demo.members.find((m) => m.id === "t46"), lead: null, isPinned: false, isLeadRole: false };
  const member = (id, space, lead = null) => ({ ...solo, id, name: id, label: id, root: lead ?? id, lead, space });
  const space = (id, index) => ({ ...demo.spaces[0], id, name: id, machine: "local", index });
  const world = {
    ...demo, spaces: [space("frontend", 0), space("wt", 1), space("other", 2)],
    members: [member("a1", "frontend"), ...(hasLead ? [member("c1", "frontend", "a1")] : []), member("a2", "frontend"), member("w1", "wt"), member("o1", "other")],
  };
  const git = { frontend: { repo: REPO, isLinked: false, top: "/c/frontend" }, wt: { repo: REPO, isLinked: true, top: "/w/wt" } };
  const terminals = [{ id: "x1", name: "shell", cmd: "zsh", space: "frontend", machine: "local" }];
  const rows = getSidebarTree({ side: SIDE.merged, world, git, terminals, fold: {}, order });
  return { rows, world, keys: rows.map((r) => r.key) };
};
const drop = (s, drag, over, spot) => getOrderDrop({ rows: s.rows, drag, over, spot, members: s.world.members });
const orderOf = (d) => d?.drop.action?.order ?? null;

test("until a drag: agents, terminals, worktrees", () => {
  assert.deepEqual(setup().keys, ["sp-frontend", "ag-a1", "ag-a2", "term-x1", "sp-wt", "ag-w1", "sp-other", "ag-o1"]);
});

test("a saved order mixes the kinds, and a worktree or lead carries its rows", () => {
  const s = setup({ hasLead: true, order: { frontend: ["sp-wt", "term-x1", "ag-a1", "ag-a2"] } });
  assert.deepEqual(s.keys, ["sp-frontend", "sp-wt", "ag-w1", "term-x1", "ag-a1", "ag-c1", "ag-a2", "sp-other", "ag-o1"]);
  assert.equal(s.rows.find((r) => r.key === "ag-a2").guide.elbow.isLast, true);
  assert.equal(s.rows.find((r) => r.key === "sp-wt").guide.elbow.isLast, false);
});

test("rows the order does not know follow their natural neighbour; gone ones are skipped", () => {
  const items = ["a1", "a2", "x1", "w"].map((key) => ({ key }));
  const keys = (saved) => sortBySaved({ items, saved }).map((i) => i.key);
  assert.deepEqual(keys(["w", "gone", "x1", "a1"]), ["w", "x1", "a1", "a2"]);
  assert.deepEqual(keys(["w", "x1"]), ["a1", "a2", "w", "x1"]);
  assert.deepEqual(keys(["w", "w", "a1"]), ["w", "a1", "a2", "x1"]);
  assert.deepEqual(keys(undefined), ["a1", "a2", "x1", "w"]);
  assert.deepEqual(readSpaceOrder({ a: ["x"], b: 3 }), { a: ["x"] });
  assert.deepEqual(readSpaceOrder(null), {});
});

test("every kind lands before or after every other kind", () => {
  const s = setup();
  assert.deepEqual(orderOf(drop(s, { kind: "terminal", id: "x1" }, "ag-a1", TOP)), ["term-x1", "ag-a1", "ag-a2", "sp-wt"]);
  assert.deepEqual(orderOf(drop(s, { id: "a1" }, "term-x1", BOTTOM)), ["ag-a2", "term-x1", "ag-a1", "sp-wt"]);
  assert.deepEqual(orderOf(drop(s, { kind: "space", id: "wt" }, "ag-a1", TOP)), ["sp-wt", "ag-a1", "ag-a2", "term-x1"]);
  assert.deepEqual(orderOf(drop(s, { id: "a2" }, "sp-wt", TOP)), ["ag-a1", "term-x1", "ag-a2", "sp-wt"]);
  const after = drop(s, { id: "a1" }, "sp-wt", BOTTOM);
  assert.deepEqual(orderOf(after), ["ag-a2", "term-x1", "sp-wt", "ag-a1"]);
  // After an open worktree is after its rows: the line shows under the last one.
  assert.equal(after.lineKey, "ag-w1");
  assert.equal(after.drop.line, "bottom");
});

test("its own place says so; its own row, another space and a row inside a worktree are left to the other rules", () => {
  const s = setup();
  const same = drop(s, { id: "a1" }, "ag-a2", TOP);
  assert.deepEqual([same.drop.isOk, same.drop.hint], [false, "Already here"]);
  assert.equal(drop(s, { id: "a1" }, "ag-a1", TOP), null);
  assert.equal(drop(s, { id: "a1" }, "ag-w1", TOP), null);
  assert.equal(drop(s, { id: "a1" }, "ag-o1", TOP), null);
  assert.equal(drop(s, { id: "a1" }, "sp-frontend", TOP), null);
  assert.equal(drop(s, { kind: "space", id: "other" }, "ag-a1", TOP), null);
});

test("an agent goes under a lead, and beside its block only along the block's edges", () => {
  const s = setup({ hasLead: true });
  assert.equal(drop(s, { id: "a2" }, "ag-a1", TOP), null);
  assert.equal(drop(s, { id: "a2" }, "ag-c1", BOTTOM), null);
  assert.deepEqual(orderOf(drop(s, { id: "a2" }, "ag-a1", { y: 3, height: H })), ["ag-a2", "ag-a1", "term-x1", "sp-wt"]);
  const last = setup({ hasLead: true, order: { frontend: ["ag-a2", "term-x1", "sp-wt", "ag-a1"] } });
  const after = drop(last, { id: "a2" }, "ag-c1", { y: 30, height: H });
  assert.deepEqual(orderOf(after), ["term-x1", "sp-wt", "ag-a1", "ag-a2"]);
  assert.equal(after.lineKey, "ag-c1");
  // A terminal goes under no one: anywhere on a lead's block is beside it.
  assert.deepEqual(orderOf(drop(s, { kind: "terminal", id: "x1" }, "ag-c1", TOP)), ["ag-a1", "term-x1", "ag-a2", "sp-wt"]);
  assert.equal(drop(s, { id: "c1" }, "ag-a2", TOP), null);
});

test("the order a drop gives is the order the tree then shows", () => {
  const order = orderOf(drop(setup(), { kind: "space", id: "wt" }, "ag-a2", TOP));
  const s = setup({ order: { frontend: order } });
  assert.deepEqual(s.rows.filter((r) => r.slot === "frontend").map((r) => r.key), order);
  assert.equal(getSlotDrop({ rows: s.rows, source: "nope", over: "ag-a1" }), null);
});

test("a worktree's agent never lands by a row of the space around it", () => {
  const s = setup({ order: { frontend: ["sp-wt", "term-x1", "ag-a1", "ag-a2"] } });
  s.world.members.push({ ...s.world.members.find((m) => m.id === "w1"), id: "w2", root: "w2", name: "w2" });
  const at = s.rows.findIndex((r) => r.key === "ag-w1");
  s.rows.splice(at + 1, 0, { ...s.rows[at], key: "ag-w2", id: "w2" });
  assert.equal(drop(s, { id: "w1" }, "term-x1", TOP), null);
  const inside = drop(s, { id: "w1" }, "ag-w2", BOTTOM);
  assert.deepEqual([orderOf(inside), inside.lineKey], [["ag-w2", "ag-w1"], "ag-w2"]);
});

// A view like the user's By project: sections that mix spaces, one with a subsection.
const viewSetup = ({ order = {} } = {}) => {
  const { world } = setup({ hasLead: true });
  const file = { a1: "s1", a2: "s1", o1: "s1", w1: "sub" };
  world.members = [...world.members, { ...world.members[0], id: "u1", root: "u1", name: "u1", lead: null }, { ...world.members[0], id: "u2", root: "u2", name: "u2", lead: null }]
    .map((m) => ({ ...m, labels: file[m.id] ? { "omnia.section.v": file[m.id] } : {} }));
  const views = [{ id: "v", name: "By project", rest: "show", sections: [
    { id: "s1", name: "One", color: "sky", parentId: null }, { id: "sub", name: "Sub", color: "sky", parentId: "s1" },
  ] }];
  const rows = getSidebarTree({ side: SIDE.sections, world, fold: { "sec:spaces": true, "sec:terms": true }, lens: "v", views, order });
  return { rows, world, keys: rows.filter((r) => r.kind === "agent" || r.kind === "viewSection" || r.kind === "stateGroup").map((r) => r.key) };
};

test("a custom view: teams reorder inside a section and in Unsorted, whatever their space", () => {
  const s = viewSetup();
  assert.deepEqual(s.keys, ["sc-s1", "ag-a1", "ag-c1", "ag-a2", "ag-o1", "sc-sub", "ag-w1", "sc-unsorted-v", "ag-u1", "ag-u2"]);
  const up = drop(s, { id: "o1" }, "ag-a2", TOP);
  assert.deepEqual(orderOf(up), ["ag-a1", "ag-o1", "ag-a2"]);
  const shown = viewSetup({ order: { [up.drop.action.space]: orderOf(up) } });
  assert.deepEqual(shown.keys.slice(0, 7), ["sc-s1", "ag-a1", "ag-c1", "ag-o1", "ag-a2", "sc-sub", "ag-w1"]);
  // The last team's block ends before the subsection.
  const down = drop(s, { id: "a2" }, "ag-o1", BOTTOM);
  assert.deepEqual([orderOf(down), down.lineKey], [["ag-a1", "ag-o1", "ag-a2"], "ag-o1"]);
  assert.deepEqual(orderOf(drop(s, { id: "u2" }, "ag-u1", TOP)), ["ag-u2", "ag-u1"]);
});

test("a custom view: another section is left to the other rules; a lead of another space takes no agent", () => {
  const s = viewSetup();
  for (const over of ["ag-w1", "sc-sub", "sc-s1", "ag-u1"]) assert.equal(drop(s, { id: "a2" }, over, TOP), null);
  assert.equal(drop(s, { id: "a2" }, "ag-a1", TOP), null);
  assert.deepEqual(orderOf(drop(s, { id: "o1" }, "ag-a1", TOP)), ["ag-o1", "ag-a1", "ag-a2"]);
});

test("Sections rows have no slot", () => {
  const input = getDemoInput({ now: Date.UTC(2026, 11, 22) });
  const rows = getSidebarTree({ side: SIDE.sections, world: getDeskWorld(input), terminals: getDeskTerminals(input), fold: {} });
  assert.equal(rows.some((r) => r.slot), false);
});
