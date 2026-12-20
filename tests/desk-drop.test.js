import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getDeskDrop, getRowTarget, getExpandKey, getLeadMovePlan, addDropDemo, withDemoDrop, readDropDemo,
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

test("on a lead or a solo agent: move under it", () => {
  assert.deepEqual(drop("t46", { kind: "agent", id: "t41" }), { isOk: true, hint: "Move under Omnia redesign", action: { kind: "reparent", id: "t46", to: "t41" } });
  // A child of one lead onto another lead of its space moves too.
  const other = [...members, { id: "t47", name: "spare", lead: null, root: "t47", space: "omnia", n: null, labels: {} }];
  assert.equal(getDeskDrop({ drag: { id: "t42" }, target: { kind: "agent", id: "t47" }, members: other }).hint, "Move under spare");
});

test("on a lead row: every refusal in the comp's words", () => {
  assert.deepEqual(drop("t46", { kind: "agent", id: "t43" }), { isOk: false, hint: DROP_COPY.notChild, action: null });
  assert.equal(drop("t46", { kind: "agent", id: "t43" }).hint, "Drop on a lead or a solo agent, not a child");
  assert.equal(drop("t51", { kind: "agent", id: "t41" }).hint, "State tokens leads its own team");
  assert.equal(drop("t61", { kind: "agent", id: "t41" }).hint, "Different space: a child works in its lead's space");
  assert.equal(drop("t42", { kind: "agent", id: "t41" }).hint, "Already under Omnia redesign");
  // Its own row, or an agent that is gone: nothing.
  assert.equal(drop("t46", { kind: "agent", id: "t46" }), null);
  assert.equal(drop("t99", { kind: "agent", id: "t41" }), null);
  assert.equal(drop("t46", null), null);
});

test("refusal order follows the comp: a child target wins over a lead dragged", () => {
  assert.equal(drop("t51", { kind: "agent", id: "t43" }).hint, DROP_COPY.notChild);
});

test("remote agents stay on this computer", () => {
  const remote = [{ id: "box/t1", name: "far", lead: null, root: "box/t1", space: "omnia", n: null }, ...members];
  assert.equal(getDeskDrop({ drag: { id: "box/t1" }, target: { kind: "agent", id: "t41" }, members: remote }).hint, "Moves stay on this computer");
});

test("on a space header: take out of its lead's team, or why not", () => {
  assert.deepEqual(drop("t43", { kind: "space", space: "omnia" }), { isOk: true, hint: "Take out of Omnia redesign's team", action: { kind: "detach", id: "t43" } });
  assert.equal(drop("t46", { kind: "space", space: "omnia" }).hint, "Already top level");
  assert.equal(drop("t43", { kind: "space", space: "theme" }).hint, "Agents stay in their space");
});

test("on a section of a custom view: file the team, children refused, already there refused", () => {
  assert.deepEqual(drop("t46", { kind: "section", viewId: "week", sectionId: "s-omnia" }),
    { isOk: true, hint: "File under Omnia v2", action: { kind: "fileInto", id: "t46", viewId: "week", sectionId: "s-omnia" } });
  assert.equal(drop("t43", { kind: "section", viewId: "week", sectionId: "s-omnia" }).hint, "Children stay with their lead: drag the lead");
  assert.equal(drop("t61", { kind: "section", viewId: "week", sectionId: "s-chores" }).hint, "Already in Chores");
  assert.equal(drop("t46", { kind: "section", viewId: "gone", sectionId: "s-omnia" }), null);
  assert.equal(drop("t46", { kind: "section", viewId: "week", sectionId: "gone" }), null);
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
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "agent", id: "t41", key: "ag-t41" }), lens: "spaces" }), { kind: "agent", id: "t41" });
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "space", space: "omnia", key: "sp-omnia" }), lens: "spaces" }), { kind: "space", space: "omnia" });
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "omnia", key: "as-omnia" }), lens: "spaces" }), { kind: "space", space: "omnia" });
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "omnia", key: "sp-omnia" }), lens: "spaces" }), { kind: "space", space: "omnia" });
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "omnia", key: "tm-omnia" }), lens: "spaces" }), null);
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "group", space: "elsewhere", key: "as-elsewhere" }), lens: "spaces" }), null);
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "viewSection", viewId: "week", sectionId: "s-omnia", key: "sc-s-omnia" }), lens: "week" }),
    { kind: "section", viewId: "week", sectionId: "s-omnia" });
  assert.deepEqual(getRowTarget({ row: /** @type {any} */ ({ kind: "empty", key: "empty-sc-s-new" }), lens: "week" }), { kind: "section", viewId: "week", sectionId: "s-new" });
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "empty", key: "empty-agents" }), lens: "week" }), null);
  assert.equal(getRowTarget({ row: /** @type {any} */ ({ kind: "terminal", id: "t80", key: "term-t80" }), lens: "spaces" }), null);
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
  assert.deepEqual(readDropDemo(undefined), { labels: {} });
  assert.equal(withDemoDrop({ input, demo: {} }), input);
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
