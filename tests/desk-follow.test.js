import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldZoomStagePane } from "../gh44-omnia/mods/gh44-desk/model/stage.js";

const panes = [
  { pane: "p1", tab: "tbA", terminal: "t1" }, { pane: "p2", tab: "tbA", terminal: "t2" }, { pane: "p3", tab: "tbA", terminal: "t3" },
  { pane: "p7", tab: "tbB", terminal: "t7" }, { pane: "p9", tab: "tbC", terminal: "t9" }, { pane: "p8", tab: "tbA", terminal: "t8" },
];

test("zoom the stage pane only on Stage or Focus, in a tab with other panes, when not zoomed yet", () => {
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "stage", panes }), true);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "focus", panes }), true);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: null, panes }), true);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "grid", panes }), false);
  assert.equal(shouldZoomStagePane({ pane: "p7", layout: "stage", panes }), false);
  assert.equal(shouldZoomStagePane({ pane: "p1", layout: "stage", panes: panes.map((p) => (p.pane === "p1" ? { ...p, zoomed: true } : p)) }), false);
  assert.equal(shouldZoomStagePane({ pane: "nope", layout: "stage", panes }), false);
});
