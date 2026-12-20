import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TOAST_MS, pushToast, getShownToast, getToastLeftMs, dropToast, getUndoToast, getClosedTabText,
} from "../gh44-omnia/mods/gh44-desk/model/toasts.js";

const undo = { kind: "restoreTab", index: 1 };

test("one toast at a time: a new one replaces the shown one", () => {
  const first = pushToast({ id: "a", text: "one", now: 0 });
  const second = pushToast({ id: "b", text: "two", undo, now: 10 });
  assert.equal(first.length, 1);
  assert.deepEqual(second, [{ id: "b", text: "two", undo, at: 10 }]);
});

test("a toast shows 5.2s with Undo and 2.6s without", () => {
  assert.deepEqual(TOAST_MS, { undo: 5200, plain: 2600 });
  const plain = pushToast({ id: "a", text: "Sent 1", now: 1000 });
  assert.equal(getShownToast({ toasts: plain, now: 3599 })?.id, "a");
  assert.equal(getShownToast({ toasts: plain, now: 3600 }), null);
  const withUndo = pushToast({ id: "b", text: "Closed", undo, now: 1000 });
  assert.equal(getShownToast({ toasts: withUndo, now: 6199 })?.id, "b");
  assert.equal(getShownToast({ toasts: withUndo, now: 6200 }), null);
  assert.equal(getToastLeftMs({ toast: withUndo[0], now: 2000 }), 4200);
  assert.equal(getToastLeftMs({ toast: withUndo[0], now: 9000 }), 0);
  assert.equal(getShownToast({ toasts: null, now: 0 }), null);
  assert.equal(getShownToast({ toasts: [{ id: "x" }], now: 0 }), null);
});

test("⌘Z takes the Undo of the toast still showing, and nothing else", () => {
  const withUndo = pushToast({ id: "b", text: "Closed", undo, now: 0 });
  assert.equal(getUndoToast({ toasts: withUndo, now: 100 })?.id, "b");
  assert.equal(getUndoToast({ toasts: withUndo, now: 6000 }), null);
  assert.equal(getUndoToast({ toasts: pushToast({ id: "a", text: "Sent", now: 0 }), now: 100 }), null);
  assert.deepEqual(dropToast({ toasts: withUndo, id: "b" }), []);
  assert.deepEqual(dropToast({ toasts: withUndo, id: "z" }), withUndo);
});

test("the close toast's words are the comp's", () => {
  assert.equal(getClosedTabText("Omnia redesign"), "Closed the tab. Omnia redesign keeps running in the sidebar.");
});
