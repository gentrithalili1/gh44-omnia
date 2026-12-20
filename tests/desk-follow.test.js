import { test } from "node:test";
import assert from "node:assert/strict";
import { getFollowStep } from "../gh44-omnia/mods/gh44-desk/model/follow.js";
import { shouldZoomStagePane } from "../gh44-omnia/mods/gh44-desk/model/stage.js";

// Herdr tab tbA holds the lead t1 and its children t2, t3; tbB holds agent t7; tbC a shell t9.
const members = [{ id: "t1", root: "t1" }, { id: "t2", root: "t1" }, { id: "t3", root: "t1" }, { id: "t7", root: "t7" }];
const panes = [
  { pane: "p1", tab: "tbA", terminal: "t1" }, { pane: "p2", tab: "tbA", terminal: "t2" }, { pane: "p3", tab: "tbA", terminal: "t3" },
  { pane: "p7", tab: "tbB", terminal: "t7" }, { pane: "p9", tab: "tbC", terminal: "t9" }, { pane: "p8", tab: "tbA", terminal: "t8" },
];
const teamTab = { id: "team:t1", kind: "team", root: "t1", focus: "t1" };
const step = (extra) => getFollowStep({ terminal: null, last: "t1", members, tabs: [teamTab], active: teamTab.id, panes, ...extra });

test("follow: no change of focus, or Desk's own focus on its stage member, does nothing", () => {
  assert.deepEqual(step({ terminal: "t1", last: "t1" }), { kind: "none" });
  assert.deepEqual(step({ terminal: "t1", last: "t7" }), { kind: "none" });
  assert.deepEqual(step({ terminal: null }), { kind: "none" });
});

test("follow: a pane of the shown team's Herdr tab becomes the stage member; a split shell there changes nothing", () => {
  assert.deepEqual(step({ terminal: "t2" }), { kind: "team", root: "t1", focus: "t2" });
  assert.deepEqual(step({ terminal: "t8" }), { kind: "none" });
});

test("follow: an agent elsewhere opens its team's tab; a plain terminal its shell tab; a paneless one nothing", () => {
  assert.deepEqual(step({ terminal: "t7" }), { kind: "team", root: "t7", focus: "t7" });
  assert.deepEqual(step({ terminal: "t9" }), { kind: "shell", term: "t9" });
  assert.deepEqual(step({ terminal: "t40" }), { kind: "none" });
});

test("follow: with no Desk tab (empty desk), a new tab's terminal opens its tab", () => {
  assert.deepEqual(getFollowStep({ terminal: "t9", last: null, members, tabs: [], active: null, panes }), { kind: "shell", term: "t9" });
  const shellTab = { id: "shell:t9", kind: "shell", term: "t9" };
  assert.deepEqual(getFollowStep({ terminal: "t9", last: "t1", members, tabs: [shellTab], active: shellTab.id, panes }), { kind: "none" });
});

test("zoom the stage pane only on Stage or Focus, in a tab with other panes, when not zoomed yet", () => {
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "stage", panes }), true);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "focus", panes }), true);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: null, panes }), true);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "grid", panes }), false);
  assert.equal(shouldZoomStagePane({ pane: "p7", layout: "stage", panes }), false);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "stage", panes: panes.map((p) => (p.pane === "p1" ? { ...p, zoomed: true } : p)) }), false);
  assert.equal(shouldZoomStagePane({ pane: "nope", layout: "stage", panes }), false);
});
