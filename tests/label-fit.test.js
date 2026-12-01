import { test } from "node:test";
import assert from "node:assert/strict";
import { getFittingCount, getChipWidth, CHIP_MAX_WIDTH } from "../gh44-omnia/mods/gh44-omnia/label-fit.js";

const widths = ["#16676", "2h", "recruiter app"].map((text) => getChipWidth({ text }));
const all = widths.reduce((a, b) => a + b, 0) + 2 * 4;

test("every chip shows when they all fit", () => {
  assert.equal(getFittingCount({ widths, width: all }), 3);
});

test("chips that don't fit leave room for the +N chip", () => {
  assert.equal(getFittingCount({ widths, width: all - 1 }), 2);
  assert.equal(getFittingCount({ widths, width: widths[0] + 4 + 32 }), 1);
});

test("no room shows none, no chips show none", () => {
  assert.equal(getFittingCount({ widths, width: 0 }), 0);
  assert.equal(getFittingCount({ widths: [], width: 100 }), 0);
});

test("a chip's width counts what sits beside its text, up to the max", () => {
  assert.equal(getChipWidth({ text: "ab", extra: 12 }), getChipWidth({ text: "abcd" }) - 2 * 6.4 + 12);
  assert.equal(getChipWidth({ text: "x".repeat(200) }), CHIP_MAX_WIDTH);
});
