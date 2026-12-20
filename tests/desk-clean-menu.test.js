import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getCleanBlockText, getCleanMenuKey, parseCleanMenuValue, getCleanPaneMenu, CLEAN_MENU_COPY,
} from "../gh44-omnia/mods/gh44-desk/model/cleanMenu.js";
import { getPaneMenu, parseMenuKey } from "../gh44-omnia/mods/gh44-desk/model/menus.js";

const keysOf = (entries) => entries.map((e) => e.key);

test("getCleanBlockText: what Copy message copies from each block", () => {
  assert.equal(getCleanBlockText({ kind: "prompt", id: "p", lines: ["Fix the head", "then ship"], command: null, images: [] }), "Fix the head\nthen ship");
  assert.equal(getCleanBlockText({ kind: "reply", id: "r", text: "Done: **3** files." }), "Done: **3** files.");
  assert.equal(getCleanBlockText({ kind: "note", id: "n", note: "message", from: null, text: "From the lead" }), "From the lead");
  assert.equal(getCleanBlockText({ kind: "report", id: "x", state: "done", label: "2 · audit", address: "t2", word: "done", result: "All green" }), "2 · audit: All green");
  assert.equal(getCleanBlockText({ kind: "skill", id: "s", name: "gh44-plan" }), "gh44-plan");
  assert.equal(getCleanBlockText({ kind: "working", id: "w", state: "working", text: "Working…" }), "");
  assert.equal(getCleanBlockText(null), "");
});

test("the Clean menu key carries the pane, the member and a message with spaces and line breaks", () => {
  const key = getCleanMenuKey({ pane: "p7", member: "t43", text: "Two words\nand: a colon" });
  const { kind, value } = parseMenuKey(key);
  assert.equal(kind, "clean");
  assert.deepEqual(parseCleanMenuValue(value), { pane: "p7", member: "t43", text: "Two words\nand: a colon" });
  // The stage's clean view has no pane of its own.
  assert.deepEqual(parseCleanMenuValue(parseMenuKey(getCleanMenuKey({ pane: "", member: "t43", text: "" })).value), { pane: "", member: "t43", text: "" });
});

test("getCleanPaneMenu: Copy message, Paste, Terminal, then the terminal's pane menu without right-clicks", () => {
  const paneMenu = getPaneMenu({ pane: "p7", terminal: "t43", isInTab: true, isToProgram: false, parent: null, lead: "t41", member: "t43" });
  const menu = getCleanPaneMenu({ member: "t43", text: "Hello", paneMenu });
  assert.deepEqual(keysOf(menu), ["copyMessage", "paste", "c1", "showTerminal", ...keysOf(paneMenu).filter((k) => k !== "rightClicks")]);
  assert.ok(keysOf(menu).includes("newSubAgent"));
  assert.ok(keysOf(menu).includes("closePane"));
  const copy = menu.find((e) => e.key === "copyMessage");
  assert.deepEqual(copy?.action, { kind: "copyText", text: "Hello", what: "message" });
  assert.equal(copy?.label, CLEAN_MENU_COPY.copyMessage);
  assert.deepEqual(menu.find((e) => e.key === "paste")?.action, { kind: "pasteInput", id: "t43" });
  assert.deepEqual(menu.find((e) => e.key === "showTerminal")?.action, { kind: "cleanToTerminal", id: "t43" });
});

test("getCleanPaneMenu: no message under the pointer greys out Copy message; no pane leaves the Clean items", () => {
  const menu = getCleanPaneMenu({ member: "t43", text: "", paneMenu: [] });
  assert.equal(menu.find((e) => e.key === "copyMessage")?.isDisabled, true);
  assert.deepEqual(keysOf(menu), ["copyMessage", "paste", "c1", "showTerminal"]);
});
