import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getRowClick, pruneSelection, selectAll, getSelectionBar, getSelectionKey, isUndoShown, getUndoText, getUndoTarget, UNDO_CLOSE_COMMAND, UNDO_MS } from "../gh44-omnia/mods/gh44-omnia/oncall/selection.js";

const ids = ["a", "b", "c", "d", "e"];
const none = { shift: false, control: false, alt: false, platform: false };

test("a plain click with nothing selected opens the row and sets the anchor", () => {
  assert.deepEqual(getRowClick({ selection: { ids: [], anchor: null }, shown: ids, id: "b", modifiers: none, isOnBox: false }), {
    kind: "open", selection: { ids: [], anchor: "b" },
  });
});

test("cmd, ctrl or the checkbox toggles the row, and so does a plain click while any row is selected", () => {
  const empty = { ids: [], anchor: null };
  for (const [modifiers, isOnBox] of [[{ ...none, platform: true }, false], [{ ...none, control: true }, false], [none, true]]) {
    assert.deepEqual(getRowClick({ selection: empty, shown: ids, id: "c", modifiers, isOnBox }), { kind: "select", selection: { ids: ["c"], anchor: "c" } });
  }
  assert.deepEqual(getRowClick({ selection: { ids: ["a", "c"], anchor: "a" }, shown: ids, id: "c", modifiers: none, isOnBox: false }), {
    kind: "select", selection: { ids: ["a"], anchor: "c" },
  });
  assert.deepEqual(getRowClick({ selection: { ids: ["a"], anchor: "a" }, shown: ids, id: "d", modifiers: none, isOnBox: false }), {
    kind: "select", selection: { ids: ["a", "d"], anchor: "d" },
  });
});

test("shift+click ranges from the anchor in the shown order and keeps the anchor", () => {
  const shift = { ...none, shift: true };
  // After a plain click (nothing selected yet) the range is added.
  assert.deepEqual(getRowClick({ selection: { ids: [], anchor: "d" }, shown: ids, id: "b", modifiers: shift, isOnBox: false }), {
    kind: "select", selection: { ids: ["b", "c", "d"], anchor: "d" },
  });
  // A selected anchor adds the range to the picks.
  assert.deepEqual(getRowClick({ selection: { ids: ["a"], anchor: "a" }, shown: ids, id: "c", modifiers: shift, isOnBox: false }), {
    kind: "select", selection: { ids: ["a", "b", "c"], anchor: "a" },
  });
  // An anchor just deselected removes the range.
  assert.deepEqual(getRowClick({ selection: { ids: ["a", "b", "e"], anchor: "c" }, shown: ids, id: "a", modifiers: shift, isOnBox: false }), {
    kind: "select", selection: { ids: ["e"], anchor: "c" },
  });
});

test("shift+click without an anchor in the list toggles the row", () => {
  const shift = { ...none, shift: true };
  assert.deepEqual(getRowClick({ selection: { ids: [], anchor: null }, shown: ids, id: "b", modifiers: shift, isOnBox: false }), {
    kind: "select", selection: { ids: ["b"], anchor: "b" },
  });
  assert.deepEqual(getRowClick({ selection: { ids: ["a"], anchor: "gone" }, shown: ids, id: "b", modifiers: shift, isOnBox: false }), {
    kind: "select", selection: { ids: ["a", "b"], anchor: "b" },
  });
});

test("rows that leave the shown list leave the selection, and the anchor with them", () => {
  assert.deepEqual(pruneSelection({ selection: { ids: ["a", "x", "c"], anchor: "x" }, shown: ids }), { ids: ["a", "c"], anchor: null });
  assert.deepEqual(pruneSelection({ selection: { ids: ["a"], anchor: "b" }, shown: ids }), { ids: ["a"], anchor: "b" });
});

test("select all picks every shown row, keeping the anchor", () => {
  assert.deepEqual(selectAll({ selection: { ids: ["c"], anchor: "c" }, shown: ids }), { ids: ["c", "a", "b", "d", "e"], anchor: "c" });
});

/** @param {string} issueId @param {Record<string, unknown>} [patch] */
const decision = (issueId, patch = {}) => /** @type {any} */ ({ issueId, decidedAt: "2026-12-01T10:00:00Z", outcome: "reported", isNotified: true, ...patch });

test("the bar marks only the picks in Needs you, and says how many when that is not all of them", () => {
  const needsYou = decision("1");
  const seenOne = decision("2");
  const ignored = decision("3", { outcome: "ignored", isNotified: false });
  const seen = ["2@2026-12-01T10:00:00Z"];
  const all = getSelectionBar({ selected: [needsYou], shownCount: 1, seen });
  assert.deepEqual(all, { count: 1, shownCount: 1, isAll: true, toMark: [needsYou], markLabel: "Mark as seen", markTip: "Out of Needs you, kept in All", isMarkDisabled: false });
  const some = getSelectionBar({ selected: [needsYou, seenOne, ignored], shownCount: 5, seen });
  assert.deepEqual(some, { count: 3, shownCount: 5, isAll: false, toMark: [needsYou], markLabel: "Mark 1 as seen", markTip: "Out of Needs you, kept in All", isMarkDisabled: false });
  const nothing = getSelectionBar({ selected: [seenOne, ignored], shownCount: 2, seen });
  assert.deepEqual(nothing, { count: 2, shownCount: 2, isAll: true, toMark: [], markLabel: "Mark as seen", markTip: "Nothing in the selection is in Needs you", isMarkDisabled: true });
});

test("Esc clears and cmd+A selects all; cmd+Z and other keys are not the selection's", () => {
  assert.equal(getSelectionKey("escape"), "clear");
  assert.equal(getSelectionKey("cmd-a"), "selectAll");
  for (const key of ["cmd-z", "a", "z", "cmd-shift-z", "j", "space"]) assert.equal(getSelectionKey(key), null);
});

test("cmd+Z undoes Mark as seen while its toast shows, else hands on to the agents' undo close", () => {
  const undo = { decisions: [], at: 1_000 };
  assert.equal(getUndoTarget({ undo, now: 1_000 + UNDO_MS - 1 }), "oncall");
  assert.equal(getUndoTarget({ undo, now: 1_000 + UNDO_MS }), "close");
  assert.equal(getUndoTarget({ undo: null, now: 1_000 }), "close");
  assert.equal(UNDO_CLOSE_COMMAND, "gh44-agents.undo-close");
});

test("the Omnia layout binds cmd+Z to gh44-omnia.undo, in its own keys and the full ones", () => {
  for (const file of ["../gh44-omnia/keys.json", "../keys.json"]) {
    const keys = JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
    assert.equal(keys["layout:gh44-omnia"]["cmd-z"], "gh44-omnia.undo", file);
  }
});

test("the undo toast shows for 6 seconds after Mark as seen", () => {
  assert.equal(UNDO_MS, 6000);
  const undo = { decisions: [decision("1")], at: 1_000 };
  assert.equal(isUndoShown({ undo: null, now: 1_000 }), false);
  assert.equal(isUndoShown({ undo, now: 6_999 }), true);
  assert.equal(isUndoShown({ undo, now: 7_000 }), false);
});

test("the undo toast says how many issues were marked", () => {
  assert.equal(getUndoText(1), "Marked 1 issue as seen");
  assert.equal(getUndoText(3), "Marked 3 issues as seen");
});
