import { test } from "node:test";
import assert from "node:assert/strict";
import { getRestorePlacement, getShownPlacement } from "../gh44-omnia/mods/gh44-desk/model/restore.js";

const newId = (/** @type {"sp" | "tb"} */ prefix) => `${prefix}-new`;

test("a restored lead opens in a new tab of its space, never its old tab; a new space when its space is gone", () => {
  assert.deepEqual(getRestorePlacement({ space: "sp1", lead: null, spaceIds: ["sp1", "sp2"], newId }), { space: "sp1", tab: "tb-new" });
  assert.deepEqual(getRestorePlacement({ space: "sp9", lead: null, spaceIds: ["sp1"], newId }), { space: "sp-new", tab: "tb-new" });
  assert.deepEqual(getRestorePlacement({ space: "unlabeled:web", lead: null, spaceIds: ["sp1"], newId }), { space: "sp-new", tab: "tb-new" });
});

test("a sub agent opens in its restored lead's tab", () => {
  const lead = { space: "sp1", tab: "tb-lead" };
  assert.deepEqual(getRestorePlacement({ space: "sp2", lead, spaceIds: ["sp1", "sp2"], newId }), lead);
});

test("where a live lead shows: its terminal's pane, else its Clean slot, with the tab's space", () => {
  const spaces = [{ id: "sp1", tabs: [{ id: "tb1" }] }, { id: "sp2", tabs: [{ id: "tb2" }] }];
  const slotMemberOf = (/** @type {any} */ p) => (p.pane.startsWith("omnia-slot:") ? p.pane.slice("omnia-slot:".length) : null);
  const panes = [{ pane: "p1", terminal: "t1", tab: "tb1" }, { pane: "omnia-slot:t2", terminal: null, tab: "tb2" }];
  assert.deepEqual(getShownPlacement({ address: "t1", panes, spaces, slotMemberOf }), { space: "sp1", tab: "tb1" });
  assert.deepEqual(getShownPlacement({ address: "t2", panes, spaces, slotMemberOf }), { space: "sp2", tab: "tb2" });
  assert.equal(getShownPlacement({ address: "t3", panes, spaces, slotMemberOf }), null);
});
