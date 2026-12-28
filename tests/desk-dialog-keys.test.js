// Esc in Desk's dialogs (parts/dialogKeys.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getEscapeKeys } from "../gh44-omnia/mods/gh44-desk/parts/dialogKeys.js";

const PARTS = new URL("../gh44-omnia/mods/gh44-desk/parts/", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, PARTS), "utf8");

test("esc is bound in the dialog and in its text fields", () => {
  assert.deepEqual(getEscapeKeys({ context: "DeskX", action: "x-close" }), [
    { keystroke: "escape", action: "x-close", context: "DeskX" },
    { keystroke: "escape", action: "x-close", context: "DeskX > Input" },
  ]);
});

// The layout's keys.json gives esc in all of gh44-desk to the sidebar, so a dialog without its own
// binding never closes with it.
test("every dialog binds esc itself", () => {
  for (const name of ["settings.js", "closeAsk.js", "githubDetails.js"]) assert.match(read(name), /\.\.\.getEscapeKeys\(/, name);
  for (const name of ["viewEditor.js", "worktrees.js", "newWork.js", "menu.js"]) assert.match(read(name), /keystroke: "escape"/, name);
});
