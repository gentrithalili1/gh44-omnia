import { test } from "node:test";
import assert from "node:assert/strict";
import { openTeam, getActiveTab, getStageMember, getTeamTabId } from "../gh44-omnia/mods/gh44-desk/model/tabs.js";

test("opening a team adds its tab after the active one and puts the member on its stage", () => {
  let state = openTeam({ tabs: [], active: null, root: "t1", focus: "t2" });
  assert.deepEqual(state, { tabs: [{ id: "team:t1", kind: "team", root: "t1", focus: "t2", layout: "stage" }], active: "team:t1" });
  state = openTeam({ ...state, root: "t9" });
  state = openTeam({ ...state, active: "team:t1", root: "t5" });
  assert.deepEqual(state.tabs.map((t) => t.id), ["team:t1", "team:t5", "team:t9"]);
  assert.equal(getStageMember(state), "t5");
});

test("opening an open team shows the same tab with the new stage member", () => {
  const first = openTeam({ tabs: [], active: null, root: "t1", focus: "t2" });
  const other = openTeam({ ...first, root: "t9" });
  const again = openTeam({ ...other, root: "t1", focus: "t3" });
  assert.equal(again.tabs.length, 2);
  assert.equal(again.active, getTeamTabId("t1"));
  assert.equal(getActiveTab(again)?.focus, "t3");
  assert.equal(openTeam({ ...again, root: "t1" }).tabs[0].focus, "t1");
});

test("no active tab, a shell tab or an unknown layout", () => {
  assert.equal(getStageMember({ tabs: [], active: null }), null);
  assert.equal(getStageMember({ tabs: [{ id: "shell:t8", kind: "shell", term: "t8", layout: "stage" }], active: "shell:t8" }), null);
  assert.equal(openTeam({ tabs: [], active: null, root: "t1", layout: "nope" }).tabs[0].layout, "stage");
  assert.equal(openTeam({ tabs: [], active: "gone", root: "t1" }).tabs.length, 1);
});
