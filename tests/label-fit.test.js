import { test } from "node:test";
import assert from "node:assert/strict";
import { getFittingLabelCount, getLabelTagWidth, LABEL_NAME_MAX_WIDTH } from "../mods/hub/label-fit.js";

const labels = ["frontend", "bug", "recruiter app"];
const all = labels.map(getLabelTagWidth).reduce((a, b) => a + b, 0) + 2 * 4;

test("every label shows when they all fit", () => {
  assert.equal(getFittingLabelCount({ labels, width: all }), 3);
});

test("labels that don't fit leave room for the +N tag", () => {
  assert.equal(getFittingLabelCount({ labels, width: all - 1 }), 2);
  assert.equal(getFittingLabelCount({ labels, width: getLabelTagWidth("frontend") + 4 + 26 }), 1);
});

test("no room or an unmeasured slot shows none", () => {
  assert.equal(getFittingLabelCount({ labels, width: 0 }), 0);
  assert.equal(getFittingLabelCount({ labels: [], width: 100 }), 0);
});

test("a long label is cut off at the tag's max width", () => {
  assert.equal(getLabelTagWidth("x".repeat(200)), LABEL_NAME_MAX_WIDTH);
});
