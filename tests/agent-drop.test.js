import { test } from "node:test";
import assert from "node:assert/strict";
import { getDrop, getAgentSpace } from "../gh44-omnia/mods/gh44-agents/drop.js";
import { getSubRowSiblings } from "../gh44-omnia/mods/gh44-agents/leads.js";

// Leads L, M (space s1) and N (s2) on this computer; L has a, b, c under it (hc parent); x (s1) and
// y (s2) have no lead.
const TERMINALS = [
  { address: "L", labels: {} },
  { address: "M", labels: {} },
  { address: "N", labels: {} },
  { address: "a", parent: "L", labels: {} },
  { address: "b", parent: "L", labels: {} },
  { address: "c", parent: "L", labels: {} },
  { address: "x", labels: {} },
  { address: "y", labels: {} },
  { address: "a1", parent: "a", labels: {} },
];
const SPACE_OF = { L: "s1", M: "s1", N: "s2", a: "s1", b: "s1", c: "s1", x: "s1", y: "s2" };
const SPACES = [
  { id: "s1", name: "One", machine: null, parent: null },
  { id: "s2", name: "Two", machine: null, parent: null },
];
const VIEWS = [{ id: "v1", name: "Sprint", sections: [
  { id: "r", name: "Review", color: "ansi4", parentId: null },
  { id: "d", name: "Done", color: "ansi2", parentId: null },
  { id: "r1", name: "Inner", color: "ansi3", parentId: "r" },
] }];
const REVIEW = { viewId: "v1", sectionId: "r", name: "Review", isUnsorted: false, rows: [{ address: "x", rank: 1 }, { address: "a", rank: 2 }] };
const nameOf = (address) => ({ L: "Lead L", M: "Lead M", N: "Lead N" })[address] ?? address;
const spaceOf = (address) => SPACE_OF[address] ?? null;
const ctx = { terminals: TERMINALS, spaces: SPACES, views: VIEWS, nameOf, spaceOf };

const agent = (address, lead = null) => ({ kind: "agent", address, lead });
const LEAD_L = { address: "L", name: "Lead L" };
const sectionGroup = (id) => ({ kind: "section", viewId: "v1", id, groupId: `section:${id}`, title: id });
const spaceGroup = (id) => ({ kind: "space", id, groupId: `space:${id}`, title: id });
const SIBLINGS = [{ id: "a", rank: 1 }, { id: "b", rank: 2 }, { id: "c", rank: 3 }];

test("a section's header dragged over an agent's row in a custom view is refused", () => {
  const source = { kind: "group", item: sectionGroup("d") };
  const drop = getDrop({ ...ctx, source, target: { kind: "sectionSlot", section: REVIEW, slot: 1 } });
  assert.equal(drop.status, "refused");
  assert.equal(drop.reason, "notHeader");
});

test("a header dragged over a lead's row, a rank slot or a header that doesn't reorder is refused", () => {
  const source = { kind: "group", item: spaceGroup("s1") };
  for (const target of [
    { kind: "lead", to: "L" },
    { kind: "rankSlot", rows: SIBLINGS, slot: 1, to: null, space: "s1" },
    { kind: "header", section: null, group: null },
  ]) assert.equal(getDrop({ ...ctx, source, target }).status, "refused", target.kind);
});

test("a section's header on a sibling section's header moves it; on a space's or a nested section's it is refused", () => {
  const source = { kind: "group", item: sectionGroup("r") };
  assert.deepEqual(getDrop({ ...ctx, source, target: { kind: "header", section: null, group: sectionGroup("d") } }),
    { status: "move", move: { kind: "sectionOrder", viewId: "v1", sectionId: "r", to: 1 }, text: "Move after d" });
  assert.equal(getDrop({ ...ctx, source, target: { kind: "header", section: null, group: sectionGroup("r1") } }).status, "refused");
  assert.equal(getDrop({ ...ctx, source, target: { kind: "header", section: null, group: spaceGroup("s2") } }).status, "refused");
  assert.equal(getDrop({ ...ctx, source, target: { kind: "header", section: null, group: sectionGroup("r") } }).status, "refused");
});

test("a space's header on another space's header is one space.move", () => {
  assert.deepEqual(getDrop({ ...ctx, source: { kind: "group", item: spaceGroup("s1") }, target: { kind: "header", section: null, group: spaceGroup("s2") } }),
    { status: "move", move: { kind: "space", id: "s1", index: 2 }, text: "Move after s2" });
});

test("an agent on a lead moves under it; on its own lead or its own agent it is refused", () => {
  assert.deepEqual(getDrop({ ...ctx, source: agent("x"), target: { kind: "lead", to: "M" } }),
    { status: "move", move: { kind: "lead", agent: "x", to: "M" }, text: "Move under Lead M" });
  assert.equal(getDrop({ ...ctx, source: agent("a"), target: { kind: "lead", to: "L" } }).reason, "same");
  assert.equal(getDrop({ ...ctx, source: agent("L"), target: { kind: "lead", to: "L" } }).status, "refused");
});

test("an agent on a plain group header leaves its lead", () => {
  assert.deepEqual(getDrop({ ...ctx, source: agent("a"), target: { kind: "header", section: null, group: null } }),
    { status: "move", move: { kind: "lead", agent: "a", to: null }, text: "Remove from Lead L" });
  assert.equal(getDrop({ ...ctx, source: agent("x"), target: { kind: "header", section: null, group: null } }).status, "refused");
});

test("an agent on a section's header or between its rows moves into that section; its own place is refused", () => {
  assert.deepEqual(getDrop({ ...ctx, source: agent("b"), target: { kind: "header", section: REVIEW, group: sectionGroup("r") } }),
    { status: "move", move: { kind: "section", agent: "b", viewId: "v1", sectionId: "r", rank: 3 }, text: "Move to Review" });
  assert.deepEqual(getDrop({ ...ctx, source: agent("b"), target: { kind: "sectionSlot", section: REVIEW, slot: 1 } }).move,
    { kind: "section", agent: "b", viewId: "v1", sectionId: "r", rank: 1.5 });
  assert.equal(getDrop({ ...ctx, source: agent("x"), target: { kind: "sectionSlot", section: REVIEW, slot: 1 } }).status, "refused");
});

test("By lead: a lead's agent dragged over a sibling's slot reorders it", () => {
  assert.deepEqual(getDrop({ ...ctx, source: agent("a", LEAD_L), target: { kind: "rankSlot", rows: SIBLINGS, slot: 3, to: null, space: "s1" } }),
    { status: "move", move: { kind: "rank", agent: "a", ranks: [{ id: "a", rank: 4 }] }, text: "Move here" });
  assert.equal(getDrop({ ...ctx, source: agent("a", LEAD_L), target: { kind: "rankSlot", rows: SIBLINGS, slot: 1, to: null, space: "s1" } }).reason, "same");
});

test("a lead's agent is refused anywhere outside its lead's agents", () => {
  const source = agent("a", LEAD_L);
  for (const target of [
    { kind: "lead", to: "M" },
    { kind: "lead", to: "L" },
    { kind: "header", section: null, group: null },
    { kind: "rankSlot", rows: [{ id: "x", rank: null }], slot: 0, to: null, space: "s1" },
    { kind: "rankSlot", rows: [{ id: "M", rank: null }], slot: 0, to: "M", space: "s1" },
  ]) assert.deepEqual(getDrop({ ...ctx, source, target }), { status: "refused", reason: "staysUnder", text: "Stays under Lead L" }, JSON.stringify(target));
});

test("an agent over another group's row: on a lead's row it moves under it, else it is no target here", () => {
  assert.deepEqual(getDrop({ ...ctx, source: agent("x"), target: { kind: "rankSlot", rows: [{ id: "M", rank: null }], slot: 0, to: "M", space: "s1" } }).move,
    { kind: "lead", agent: "x", to: "M" });
  assert.equal(getDrop({ ...ctx, source: agent("x"), target: { kind: "rankSlot", rows: SIBLINGS, slot: 0, to: null, space: "s1" } }).reason, "notSibling");
});

test("an agent never goes to another space: a lead, a row or a space's header there is refused", () => {
  const stays = { status: "refused", reason: "otherSpace", text: "Stays in One" };
  assert.deepEqual(getDrop({ ...ctx, source: agent("x"), target: { kind: "lead", to: "N" } }), stays);
  assert.deepEqual(getDrop({ ...ctx, source: agent("x"), target: { kind: "rankSlot", rows: [{ id: "x", rank: 1 }, { id: "y", rank: 2 }], slot: 2, to: null, space: "s2" } }), stays);
  assert.deepEqual(getDrop({ ...ctx, source: agent("x"), target: { kind: "rankSlot", rows: [{ id: "N", rank: null }], slot: 0, to: "N", space: "s2" } }), stays);
  assert.deepEqual(getDrop({ ...ctx, source: agent("a"), target: { kind: "header", section: null, group: spaceGroup("s2") } }), stays);
});

test("an agent in its own space: its space's header, a same-space lead and a section's header still take it", () => {
  assert.equal(getDrop({ ...ctx, source: agent("a"), target: { kind: "header", section: null, group: spaceGroup("s1") } }).status, "move");
  assert.equal(getDrop({ ...ctx, source: agent("x"), target: { kind: "lead", to: "M" } }).status, "move");
  assert.equal(getDrop({ ...ctx, source: agent("y"), target: { kind: "header", section: REVIEW, group: sectionGroup("r") } }).status, "move");
  assert.equal(getDrop({ ...ctx, source: agent("x"), target: { kind: "rankSlot", rows: [{ id: "x", rank: 1 }, { id: "y", rank: 2 }], slot: 2, to: null, space: "s1" } }).status, "move");
});

test("a section never changes an agent's space: a slot between rows from other spaces takes it", () => {
  const mixed = { ...REVIEW, rows: [{ address: "y", rank: 1 }, { address: "N", rank: 2 }] };
  assert.equal(getDrop({ ...ctx, source: agent("x"), target: { kind: "sectionSlot", section: mixed, slot: 1 } }).status, "move");
});

test("a sub-agent without a pane takes its space from the nearest ancestor that has one", () => {
  assert.equal(getAgentSpace({ address: "a1", terminals: TERMINALS, spaceOf }), "s1");
  assert.equal(getAgentSpace({ address: "zz", terminals: TERMINALS, spaceOf }), null);
  assert.deepEqual(getDrop({ ...ctx, source: agent("a1"), target: { kind: "lead", to: "N" } }), { status: "refused", reason: "otherSpace", text: "Stays in One" });
});

test("in every view a lead's agent stays under its lead: a section's header or slot refuses it too", () => {
  const source = agent("a", LEAD_L);
  const stays = { status: "refused", reason: "staysUnder", text: "Stays under Lead L" };
  assert.deepEqual(getDrop({ ...ctx, source, target: { kind: "header", section: REVIEW, group: sectionGroup("r") } }), stays);
  assert.deepEqual(getDrop({ ...ctx, source, target: { kind: "sectionSlot", section: REVIEW, slot: 0 } }), stays);
});

// Regression (lead t25c, children t25d/t25t/t26k by hc parent, none ranked yet): the siblings a
// sub-row's slot reads come from getSubRowSiblings, and the last one dragged above the first ranks.
test("By lead: unranked hc-parent children of a lead reorder among themselves", () => {
  const rows = getSubRowSiblings({ tree: ["a", "b", "c"].map((address) => ({ address, parent: "L", labels: {} })) }).get("c");
  assert.deepEqual(getDrop({ ...ctx, source: agent("c", LEAD_L), target: { kind: "rankSlot", rows, slot: 0, to: null, space: "s1" } }),
    { status: "move", move: { kind: "rank", agent: "c", ranks: [{ id: "c", rank: 1 }] }, text: "Move here" });
});

// Two levels under a lead: a1 and a2 under a (under L) reorder among themselves; a1 can't go up to
// a's level or out to another lead.
test("a lead's grandchild reorders only among its own parent's children", () => {
  const tree = [
    { address: "a", parent: "L", labels: { "omnia.rank": "1" } },
    { address: "a1", parent: "a", labels: {} },
    { address: "a2", parent: "a", labels: {} },
    { address: "b", parent: "L", labels: { "omnia.rank": "2" } },
  ];
  const siblings = getSubRowSiblings({ tree });
  const source = agent("a1", { address: "a", name: "a" });
  assert.deepEqual(getDrop({ ...ctx, source, target: { kind: "rankSlot", rows: siblings.get("a2"), slot: 2, to: null, space: "s1" } }).move,
    { kind: "rank", agent: "a1", ranks: [{ id: "a2", rank: 1 }, { id: "a1", rank: 2 }] });
  assert.equal(getDrop({ ...ctx, source, target: { kind: "rankSlot", rows: siblings.get("b"), slot: 0, to: null, space: "s1" } }).reason, "staysUnder");
  assert.equal(getDrop({ ...ctx, source, target: { kind: "lead", to: "M" } }).reason, "staysUnder");
});

test("a lead's child never goes to another space: a lead, a row or a header there is refused", () => {
  for (const target of [
    { kind: "lead", to: "N" },
    { kind: "rankSlot", rows: [{ id: "y", rank: null }], slot: 0, to: null, space: "s2" },
    { kind: "header", section: null, group: spaceGroup("s2") },
  ]) assert.equal(getDrop({ ...ctx, source: agent("a", LEAD_L), target }).status, "refused", JSON.stringify(target));
});
