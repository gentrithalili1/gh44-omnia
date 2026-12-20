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
