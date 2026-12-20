import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readHistory, withVisit, getHistoryTarget, getHistoryStep, isBackShown, HISTORY_MAX,
} from "../gh44-omnia/mods/gh44-desk/model/history.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";

const v = (id, isZoomed = false) => ({ id, isZoomed });
const all = () => true;
const EMPTY = { back: [], fwd: [] };

test("a fresh install has an empty history, and junk reads as empty", () => {
  assert.deepEqual(readHistory(getStoreDefault("history")), EMPTY);
  assert.deepEqual(readHistory(null), EMPTY);
  assert.deepEqual(readHistory({ back: [{ id: "t1", isZoomed: true }, 3, null], fwd: "x" }), { back: [v("t1", true)], fwd: [] });
});

test("a jump pushes the agent shown before it and clears forward; the same agent or none changes nothing", () => {
  const h = withVisit({ history: { back: [v("t1")], fwd: [v("t9")] }, from: v("t2", true), to: "t3" });
  assert.deepEqual(h, { back: [v("t1"), v("t2", true)], fwd: [] });
  assert.equal(withVisit({ history: h, from: v("t3"), to: "t3" }), h);
  assert.equal(withVisit({ history: h, from: null, to: "t3" }), h);
});

test("the back list keeps the newest HISTORY_MAX", () => {
  let h = EMPTY;
  for (let i = 0; i < HISTORY_MAX + 5; i += 1) h = withVisit({ history: h, from: v(`t${i}`), to: `t${i + 1}` });
  assert.equal(h.back.length, HISTORY_MAX);
  assert.equal(h.back[0].id, "t5");
});

test("back then forward returns to where you were, full screen kept", () => {
  const start = withVisit({ history: EMPTY, from: v("lead", true), to: "sub" });
  const back = getHistoryStep({ history: start, dir: "back", current: v("sub", true), isKnown: all });
  assert.deepEqual(back?.target, v("lead", true));
  assert.deepEqual(back?.history, { back: [], fwd: [v("sub", true)] });
  const fwd = getHistoryStep({ history: back.history, dir: "fwd", current: v("lead", true), isKnown: all });
  assert.deepEqual(fwd?.target, v("sub", true));
  assert.deepEqual(fwd?.history, { back: [v("lead", true)], fwd: [] });
});

test("back skips agents that are gone and the agent shown now; nothing left is null", () => {
  const history = { back: [v("t1"), v("gone"), v("t3")], fwd: [] };
  const step = getHistoryStep({ history, dir: "back", current: v("t3"), isKnown: (id) => id !== "gone" });
  assert.deepEqual(step?.target, v("t1"));
  assert.deepEqual(step?.history, { back: [], fwd: [v("t3")] });
  assert.equal(getHistoryStep({ history: { back: [v("gone")], fwd: [] }, dir: "back", current: v("t3"), isKnown: (id) => id !== "gone" }), null);
  assert.equal(getHistoryTarget({ history: EMPTY, dir: "fwd", current: "t1", isKnown: all }), null);
  assert.throws(() => getHistoryStep({ history: EMPTY, dir: "up", current: null, isKnown: all }), /unknown history step/);
});

test("the head's back shows after a jump, naming where it goes, but never down from a lead to its own sub agent", () => {
  assert.equal(isBackShown({ target: v("lead"), targetLead: null, current: "sub" }), true);
  assert.equal(isBackShown({ target: v("sibling"), targetLead: "lead", current: "sub" }), true);
  assert.equal(isBackShown({ target: v("other"), targetLead: null, current: "lead" }), true);
  assert.equal(isBackShown({ target: v("sub"), targetLead: "lead", current: "lead" }), false);
  assert.equal(isBackShown({ target: null, targetLead: null, current: "sub" }), false);
});
