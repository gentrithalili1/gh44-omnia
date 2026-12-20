import { test } from "node:test";
import assert from "node:assert/strict";
import { getFollowStep } from "../gh44-omnia/mods/gh44-desk/model/follow.js";
import { shouldZoomStagePane, getStageZoomKey } from "../gh44-omnia/mods/gh44-desk/model/stage.js";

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

test("zoom the stage pane only on Stage or Focus, in a tab holding only its team's other panes, when the tab is not zoomed", () => {
  // tbA holds the team's p1, p2, p3 and t8's p8 (a split the person made).
  const team = ["p1", "p2", "p3"];
  const teamOnly = panes.filter((p) => p.pane !== "p8");
  const zoom = (extra) => shouldZoomStagePane({ pane: "p1", layout: "stage", panes: teamOnly, teamPanes: team, ...extra });
  assert.equal(zoom({}), true);
  assert.equal(zoom({ layout: "focus" }), true);
  assert.equal(zoom({ layout: null }), true);
  assert.equal(zoom({ pane: "p2" }), true);
  assert.equal(zoom({ layout: "grid" }), false);
  // A lone pane, a pane Herdr does not list.
  assert.equal(zoom({ pane: "p7" }), false);
  assert.equal(zoom({ pane: "nope" }), false);
  // Herdr's zoom is the tab's and follows its focus: any zoomed pane in the tab means zoomed.
  assert.equal(zoom({ panes: teamOnly.map((p) => (p.pane === "p3" ? { ...p, zoomed: true } : p)) }), false);
  // A split the person made keeps the stock arrangement.
  assert.equal(zoom({ panes }), false);
});

test("the zoom key changes with the member, the layout and the panes of its tab only", () => {
  const key = (extra) => getStageZoomKey({ pane: "p1", layout: "stage", panes, ...extra });
  assert.equal(key({}), key({ panes: [...panes].reverse() }));
  assert.notEqual(key({}), key({ pane: "p2" }));
  assert.notEqual(key({}), key({ layout: "focus" }));
  assert.notEqual(key({}), key({ panes: panes.filter((p) => p.pane !== "p8") }));
  assert.equal(key({}), key({ panes: panes.filter((p) => p.pane !== "p9") }));
});
