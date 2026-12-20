import { test } from "node:test";
import assert from "node:assert/strict";
import { getStatusLine, getKeyLabel } from "../gh44-omnia/mods/gh44-desk/model/status.js";
import { getNextRight, isRightOpen } from "../gh44-omnia/mods/gh44-desk/model/right.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const world = getDeskWorld(getDemoInput({ now: 1_000_000_000 }));
// The demo world: agents that need you plus the blocked one.
const NEEDS = "3 need you";

test("status bar: this computer, the stage member's space and branch, the agent counts", () => {
  const line = getStatusLine({ world, stage: "t43" });
  assert.deepEqual(line, { machine: "This computer", place: "gh44-omnia · omnia-v2", counts: "12 agents · 6 working", needs: NEEDS });
});

test("status bar: a remote space names its machine; no stage member shows counts only", () => {
  assert.equal(getStatusLine({ world, stage: "t71" }).machine, "mini");
  assert.deepEqual(getStatusLine({ world, stage: null }), { machine: "This computer", place: null, counts: "12 agents · 6 working", needs: NEEDS });
});

test("status bar: a shell tab names its terminal's space (slice 3.6)", () => {
  assert.deepEqual(getStatusLine({ world, stage: null, shellSpace: "theme" }), { machine: "This computer", place: "gh44-theme · state-tokens", counts: "12 agents · 6 working", needs: NEEDS });
  assert.equal(getStatusLine({ world, stage: null, shellSpace: "nope" }).place, null);
});

test("status bar: n need you counts waits and blocks, gone when nothing waits (round 4)", () => {
  const calm = { ...world, members: world.members.map((m) => ({ ...m, state: "idle" })) };
  assert.equal(getStatusLine({ world: calm, stage: null }).needs, null);
  const one = { ...calm, members: calm.members.map((m, i) => (i === 0 ? { ...m, state: "needs" } : m)) };
  assert.equal(getStatusLine({ world: one, stage: null }).needs, "1 needs you");
});

test("palette hint: a keys.json chord as the Mac shows it", () => {
  assert.equal(getKeyLabel("cmd-shift-p"), "⌘⇧P");
  assert.equal(getKeyLabel("ctrl-alt-k"), "⌃⌥K");
  assert.equal(getKeyLabel(undefined), null);
});

test("right island: its icon tab toggles it, another one switches to it", () => {
  assert.equal(getNextRight({ right: "overview", pick: "overview" }), "closed");
  assert.equal(getNextRight({ right: "overview", pick: "changes" }), "changes");
  assert.equal(getNextRight({ right: "closed", pick: "overview" }), "overview");
  assert.throws(() => getNextRight({ right: "closed", pick: "nope" }), /unknown right island/);
  assert.equal(isRightOpen("closed"), false);
  assert.equal(isRightOpen(null), false);
  assert.equal(isRightOpen("changes"), true);
});
