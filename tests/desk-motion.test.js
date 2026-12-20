import { test } from "node:test";
import assert from "node:assert/strict";
import { getMotion, isReducedMotionOutput, DURATION, EASING, SPIN_MS } from "../gh44-omnia/mods/gh44-desk/model/motion.js";

test("motion uses the comp's durations and maps its easing to ease-out", () => {
  const motion = getMotion();
  assert.deepEqual(DURATION, { fast: 120, base: 180, slow: 260 });
  assert.equal(motion.fast, 120);
  assert.equal(motion.base, 180);
  assert.equal(motion.slow, 260);
  assert.equal(motion.spinMs, SPIN_MS);
  assert.equal(SPIN_MS, 1100);
  assert.equal(motion.popRise, 4);
  assert.equal(motion.toastRise, 6);
  assert.equal(motion.flipMs, 16);
  assert.equal(EASING, "ease-out");
  assert.equal(motion.isReduced, false);
});

test("reduced motion gives zeros for every duration, rise, flip and spin", () => {
  const motion = getMotion({ isReduced: true });
  for (const key of ["fast", "base", "slow", "spinMs", "popRise", "toastRise", "flipMs"]) assert.equal(motion[key], 0, key);
  assert.equal(motion.isReduced, true);
  assert.equal(motion.easing, EASING);
});

test("reduce motion reads on only from stdout 1 with exit 0", () => {
  assert.equal(isReducedMotionOutput({ code: 0, stdout: "1\n" }), true);
  assert.equal(isReducedMotionOutput({ code: 0, stdout: "0\n" }), false);
  // The key is missing until the person sets it: exit 1
  assert.equal(isReducedMotionOutput({ code: 1, stdout: "", stderr: "does not exist" }), false);
  assert.equal(isReducedMotionOutput(null), false);
});

import { lerpBox, getEaseOut, getFlightBox, isSameBox } from "../gh44-omnia/mods/gh44-desk/model/motion.js";

const tileBox = { x: 280, y: 760, width: 260, height: 112 };
const stageBox = { x: 280, y: 40, width: 800, height: 712 };

test("lerpBox goes from one box to the other, clamped to the ends", () => {
  assert.deepEqual(lerpBox({ from: tileBox, to: stageBox, t: 0 }), tileBox);
  assert.deepEqual(lerpBox({ from: tileBox, to: stageBox, t: 1 }), stageBox);
  assert.deepEqual(lerpBox({ from: tileBox, to: stageBox, t: 0.5 }), { x: 280, y: 400, width: 530, height: 412 });
  assert.deepEqual(lerpBox({ from: tileBox, to: stageBox, t: -1 }), tileBox);
  assert.deepEqual(lerpBox({ from: tileBox, to: stageBox, t: 2 }), stageBox);
});

test("ease-out runs ahead early and lands on 1", () => {
  assert.equal(getEaseOut(0), 0);
  assert.equal(getEaseOut(1), 1);
  assert.ok(getEaseOut(0.5) > 0.5);
  assert.equal(getEaseOut(-0.2), 0);
  assert.equal(getEaseOut(3), 1);
});

test("a flight's box follows ease-out over its duration", () => {
  const mid = getFlightBox({ from: tileBox, to: stageBox, elapsed: 130, duration: 260 });
  assert.deepEqual(mid, lerpBox({ from: tileBox, to: stageBox, t: getEaseOut(0.5) }));
  assert.deepEqual(getFlightBox({ from: tileBox, to: stageBox, elapsed: 400, duration: 260 }), stageBox);
  // No duration (reduced motion): already there.
  assert.deepEqual(getFlightBox({ from: tileBox, to: stageBox, elapsed: 0, duration: 0 }), stageBox);
});

test("boxes within half a pixel count as the same", () => {
  assert.equal(isSameBox(tileBox, { ...tileBox, width: 260.4 }), true);
  assert.equal(isSameBox(tileBox, { ...tileBox, y: 761 }), false);
});
