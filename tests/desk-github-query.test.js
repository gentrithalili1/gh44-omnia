// The GitHub tab's search field: which parts of a query are tinted, and the caret staying in sight.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getCaretIndex, getQueryPieces, getTextOffset, hasQueryValue } from "../gh44-omnia/mods/gh44-desk/model/githubQueryText.js";

/** @param {string} text */
const values = (text) => getQueryPieces(text).filter((p) => p.isValue).map((p) => p.text);

test("the value after a known qualifier is tinted, quoted and negated ones too", () => {
  assert.deepEqual(values("is:pr state:open team-review-requested:acme/web cart"), ["pr", "open", "acme/web"]);
  assert.deepEqual(values('label:"needs design" -label:bug'), ['"needs design"', "bug"]);
  assert.deepEqual(values('label:"needs des'), ['"needs des'], "a quote still open while typing");
  assert.deepEqual(values('label:bug,"needs design" x'), ['bug,"needs design"']);
  assert.deepEqual(values("(author:ana OR author:ben) IS:Draft"), ["ana", "ben", "Draft"]);
});

test("no value, an unknown word or a word in the middle is only text", () => {
  for (const text of ["", "label:", "label: bug", "foo:bar", "https://example.com", "xlabel:bug", "cart: totals"]) assert.equal(hasQueryValue(text), false, text);
});

test("the pieces are the whole text, each with its place", () => {
  for (const text of ['  is:open  label:"a b" -author:x foo:bar ', "é:is is:ö", "is:open"]) {
    const pieces = getQueryPieces(text);
    assert.equal(pieces.map((p) => p.text).join(""), text);
    for (const p of pieces) assert.equal(text.slice(p.start, p.start + p.text.length), p.text);
  }
});

test("a long text moves only as far as the caret needs", () => {
  const box = { offset: 0, caret: 0, text: 300, field: 100, room: 6 };
  assert.equal(getTextOffset(box), 0);
  assert.equal(getTextOffset({ ...box, caret: 300 }), 206, "the end, with room for the caret");
  assert.equal(getTextOffset({ ...box, offset: 206, caret: 250 }), 206, "still in sight");
  assert.equal(getTextOffset({ ...box, offset: 206, caret: 150 }), 144);
  assert.equal(getTextOffset({ ...box, offset: 206, caret: 60, text: 60 }), 0, "a text that fits again");
  assert.equal(getTextOffset({ ...box, field: 0, caret: 300 }), 0, "not laid out yet");
});

test("the caret is at the end of the selection that moved", () => {
  const before = { start: 5, end: 5 };
  assert.equal(getCaretIndex({ range: { start: 3, end: 5 }, before, caret: 5 }), 3);
  assert.equal(getCaretIndex({ range: { start: 5, end: 8 }, before, caret: 5 }), 8);
  assert.equal(getCaretIndex({ range: { start: 3, end: 5 }, before: { start: 3, end: 5 }, caret: 3 }), 3, "drawn again");
  assert.equal(getCaretIndex({ range: { start: 0, end: 9 }, before, caret: 5 }), 9);
});
