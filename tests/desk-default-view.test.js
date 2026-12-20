import { test } from "node:test";
import assert from "node:assert/strict";
import { getNewAgentPanes } from "../gh44-omnia/mods/gh44-desk/model/defaultView.js";

const term = (terminal, pane = `adopt:p:${terminal}`) => ({ pane, terminal, tab: "tb1" });
const slot = (member, prefix = "omnia-slot:") => ({ pane: `${prefix}${member}`, terminal: null, tab: "tb1", mod: "gh44-desk" });
const members = (...ids) => ids.map((id) => ({ id }));

test("the first pass only records what shows: no pane is new", () => {
  const out = getNewAgentPanes({ panes: [term("t1"), slot("t2"), term("t3")], members: members("t1", "t2"), seen: null });
  assert.deepEqual(out.fresh, []);
  // A terminal that is not an agent yet at start counts as seen too: a reload flips nothing.
  assert.deepEqual([...out.seen].sort(), ["t1", "t2", "t3"]);
});

test("an agent's terminal pane that opens later is new, once", () => {
  const first = getNewAgentPanes({ panes: [term("t1")], members: members("t1"), seen: null });
  const next = getNewAgentPanes({ panes: [term("t1"), term("t9")], members: members("t1", "t9"), seen: first.seen });
  assert.deepEqual(next.fresh, ["t9"]);
  assert.deepEqual(getNewAgentPanes({ panes: [term("t1"), term("t9")], members: members("t1", "t9"), seen: next.seen }).fresh, []);
});

test("a pane whose agent Herdr reports a moment later is new once it is an agent", () => {
  const first = getNewAgentPanes({ panes: [term("t1")], members: members("t1"), seen: null });
  const early = getNewAgentPanes({ panes: [term("t1"), term("t9")], members: members("t1"), seen: first.seen });
  assert.deepEqual(early.fresh, []);
  assert.deepEqual(getNewAgentPanes({ panes: [term("t1"), term("t9")], members: members("t1", "t9"), seen: early.seen }).fresh, ["t9"]);
});

test("an agent seen in Clean that goes back to Terminal is not new", () => {
  const first = getNewAgentPanes({ panes: [slot("t4", "adopt:p:")], members: members("t4"), seen: null });
  assert.deepEqual(getNewAgentPanes({ panes: [term("t4")], members: members("t4"), seen: first.seen }).fresh, []);
  const later = getNewAgentPanes({ panes: [term("t1")], members: members("t1"), seen: new Set(["t1"]) });
  const clean = getNewAgentPanes({ panes: [term("t1"), slot("t5")], members: members("t1", "t5"), seen: later.seen });
  assert.deepEqual(getNewAgentPanes({ panes: [term("t1"), term("t5")], members: members("t1", "t5"), seen: clean.seen }).fresh, []);
});
