import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getStepId, getRowAgentIds, getNextWaitId, getFocusStep, moveTabFocus, STEP, NAV_COPY,
} from "../gh44-omnia/mods/gh44-desk/model/nav.js";
import { getSidebarTree, SIDE, LENS, FOLD } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getTeam } from "../gh44-omnia/mods/gh44-desk/model/team.js";
import { getAttention } from "../gh44-omnia/mods/gh44-desk/model/attention.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";
import { openTeam } from "../gh44-omnia/mods/gh44-desk/model/tabs.js";

const NOW = 1_800_000_000_000;
const demoWorld = () => getDeskWorld(getDemoInput({ now: NOW }));
const teamTab = ({ root, focus = root, diff = null, layout = "stage" }) => ({ ...openTeam({ tabs: [], active: null, root, focus, layout }).tabs[0], diff });

test("a step moves one along and wraps around at both ends", () => {
  const ids = ["t41", "t42", "t43"];
  assert.equal(getStepId({ ids, current: "t41", dir: STEP.next }), "t42");
  assert.equal(getStepId({ ids, current: "t43", dir: STEP.next }), "t41");
  assert.equal(getStepId({ ids, current: "t41", dir: STEP.prev }), "t43");
  assert.equal(getStepId({ ids, current: "t42", dir: STEP.prev }), "t41");
});

test("a step from outside the list lands on its first or last; an empty list has none", () => {
  const ids = ["t41", "t42", "t43"];
  assert.equal(getStepId({ ids, current: null, dir: STEP.next }), "t41");
  assert.equal(getStepId({ ids, current: "t99", dir: STEP.prev }), "t43");
  assert.equal(getStepId({ ids: [], current: "t41", dir: STEP.next }), null);
  assert.equal(getStepId({ ids: ["t41"], current: "t41", dir: STEP.next }), "t41");
  assert.throws(() => getStepId({ ids, current: "t41", dir: 2 }), /unknown step/);
});

test("⌥← ⌥→ walk the demo team in tree order, round", () => {
  const world = demoWorld();
  const ids = getTeam({ members: world.members, root: "t41" }).map((m) => m.id);
  assert.deepEqual(ids, ["t41", "t42", "t43", "t44", "t45"]);
  const order = [];
  let at = "t41";
  for (let i = 0; i < ids.length; i += 1) {
    at = getStepId({ ids, current: at, dir: STEP.next });
    order.push(at);
  }
  assert.deepEqual(order, ["t42", "t43", "t44", "t45", "t41"]);
  assert.equal(getStepId({ ids, current: "t41", dir: STEP.prev }), "t45");
});

test("⌥↑ ⌥↓ step through the agents the sidebar shows, folds and lens included", () => {
  const world = demoWorld();
  const tab = teamTab({ root: "t41" });
  const rows = getSidebarTree({ side: SIDE.sections, world, fold: getStoreDefault("fold"), tab, unseen: null, lens: LENS.spaces });
  const ids = getRowAgentIds({ rows });
  assert.deepEqual(ids, ["t41", "t42", "t43", "t44", "t45", "t46", "t51", "t52", "t53", "t61", "t62", "t71"]);
  assert.equal(getStepId({ ids, current: "t45", dir: STEP.next }), "t46");
  assert.equal(getStepId({ ids, current: "t41", dir: STEP.prev }), "t71");
  // A folded team hides its children, so the step skips them.
  const folded = getRowAgentIds({ rows: getSidebarTree({ side: SIDE.sections, world, fold: { ...getStoreDefault("fold"), [FOLD.lead("t41")]: true }, tab, unseen: null, lens: LENS.spaces }) });
  assert.equal(getStepId({ ids: folded, current: "t41", dir: STEP.next }), "t46");
  // By status lists waits first.
  const byStatus = getRowAgentIds({ rows: getSidebarTree({ side: SIDE.sections, world, fold: getStoreDefault("fold"), tab, unseen: null, lens: LENS.status }) });
  assert.deepEqual(byStatus.slice(0, 3), ["t43", "t61", "t53"]);
});

test("an agent shown twice (Pinned and its team) counts once, at its first row", () => {
  const rows = [
    { kind: "stateGroup" }, { kind: "agent", id: "t43" }, { kind: "group" },
    { kind: "agent", id: "t41" }, { kind: "agent", id: "t43" }, { kind: "terminal", id: "t80" }, { kind: "closed", id: "t90" },
  ];
  assert.deepEqual(getRowAgentIds({ rows }), ["t43", "t41"]);
});

test("⌘⇧A opens the oldest wait, then the next on each press, round", () => {
  const waitIds = getAttention({ members: demoWorld().members }).map((m) => m.id);
  assert.deepEqual(waitIds, ["t53", "t43", "t61"]);
  assert.equal(getNextWaitId({ waitIds, current: "t41" }), "t53");
  assert.equal(getNextWaitId({ waitIds, current: null }), "t53");
  assert.equal(getNextWaitId({ waitIds, current: "t53" }), "t43");
  assert.equal(getNextWaitId({ waitIds, current: "t61" }), "t53");
  assert.equal(getNextWaitId({ waitIds: [], current: "t41" }), null);
  assert.equal(NAV_COPY.nothingWaits, "Nothing waits on you.");
});

test("showing a member: another team opens, the stage member refocuses, the rest move", () => {
  const teamIds = ["t41", "t42", "t43"];
  const tab = teamTab({ root: "t41", focus: "t42" });
  assert.deepEqual(getFocusStep({ tab, teamIds, id: "t51" }), { kind: "open" });
  assert.deepEqual(getFocusStep({ tab: null, teamIds: [], id: "t41" }), { kind: "open" });
  assert.deepEqual(getFocusStep({ tab: { id: "shell:t8", kind: "shell", term: "t8", layout: "stage" }, teamIds, id: "t41" }), { kind: "open" });
  assert.deepEqual(getFocusStep({ tab, teamIds, id: "t42" }), { kind: "refocus" });
  assert.deepEqual(getFocusStep({ tab, teamIds, id: "t43" }), { kind: "move" });
  // A tab without a focus has its root on the stage.
  assert.deepEqual(getFocusStep({ tab: { ...tab, focus: null }, teamIds, id: "t41" }), { kind: "refocus" });
  // A diff on the stage: the stage member comes back in front of it.
  assert.deepEqual(getFocusStep({ tab: { ...tab, diff: { path: "a.js" } }, teamIds, id: "t42" }), { kind: "move" });
});

test("moving the focus clears the diff on that tab only", () => {
  const a = teamTab({ root: "t41", diff: { path: "a.js" } });
  const b = teamTab({ root: "t51", diff: { path: "b.js" } });
  const next = moveTabFocus({ tabs: [a, b], id: a.id, focus: "t43" });
  assert.equal(next[0].focus, "t43");
  assert.equal(next[0].diff, null);
  assert.deepEqual(next[1], b);
});
