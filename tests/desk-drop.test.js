import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getDeskDrop, getDragSource, getLeadMoveSteps, getStepsUndo, getRowTarget, getRowSource, getExpandKey, getLeadMovePlan, addDropDemo, withDemoDrop, readDropDemo, moveDemoSpace,
  isDragStart, isInside, getEdgeDir, getEdgeStep, getHintSpot, getTabDropIndex, DROP_COPY, EDGE_ZONE,
} from "../gh44-omnia/mods/gh44-desk/model/drop.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";

// The comp's world: Omnia redesign (t41) leads 1 · audit … 4 · directions; fix new-agent focus
// (t46) works alone in omnia; State tokens (t51) leads two in theme; learn tidy (t61) in brain.
const members = [
  { id: "t41", name: "Omnia redesign", lead: null, root: "t41", space: "omnia", n: null, labels: {} },
  { id: "t42", name: "audit", lead: "t41", root: "t41", space: "omnia", n: 1, labels: {} },
  { id: "t43", name: "clean-view", lead: "t41", root: "t41", space: "omnia", n: 2, labels: {} },
  { id: "t46", name: "fix new-agent focus", lead: null, root: "t46", space: "omnia", n: null, labels: {} },
  { id: "t51", name: "State tokens", lead: null, root: "t51", space: "theme", n: null, labels: {} },
  { id: "t52", name: "build-states", lead: "t51", root: "t51", space: "theme", n: 1, labels: {} },
  { id: "t61", name: "learn tidy", lead: null, root: "t61", space: "brain", n: null, labels: { "omnia.section.week": "s-chores" } },
];
const views = [{
  id: "week", name: "This week", rest: "show",
  sections: [{ id: "s-omnia", name: "Omnia v2", color: "seafoam", parentId: null }, { id: "s-chores", name: "Chores", color: "ochre", parentId: null }],
}];
/** @param {string} id @param {any} target @param {any} [extra] */
const drop = (id, target, extra = {}) => getDeskDrop({ drag: { id }, target, members, views, ...extra });

test("round 8 item 8, gh44-omnia's rules: a top agent goes under a lead of its space, or anywhere in its team", () => {
  assert.deepEqual(drop("t46", { kind: "agent", id: "t41" }), { isOk: true, hint: "Move under Omnia redesign", action: { kind: "reparent", id: "t46", to: "t41" } });
  // A lead's team is one target: a sub agent's row moves it under the team's top lead.
  assert.deepEqual(drop("t46", { kind: "agent", id: "t43" }).action, { kind: "reparent", id: "t46", to: "t41" });
  // A lead with its team under another lead; omnia.role=lead makes a lead before it has a team.
  const lead = [...members, { id: "t44", name: "other lead", lead: null, root: "t44", space: "omnia", n: null, labels: {}, isLeadRole: true }];
  assert.equal(getDeskDrop({ drag: { id: "t41" }, target: { kind: "agent", id: "t44" }, members: lead }).hint, "Move under other lead");
  // A plain agent's row takes no one.
  const plain = [...members, { id: "t47", name: "spare", lead: null, root: "t47", space: "omnia", n: null, labels: {} }];
  assert.equal(getDeskDrop({ drag: { id: "t47" }, target: { kind: "agent", id: "t46" }, members: plain }), null);
});

test("round 8 item 8: in By space and Merged, siblings reorder by rank (gh44-agents)", () => {
  const ranked = [
    { id: "t41", name: "Omnia redesign", lead: null, root: "t41", space: "omnia", n: null, labels: {}, rank: 1 },
    { id: "t42", name: "audit", lead: "t41", root: "t41", space: "omnia", n: 1, labels: {} },
    { id: "t43", name: "clean-view", lead: "t41", root: "t41", space: "omnia", n: 2, labels: {} },
    { id: "t46", name: "fix new-agent focus", lead: null, root: "t46", space: "omnia", n: null, labels: {}, rank: 2 },
    { id: "t47", name: "spare", lead: null, root: "t47", space: "omnia", n: null, labels: {} },
  ];
  /** @param {string} id @param {string} to @param {number} y */
  const over = (id, to, y) => getDeskDrop({ drag: { id }, target: { kind: "agent", id: to, isRanked: true, spot: { y, height: 32 } }, members: ranked });
  // A plain sibling's row: top half before it, bottom half after it, with a line on that edge.
  assert.deepEqual(over("t47", "t46", 10), { isOk: true, hint: "Move here", action: { kind: "rank", id: "t47", ranks: [{ id: "t47", rank: 1.5 }] }, line: "top" });
  assert.deepEqual(over("t47", "t46", 30), { isOk: false, hint: "Already here", action: null });
  assert.deepEqual(over("t46", "t47", 30).action, { kind: "rank", id: "t46", ranks: [{ id: "t47", rank: 2 }, { id: "t46", rank: 3 }] });
  // A top lead's row: its top 8px drops before it, the rest moves under it.
  assert.deepEqual(over("t46", "t41", 4).action, { kind: "rank", id: "t46", ranks: [{ id: "t46", rank: 0 }] });
  assert.equal(over("t46", "t41", 4).line, "top");
  assert.equal(over("t46", "t41", 20).action.kind, "reparent");
  // A sub agent reorders among its lead's agents, and nowhere else.
  assert.deepEqual(over("t43", "t42", 5).action, { kind: "rank", id: "t43", ranks: [{ id: "t43", rank: 1 }] });
  assert.equal(over("t43", "t46", 5).hint, "Stays under Omnia redesign");
  // Out of By space and Merged (By status, Pinned, a custom view), a row is no slot.
  assert.equal(getDeskDrop({ drag: { id: "t47" }, target: { kind: "agent", id: "t46", spot: { y: 5, height: 32 } }, members: ranked }), null);
});

test("round 8 item 8: a terminal reorders within its space (gh44-running)", () => {
  const terminals = [{ id: "x1", name: "dev", space: "omnia", rank: null }, { id: "x2", name: "test", space: "omnia", rank: null }, { id: "x3", name: "db", space: "theme", rank: null }];
  /** @param {string} from @param {string} to @param {number} y */
  const over = (from, to, y) => getDeskDrop({ drag: { kind: "terminal", id: from }, target: { kind: "terminal", id: to, spot: { y, height: 28 } }, members: [], terminals });
  assert.deepEqual(over("x2", "x1", 4), { isOk: true, hint: "Move here", action: { kind: "termRank", id: "x2", ranks: [{ id: "x2", rank: 1 }] }, line: "top" });
  assert.deepEqual(over("x1", "x2", 20).action, { kind: "termRank", id: "x1", ranks: [{ id: "x2", rank: 1 }, { id: "x1", rank: 2 }] });
  assert.equal(over("x1", "x2", 4).hint, "Already here");
  assert.equal(over("x1", "x3", 4).hint, "Terminals stay in their space");
  assert.equal(getDeskDrop({ drag: { kind: "terminal", id: "x1" }, target: { kind: "agent", id: "t41" }, members, terminals }), null);
});

test("round 8 item 8: rows that drag a space or a terminal", () => {
  assert.deepEqual(getRowSource(/** @type {any} */ ({ kind: "space", space: "omnia", key: "sp-omnia" })), { kind: "space", id: "omnia" });
  assert.deepEqual(getRowSource(/** @type {any} */ ({ kind: "group", space: "omnia", key: "as-omnia" })), { kind: "space", id: "omnia" });
  assert.deepEqual(getRowSource(/** @type {any} */ ({ kind: "terminal", id: "t80", key: "term-t80" })), { kind: "terminal", id: "t80" });
  assert.equal(getRowSource(/** @type {any} */ ({ kind: "group", space: "omnia", key: "tm-omnia" })), null);
  assert.equal(getRowSource(/** @type {any} */ ({ kind: "group", space: "elsewhere", key: "as-elsewhere" })), null);
  assert.equal(getRowSource(/** @type {any} */ ({ kind: "agent", id: "t41", key: "ag-t41" })), null);
});

test("refusals: other space, its own team, a sub agent stays under its lead", () => {
  assert.equal(drop("t61", { kind: "agent", id: "t41" }).hint, DROP_COPY.staySpace);
  assert.equal(drop("t41", { kind: "agent", id: "t43" }).hint, "Can't go under its own agent");
  // A sub agent moves only with its lead: onto another lead, a space or a section.
  const other = [...members, { id: "t47", name: "spare", lead: null, root: "t47", space: "omnia", n: null, labels: {} }];
  assert.equal(getDeskDrop({ drag: { id: "t42" }, target: { kind: "agent", id: "t47" }, members: other }).hint, "Stays under Omnia redesign");
  assert.equal(drop("t42", { kind: "agent", id: "t41" }).hint, "Stays under Omnia redesign");
  assert.deepEqual(drop("t43", { kind: "space", space: "omnia" }), { isOk: false, hint: "Stays under Omnia redesign", action: null });
  assert.equal(drop("t46", { kind: "space", space: "omnia" }).hint, "Already top level");
  assert.equal(drop("t43", { kind: "space", space: "theme" }).hint, "Agents stay in their space");
  // Its own row, or an agent that is gone: nothing.
  assert.equal(drop("t46", { kind: "agent", id: "t46" }), null);
  assert.equal(drop("t99", { kind: "agent", id: "t41" }), null);
  assert.equal(drop("t46", null), null);
});

test("remote agents stay on this computer", () => {
  const remote = [{ id: "box/t1", name: "far", lead: null, root: "box/t1", space: "omnia", n: null }, ...members];
  assert.equal(getDeskDrop({ drag: { id: "box/t1" }, target: { kind: "agent", id: "t41" }, members: remote }).hint, "Moves stay on this computer");
});

test("on a section of a custom view: file the team, sub agents refused, already there refused", () => {
  assert.deepEqual(drop("t46", { kind: "section", viewId: "week", sectionId: "s-omnia" }),
    { isOk: true, hint: "File under Omnia v2", action: { kind: "fileInto", id: "t46", viewId: "week", sectionId: "s-omnia" } });
  assert.equal(drop("t43", { kind: "section", viewId: "week", sectionId: "s-omnia" }).hint, "Stays under Omnia redesign");
  assert.equal(drop("t61", { kind: "section", viewId: "week", sectionId: "s-chores" }).hint, "Already in Chores");
  assert.equal(drop("t46", { kind: "section", viewId: "gone", sectionId: "s-omnia" }), null);
  assert.equal(drop("t46", { kind: "section", viewId: "week", sectionId: "gone" }), null);
});

test("on Unsorted: a filed team goes back, a sub agent stays under its lead, a team already there says so", () => {
  const unsorted = { kind: "unsorted", viewId: "week" };
  assert.deepEqual(drop("t61", unsorted, { claims: { t61: "s-chores" } }),
    { isOk: true, hint: "Move to Unsorted", action: { kind: "unfile", id: "t61", viewId: "week" } });
  // A team a rule claims (no label) may go: the release says if the rule keeps it.
  assert.equal(drop("t46", unsorted, { claims: { t46: "s-omnia" } }).isOk, true);
  assert.equal(drop("t46", unsorted, { claims: {} }).hint, "Already in Unsorted");
  assert.equal(drop("t43", unsorted).hint, "Stays under Omnia redesign");
  assert.equal(drop("t46", { kind: "unsorted", viewId: "gone" }), null);
  // Unsorted's head is the target; By status's and Pinned's heads are none.
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "stateGroup", key: "sc-unsorted-week", viewId: "week" }), lens: "week" }), unsorted);
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "stateGroup", key: "st-needs" }), lens: "status" }), null);
});

test("on the tab row: open the team's tab, or show it", () => {
  assert.deepEqual(drop("t43", { kind: "tabrow" }), { isOk: true, hint: "Open Omnia redesign's team in a tab", action: { kind: "openTab", id: "t43" } });
  assert.equal(drop("t43", { kind: "tabrow" }, { tabs: [{ kind: "team", root: "t41" }] }).hint, "Show its tab");
  assert.equal(drop("t46", { kind: "tabrow" }, { tabs: [{ kind: "team", root: "t41" }] }).hint, "Open fix new-agent focus's team in a tab");
});

test("on the Agents header: a new view with the team (run by 2.10)", () => {
  assert.equal(drop("t43", { kind: "newView" }).hint, "New view with Omnia redesign's team");
  assert.equal(drop("t46", { kind: "newView" }).hint, "New view with fix new-agent focus");
  assert.deepEqual(drop("t46", { kind: "newView" }).action, { kind: "newView", id: "t46" });
});

test("an unknown target kind throws", () => {
  assert.throws(() => drop("t46", { kind: "nope" }));
});

test("row targets: agents, space rows and groups, sections and their empty hint", () => {
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "agent", id: "t41", key: "ag-t41" }), lens: "spaces" }), { kind: "agent", id: "t41", isRanked: false, spot: null });
  // Round 8 item 8: a tree's agent row is a slot in By space and Merged; Pinned's never.
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "agent", id: "t41", key: "ag-t41" }), lens: "spaces", isRanked: true }).isRanked, true);
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "agent", id: "t41", key: "pin-t41" }), lens: "spaces", isRanked: true }).isRanked, false);
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "space", space: "omnia", key: "sp-omnia" }), lens: "spaces" }), { kind: "space", space: "omnia" });
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "omnia", key: "as-omnia" }), lens: "spaces" }), { kind: "space", space: "omnia" });
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "omnia", key: "sp-omnia" }), lens: "spaces" }), { kind: "space", space: "omnia" });
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "omnia", key: "tm-omnia" }), lens: "spaces" }), null);
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "elsewhere", key: "as-elsewhere" }), lens: "spaces" }), null);
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "viewSection", viewId: "week", sectionId: "s-omnia", key: "sc-s-omnia" }), lens: "week" }),
    { kind: "section", viewId: "week", sectionId: "s-omnia" });
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "empty", key: "empty-sc-s-new" }), lens: "week" }), { kind: "section", viewId: "week", sectionId: "s-new" });
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "empty", key: "empty-agents" }), lens: "week" }), null);
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "terminal", id: "t80", key: "term-t80" }), lens: "spaces" }), { kind: "terminal", id: "t80", spot: null });
});

test("expand keys: a folded lead, group or section opens; an open one or a leaf does not", () => {
  assert.equal(getExpandKey(/** @type {any} */ ({ kind: "agent", hasTwisty: true, isOpen: false, foldKey: "ld:t41" })), "ld:t41");
  assert.equal(getExpandKey(/** @type {any} */ ({ kind: "agent", hasTwisty: true, isOpen: true, foldKey: "ld:t41" })), null);
  assert.equal(getExpandKey(/** @type {any} */ ({ kind: "agent", hasTwisty: false, isOpen: false, foldKey: null })), null);
  assert.equal(getExpandKey(/** @type {any} */ ({ kind: "group", isOpen: false, foldKey: "as:omnia" })), "as:omnia");
  assert.equal(getExpandKey(/** @type {any} */ ({ kind: "viewSection", isOpen: false, foldKey: "sc:s-omnia" })), "sc:s-omnia");
  assert.equal(getExpandKey(/** @type {any} */ ({ kind: "space", isOpen: false, foldKey: null })), null);
});

const terminals = [
  { address: "t41", parent: null, labels: { "omnia.role": "lead", "omnia.children": "4" } },
  { address: "t42", parent: "t41", labels: { "omnia.n": "1" } },
  { address: "t43", parent: "t41", labels: { "omnia.n": "2", "omnia.rank": "3" } },
  { address: "t46", parent: null, labels: {} },
  { address: "t47", parent: "t41", labels: { "omnia.lead": "none" } },
];
const teamMembers = [
  { id: "t41", lead: null, n: null }, { id: "t42", lead: "t41", n: 1 }, { id: "t43", lead: "t41", n: 2 }, { id: "t46", lead: null, n: null }, { id: "t47", lead: null, n: null },
];

test("move plan: under a lead takes its next number, counted on the lead, and an Undo that puts every label back", () => {
  const plan = getLeadMovePlan({ terminals, members: teamMembers, agent: "t46", to: "t41" });
  assert.deepEqual(plan, {
    status: "move", from: null, n: 5,
    labels: { t46: { "omnia.lead": "t41", "omnia.n": "5", "omnia.rank": "" }, t41: { "omnia.children": "5" } },
    undo: { t46: { "omnia.lead": "", "omnia.n": "", "omnia.rank": "" }, t41: { "omnia.children": "4" } },
  });
});

test("move plan: out of a team drops the number; back under its hc parent needs no lead label", () => {
  assert.deepEqual(getLeadMovePlan({ terminals, members: teamMembers, agent: "t43", to: null }), {
    status: "move", from: "t41", n: null,
    labels: { t43: { "omnia.lead": "none", "omnia.n": "", "omnia.rank": "" } },
    undo: { t43: { "omnia.lead": "", "omnia.n": "2", "omnia.rank": "3" } },
  });
  const back = getLeadMovePlan({ terminals, members: teamMembers, agent: "t47", to: "t41" });
  assert.equal(back.status, "move");
  assert.equal(back.labels.t47["omnia.lead"], "");
  assert.equal(back.undo.t47["omnia.lead"], "none");
});

test("move plan: refusals from lib getLeadMove", () => {
  assert.deepEqual(getLeadMovePlan({ terminals, members: teamMembers, agent: "t42", to: "t41" }), { status: "same" });
  assert.deepEqual(getLeadMovePlan({ terminals, members: teamMembers, agent: "t41", to: "t42" }), { status: "cycle" });
  assert.deepEqual(getLeadMovePlan({ terminals, members: teamMembers, agent: "t99", to: "t41" }), { status: "unknown" });
});

test("demo labels: a move shows in the demo world and its Undo takes it back", () => {
  const now = 1_000_000;
  const input = getDemoInput({ now });
  const plan = getLeadMovePlan({ terminals: input.terminals, members: getDeskWorld(input).members, agent: "t46", to: "t41" });
  assert.equal(plan.status, "move");
  if (plan.status !== "move") return;
  const moved = getDeskWorld(withDemoDrop({ input, demo: addDropDemo({ demo: null, labels: plan.labels }) }));
  const t46 = moved.members.find((m) => m.id === "t46");
  assert.equal(t46.lead, "t41");
  assert.equal(t46.root, "t41");
  assert.equal(t46.n, 5);
  const undone = addDropDemo({ demo: addDropDemo({ demo: null, labels: plan.labels }), labels: plan.undo });
  const back = getDeskWorld(withDemoDrop({ input, demo: undone })).members.find((m) => m.id === "t46");
  assert.equal(back.lead, null);
  assert.equal(back.n, null);
  assert.deepEqual(readDropDemo(undefined), { labels: {}, spaces: null });
  assert.equal(withDemoDrop({ input, demo: {} }), input);
});

test("round 8 item 8, demo mode: a space.move and ranks show in the demo world", () => {
  const input = getDemoInput({ now: 1_000_000 });
  const ids = input.spaces.map((s) => s.id);
  const last = ids.at(-1) ?? "";
  const demo = moveDemoSpace({ demo: addDropDemo({ demo: null, labels: {} }), ids, id: last, index: 1 });
  assert.equal(withDemoDrop({ input, demo }).spaces[0].id, last);
  assert.equal(getDeskWorld(withDemoDrop({ input, demo })).spaces.length, ids.length);
  // A rank puts a top agent first among its space's top agents, and a sub agent first among its lead's.
  const world = getDeskWorld(input);
  const roots = world.members.filter((m) => !m.lead && m.space === world.members.find((x) => x.id === "t46")?.space);
  const lastRoot = roots.at(-1)?.id ?? "";
  const ranked = getDeskWorld(withDemoDrop({ input, demo: addDropDemo({ demo, labels: { [lastRoot]: { "omnia.rank": "1" }, t43: { "omnia.rank": "1" } } }) }));
  assert.equal(ranked.members.filter((m) => !m.lead && m.space === roots[0].space)[0].id, lastRoot);
  assert.equal(ranked.spaces[0].id, last);
});

test("demo labels: detaching a child makes it a root of its own", () => {
  const input = getDemoInput({ now: 1_000_000 });
  const plan = getLeadMovePlan({ terminals: input.terminals, members: getDeskWorld(input).members, agent: "t43", to: null });
  assert.equal(plan.status, "move");
  if (plan.status !== "move") return;
  const t43 = getDeskWorld(withDemoDrop({ input, demo: addDropDemo({ demo: null, labels: plan.labels }) })).members.find((m) => m.id === "t43");
  assert.equal(t43.lead, null);
  assert.equal(t43.root, "t43");
});

test("pointer: a drag starts past 4px (zoomed), boxes and edges", () => {
  assert.equal(isDragStart({ press: { x: 0, y: 0 }, at: { x: 3, y: 0 }, zoom: 1 }), false);
  assert.equal(isDragStart({ press: { x: 0, y: 0 }, at: { x: 3, y: 3 }, zoom: 1 }), true);
  assert.equal(isDragStart({ press: { x: 0, y: 0 }, at: { x: 3.6, y: 0 }, zoom: 0.8889 }), true);
  assert.equal(isInside({ x: 10, y: 10, width: 20, height: 20 }), true);
  assert.equal(isInside({ x: -1, y: 10, width: 20, height: 20 }), false);
  assert.equal(isInside({ x: 10, y: 21, width: 20, height: 20 }), false);
  assert.equal(getEdgeDir({ y: 5, height: 400 }), -1);
  assert.equal(getEdgeDir({ y: 200, height: 400 }), 0);
  assert.equal(getEdgeDir({ y: 400 - EDGE_ZONE + 1, height: 400 }), 1);
  assert.equal(getEdgeDir({ y: 500, height: 400 }), 0);
  assert.equal(getEdgeDir({ y: 5, height: 40 }), 0);
});

test("edge scroll steps one row past the view", () => {
  const heights = [28, 28, 28, 28, 28];
  assert.equal(getEdgeStep({ heights, offset: 0, viewport: 60, dir: 1 }), 2);
  assert.equal(getEdgeStep({ heights, offset: 0, viewport: 200, dir: 1 }), null);
  assert.equal(getEdgeStep({ heights, offset: 60, viewport: 60, dir: -1 }), 2);
  assert.equal(getEdgeStep({ heights, offset: 0, viewport: 60, dir: -1 }), null);
});

test("the hint sits 14px past the pointer and stays inside the list", () => {
  assert.deepEqual(getHintSpot({ x: 20, y: 30, width: 256, text: "Move under X" }), { left: 34, top: 44, width: 93 });
  const right = getHintSpot({ x: 220, y: 30, width: 256, text: "Move under X" });
  assert.equal(right.left, 256 - 4 - 93);
  const long = getHintSpot({ x: 20, y: 30, width: 100, text: "Different space: a child works in its lead's space" });
  assert.equal(long.width, 92);
  assert.ok(long.left >= 4);
});

test("tab drop index: before the tab dropped on, nothing when it stays", () => {
  const tabs = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.equal(getTabDropIndex({ tabs, id: "c", before: "a" }), 0);
  assert.equal(getTabDropIndex({ tabs, id: "a", before: "c" }), 1);
  assert.equal(getTabDropIndex({ tabs, id: "a", before: "b" }), null);
  assert.equal(getTabDropIndex({ tabs, id: "a", before: "a" }), null);
  assert.equal(getTabDropIndex({ tabs, id: "x", before: "a" }), null);
});

// ── Several selected rows ──

test("a press on one of several selected rows drags them all, in the list's order", () => {
  const rows = /** @type {any[]} */ (["t41", "t42", "t46", "t61"].map((id) => ({ kind: "agent", key: `ag-${id}`, id })));
  /** @param {string} id @param {string[]} selIds @param {any} [kind] */
  const source = (id, selIds, kind = "agent") => getDragSource({ source: { id, kind }, selIds, rows, members });
  assert.deepEqual(source("t61", ["t61", "t46"]), { id: "t61", kind: "agent", ids: ["t46", "t61"] });
  // A row outside the selection, a lone selected row and a space drag alone.
  assert.deepEqual(source("t41", ["t61", "t46"]).ids, ["t41"]);
  assert.deepEqual(source("t46", ["t46"]).ids, ["t46"]);
  assert.deepEqual(source("t46", ["t46", "t61"], "space").ids, ["t46"]);
  // A sub agent whose lead is selected goes with it, also when it is the one held.
  assert.deepEqual(source("t42", ["t42", "t41", "t46"]), { id: "t41", kind: "agent", ids: ["t41", "t46"] });
  // A selected row that does not show (its group is folded) comes along, last.
  assert.deepEqual(source("t46", ["t51", "t46"]).ids, ["t46", "t51"]);
});

const solo = (/** @type {string} */ id, /** @type {any} */ extra = {}) => ({ id, name: id, lead: null, root: id, space: "omnia", n: null, labels: {}, ...extra });
/** @param {string[]} ids @param {any} target @param {any} [extra] */
const dropMany = (ids, target, extra = {}) => getDeskDrop({ drag: { id: ids[0], ids }, target, members: [...members, solo("t47")], views, ...extra });

test("several agents go under a lead together, or not at all", () => {
  assert.deepEqual(dropMany(["t46", "t47"], { kind: "agent", id: "t41" }),
    { isOk: true, hint: "Move 2 under Omnia redesign", action: { kind: "reparent", id: "t46", ids: ["t46", "t47"], to: "t41" } });
  // One that can't go there refuses for all, in its own words.
  assert.equal(dropMany(["t46", "t61"], { kind: "agent", id: "t41" }).hint, DROP_COPY.staySpace);
  assert.equal(dropMany(["t46", "t52"], { kind: "section", viewId: "week", sectionId: "s-omnia" }).hint, "Stays under State tokens");
  // Over one of the dragged rows: nothing. A terminal among them goes under no one.
  assert.equal(dropMany(["t46", "t47"], { kind: "agent", id: "t47" }), null);
  assert.equal(dropMany(["t46", "x1"], { kind: "agent", id: "t41" }).hint, DROP_COPY.notTogether);
});

test("several teams go to a section, Unsorted or a new view; those already there stay", () => {
  const section = { kind: "section", viewId: "week", sectionId: "s-chores" };
  assert.deepEqual(dropMany(["t46", "t47"], section).action, { kind: "fileInto", id: "t46", ids: ["t46", "t47"], viewId: "week", sectionId: "s-chores" });
  assert.equal(dropMany(["t46", "t47"], section).hint, "File 2 under Chores");
  assert.deepEqual(dropMany(["t61", "t46"], section).action, { kind: "fileInto", id: "t46", viewId: "week", sectionId: "s-chores" });
  const unsorted = { kind: "unsorted", viewId: "week" };
  assert.equal(dropMany(["t46", "t61"], unsorted, { claims: { t46: "s-omnia", t61: "s-chores" } }).hint, "Move 2 to Unsorted");
  assert.equal(dropMany(["t46", "t47"], unsorted, { claims: {} }).hint, "Already in Unsorted");
  assert.equal(dropMany(["t46", "t47"], { kind: "newView" }).hint, "New view with 2 teams");
  // Two sub agents of one team are one team.
  assert.equal(dropMany(["t42", "t43"], { kind: "newView" }).hint, "New view with Omnia redesign's team");
});

test("several siblings reorder side by side, wherever they were and whatever their ranks", () => {
  const ids = ["a", "b", "c", "d", "e"];
  for (const ranked of [0, 2, 5]) {
    const rows = ids.map((id, i) => solo(id, { rank: i < ranked ? i + 1 : null }));
    for (const moved of [["a", "c"], ["b", "e"], ["a", "b", "d"], ["d", "e"]]) for (const to of ids.filter((id) => !moved.includes(id))) for (const y of [4, 28]) {
      const got = getDeskDrop({ drag: { id: moved[0], ids: moved }, target: { kind: "agent", id: to, isRanked: true, spot: { y, height: 32 } }, members: rows });
      const want = ids.filter((id) => !moved.includes(id));
      want.splice(want.indexOf(to) + (y === 4 ? 0 : 1), 0, ...moved);
      const set = new Map((/** @type {any} */ (got.action)?.ranks ?? []).map((/** @type {any} */ r) => [r.id, r.rank]));
      const order = rows.map((r, i) => ({ id: r.id, i, rank: set.get(r.id) ?? r.rank ?? Infinity })).sort((p, q) => (p.rank === q.rank ? p.i - q.i : p.rank - q.rank)).map((r) => r.id);
      assert.deepEqual(order, want, `${ranked} ranked: ${moved} to ${to} at ${y}`);
      assert.equal(got.hint, want.join() === ids.join() ? "Already here" : `Move ${moved.length} here`);
    }
  }
});

test("several terminals reorder within their space", () => {
  const terminals = ["x1", "x2", "x3"].map((id) => ({ id, name: id, space: "omnia", rank: null }));
  const got = getDeskDrop({ drag: { kind: "terminal", id: "x1", ids: ["x1", "x2"] }, target: { kind: "terminal", id: "x3", spot: { y: 20, height: 28 } }, members: [], terminals });
  assert.equal(got.action.kind, "termRank");
  assert.deepEqual([...got.action.ranks].sort((a, b) => a.rank - b.rank).map((r) => r.id), ["x3", "x1", "x2"]);
});

test("several moves under one lead: each its own number, one Undo with the first values", () => {
  const terminals = [{ address: "t41", labels: { "omnia.children": "4" } }, { address: "t46", labels: { "omnia.rank": "2" } }, { address: "t47", labels: {} }];
  const steps = getLeadMoveSteps({ terminals, members: [...members, solo("t47")], agents: ["t46", "t47"], to: "t41" });
  assert.deepEqual(steps.map((s) => s.n), [5, 6]);
  assert.equal(steps[1].labels.t41["omnia.children"], "6");
  const undo = getStepsUndo(steps);
  assert.equal(undo.t41["omnia.children"], "4");
  assert.equal(undo.t46["omnia.rank"], "2");
  assert.equal(undo.t47["omnia.lead"], "");
});
