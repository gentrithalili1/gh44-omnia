import { test } from "node:test";
import assert from "node:assert/strict";
import { getUrgentState, getTeamState } from "../gh44-omnia/mods/gh44-desk/model/urgent.js";

const m = (id, state) => ({ id, state });

test("needs you beats an error, which beats working, which beats done not yet opened (round 8)", () => {
  assert.equal(getUrgentState({ members: [m("a", "needs"), m("b", "blocked")], isOpen: false }), "needs");
  assert.equal(getUrgentState({ members: [m("a", "working"), m("b", "needs")], isOpen: false }), "needs");
  assert.equal(getUrgentState({ members: [m("a", "done"), m("b", "working")], isOpen: false, unseen: new Set(["a"]) }), "working");
  assert.equal(getUrgentState({ members: [m("a", "done")], isOpen: false, unseen: new Set(["a"]) }), "done");
  assert.equal(getUrgentState({ members: [m("a", "done"), m("b", "idle")], isOpen: false }), null);
});

test("a quiet group shows quiet unless one member still prints", () => {
  assert.equal(getUrgentState({ members: [m("a", "quiet")], isOpen: false }), "quiet");
  assert.equal(getUrgentState({ members: [m("a", "quiet"), m("b", "working")], isOpen: false }), "working");
});

test("an open group shows only an error or needs you", () => {
  assert.equal(getUrgentState({ members: [m("a", "working")], isOpen: true }), null);
  assert.equal(getUrgentState({ members: [m("a", "done")], isOpen: true, unseen: new Set(["a"]) }), null);
  assert.equal(getUrgentState({ members: [m("a", "working"), m("b", "needs")], isOpen: true }), "needs");
});

test("folded, a group shows all four; done only until that agent has been opened (round 3 item 7)", () => {
  const members = [m("a", "done"), m("b", "idle")];
  assert.equal(getUrgentState({ members, isOpen: false, unseen: new Set(["a"]) }), "done");
  assert.equal(getUrgentState({ members, isOpen: false, unseen: new Set() }), null);
  assert.equal(getUrgentState({ members, isOpen: false, unseen: new Set(["b"]) }), null, "an unseen idle agent is not done");
  assert.equal(getUrgentState({ members: [m("a", "working")], isOpen: false }), "working");
});

test("open or folded, an error and needs you always show; idle and empty groups show nothing", () => {
  assert.equal(getUrgentState({ members: [m("a", "blocked")], isOpen: true }), "blocked");
  assert.equal(getUrgentState({ members: [m("a", "blocked"), m("b", "needs")], isOpen: true }), "needs");
  assert.equal(getUrgentState({ members: [m("a", "idle")], isOpen: false }), null);
  assert.equal(getUrgentState({ members: [], isOpen: false }), null);
});

test("a team's state (round 8, the mark is the team): needs you, then an error, then working, done, idle; none without agents", () => {
  assert.equal(getTeamState({ members: [m("a", "blocked"), m("b", "needs"), m("c", "working")] }), "needs");
  assert.equal(getTeamState({ members: [m("a", "working"), m("b", "blocked")] }), "blocked");
  assert.equal(getTeamState({ members: [m("a", "quiet"), m("b", "working"), m("c", "done")] }), "working");
  assert.equal(getTeamState({ members: [m("a", "quiet"), m("b", "done")] }), "quiet");
  assert.equal(getTeamState({ members: [m("a", "idle"), m("b", "done")] }), "done", "done shows, seen or not");
  assert.equal(getTeamState({ members: [m("a", "idle")] }), "idle");
  assert.equal(getTeamState({ members: [] }), null);
});
