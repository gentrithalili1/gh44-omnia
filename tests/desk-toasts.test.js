import { test } from "node:test";
import assert from "node:assert/strict";
import { UNDO_MS, splitToast, getNote, pushUndo, dropUndo, findUndo, dropCard, getClosedTabText } from "../gh44-omnia/mods/gh44-desk/model/toasts.js";

const undo = { kind: "restoreTab", index: 1 };

test("a toast's text is a card's title and body: a failure's reason, the next sentence, the brackets at the end", () => {
  const split = (text) => Object.values(splitToast(text));
  assert.deepEqual(split(getClosedTabText("Omnia redesign")), ["Closed the tab", "Omnia redesign keeps running in the sidebar."]);
  assert.deepEqual(split("Could not rename audit: hc refused. Try again."), ["Could not rename audit", "hc refused. Try again."]);
  assert.deepEqual(split("Renamed to audit-2 (Herdr pane title, kept on resume)."), ["Renamed to audit-2", "Herdr pane title, kept on resume"]);
  assert.deepEqual(split("Renamed to fix: audit."), ["Renamed to fix: audit", ""]);
  assert.deepEqual(split("Saved to Drafts"), ["Saved to Drafts", ""]);
});

test("a card is a success with an Undo button, a warning when something failed, else info", () => {
  assert.deepEqual(getNote({ id: "a", text: "Moved audit.", hasUndo: true }), {
    title: "Moved audit", body: "", level: "success", timeout: UNDO_MS,
    action: { name: "gh44-desk.undo:a", args: { label: "Undo", shortcut: "⌘Z" } },
  });
  assert.deepEqual(getNote({ id: "a", text: "Could not stop audit: gone", hasUndo: false }), { title: "Could not stop audit", body: "gone", level: "warning" });
  assert.equal(getNote({ id: "a", text: "Saved to Drafts", hasUndo: false }).level, "info");
});

test("⌘Z takes the newest Undo whose card still shows; a card's button takes its own", () => {
  const card = (id) => ({ action: { name: `gh44-desk.undo:${id}` } });
  const pending = pushUndo({ pending: pushUndo({ pending: [], id: "a", undo, now: 0 }), id: "b", undo, now: 10 });
  const find = (cards, id = null, now = 100) => findUndo({ pending, cards, id, now })?.id ?? null;
  assert.equal(find([card("b"), card("a")]), "b");
  assert.equal(find([card("a")]), "a", "b was closed with ×");
  assert.equal(find([{ title: "no action" }]), null);
  assert.equal(find(undefined), null);
  assert.equal(find([card("b"), card("a")], null, 9_000), null, "their time is up");
  assert.equal(find([], "a", 9_000), "a", "the button's click takes its card away first");
  assert.deepEqual(dropUndo({ pending, id: "b" }).map((p) => p.id), ["a"]);
  assert.deepEqual(pushUndo({ pending, id: "c", undo, now: 9_000 }).map((p) => p.id), ["c"]);
  assert.deepEqual(dropCard({ cards: [card("a"), card("b")], id: "a" }), [card("b")]);
});
