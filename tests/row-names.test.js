import { test } from "node:test";
import assert from "node:assert/strict";
import { leadPanes, title, getRowDetails, mixHex, repoNameOf } from "../gh44-omnia/mods/gh44-agents/rowNames.js";

test("a tab's lead pane is its first agent, else its first focused terminal, else its first terminal", () => {
  const shell = { tab: "t1", terminal: "a", program: null, focused: false };
  const focusedShell = { tab: "t1", terminal: "b", program: null, focused: true };
  const claude = { tab: "t1", terminal: "c", program: { agent: true }, focused: false };
  assert.equal(leadPanes([shell, focusedShell]).get("t1"), focusedShell);
  assert.equal(leadPanes([shell, focusedShell, claude]).get("t1"), claude);
  assert.equal(leadPanes([{ tab: "t2", terminal: null }]).has("t2"), false);
});

test("an unnamed tab reads its agent's own title, without the status glyph; a named tab keeps its name", () => {
  const claude = { name: "Claude", key: "claude" };
  assert.equal(title({ name: "Claude", named: false }, { title: "✦  Fix login", program: claude, terminal: "t1" }), "Fix login");
  assert.equal(title({ name: "Login", named: true }, { title: "✦  Fix login", program: claude, terminal: "t1" }), "Login");
  assert.equal(title({ name: "Claude", named: false }, { title: "~/code/web", program: claude, terminal: "t1" }), "Claude");
});

test("a row's detail drops an automatic tab number unless two rows in its space would then read the same", () => {
  const labels = new Map([["a", "3"], ["b", "Fix login"], ["c", "4"], ["d", "5"]]);
  const list = [
    { address: "a", space_name: "web" },
    { address: "b", space_name: "web" },
    { address: "c", space_name: "api" },
    { address: "d", space_name: "api" },
  ];
  const details = getRowDetails({ list, label: (a) => labels.get(a.address) ?? "" });
  assert.deepEqual([...details], [["a", null], ["b", "Fix login"], ["c", "4"], ["d", "5"]]);
});

test("mixHex mixes two #rrggbb colours by a weight; anything else comes back as the first", () => {
  assert.equal(mixHex("#ffffff", "#000000", 0.5), "#808080");
  assert.equal(mixHex("#ff0000", "#0000ff", 1), "#ff0000");
  assert.equal(mixHex("red", "#000000", 0.5), "red");
});

test("a repo's name is its folder's last part, without a trailing slash or .git", () => {
  assert.equal(repoNameOf("/c/web/"), "web");
  assert.equal(repoNameOf("/c/web.git"), "web");
});
