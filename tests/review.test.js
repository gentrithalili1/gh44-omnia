import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDiff, filterFiles, filterPaths, readEditedFiles, nextAgent, countBlocks, needsRejectConfirm } from "../gh44-omnia/mods/gh44-omnia/review/state.js";

// Recorded with git in a repo of three tracked files and one new one: app.js has one hunk with two
// change blocks (b -> B, e -> E1 E2), pnpm-lock.yaml one line, src/old.js lost its last line, and
// src/new.js is untracked (git diff --no-index /dev/null).
const WORKTREE_DIFF = readFileSync(new URL("./fixtures/review-worktree.diff", import.meta.url), "utf8");

test("a recorded diff parses into files, hunks and change blocks: a hunk with two runs of +/- lines gives two blocks", () => {
  const files = parseDiff(WORKTREE_DIFF);
  assert.deepEqual(files.map((f) => [f.path, f.status, f.add, f.del]), [
    ["app.js", "M", 3, 2], ["pnpm-lock.yaml", "M", 1, 1], ["src/old.js", "M", 0, 1], ["src/new.js", "A", 2, 0],
  ]);
  const app = files[0];
  assert.equal(app.hunks.length, 1);
  assert.equal(app.blocks.length, 2);
  assert.deepEqual(app.blocks.map((b) => [b.oldLines, b.newLines]), [[["b"], ["B"]], [["e"], ["E1", "E2"]]]);
  // Line numbers: + and context rows by the new file, - rows by the old one.
  assert.deepEqual(app.hunks[0].rows.slice(0, 5).map((r) => [r.kind, r.text, r.kind === "-" ? r.oldNo : r.newNo, r.block]), [
    [" ", "a", 1, null], ["-", "b", 2, 0], ["+", "B", 2, 0], [" ", "c", 3, null], [" ", "d", 4, null],
  ]);
  assert.deepEqual(files[3].blocks.map((b) => [b.oldLines, b.newLines]), [[[], ["new", "file"]]]);
  assert.equal(countBlocks(files), 5);
  assert.deepEqual(parseDiff(""), []);
});

test("refreshing with a new edit elsewhere keeps every untouched block's id, so the list and its scroll stay put", () => {
  const before = parseDiff(WORKTREE_DIFF);
  const after = parseDiff(WORKTREE_DIFF.replace("+two", "+three"));
  assert.deepEqual(after[0].blocks.map((b) => b.id), before[0].blocks.map((b) => b.id));
  assert.equal(new Set(before.flatMap((f) => f.blocks.map((b) => b.id))).size, 5);
});

test("the list keeps the files the agent edited; All files lists the rest read-only; reviewIgnore drops pnpm-lock.yaml from both", () => {
  const files = parseDiff(WORKTREE_DIFF);
  const ignore = ["pnpm-lock.yaml", "*.snap", "dist/**"];
  const edited = ["app.js", "src/new.js"];
  const own = filterFiles({ files, edited, isAll: false, ignore });
  assert.deepEqual(own.files.map((f) => f.path), ["app.js", "src/new.js"]);
  assert.deepEqual(own.others.map((f) => f.path), []);
  assert.equal(own.hiddenCount, 1);
  const all = filterFiles({ files, edited, isAll: true, ignore });
  assert.deepEqual(all.others.map((f) => f.path), ["src/old.js"]);
  // No transcript: every file is the agent's to review, still without the ignored ones.
  const none = filterFiles({ files, edited: null, isAll: false, ignore });
  assert.deepEqual(none.files.map((f) => f.path), ["app.js", "src/old.js", "src/new.js"]);
  // Globs: a name without a slash matches in any folder, ** spans folders.
  const deep = parseDiff(WORKTREE_DIFF.replaceAll("pnpm-lock.yaml", "web/pnpm-lock.yaml").replaceAll("src/old.js", "dist/a/old.js"));
  assert.deepEqual(filterFiles({ files: deep, edited: null, isAll: false, ignore }).files.map((f) => f.path), ["app.js", "src/new.js"]);
});

test("the files the agent edited come from its transcript's Edit, MultiEdit and Write calls, inside the repo, once each", () => {
  const output = [
    '"name":"Edit","input":{"file_path":"/repo/app.js"',
    '"name":"Write","input":{"file_path":"/repo/src/new.js"',
    '"name":"MultiEdit","input":{"file_path":"/repo/app.js"',
    '"name":"Write","input":{"file_path":"/tmp/scratch.md"',
    '"name":"Edit","input":{"file_path":"/repo/we\\"ird.js"',
    "garbage",
  ].join("\n");
  assert.deepEqual(readEditedFiles({ output, root: "/repo" }), ["app.js", "src/new.js", 'we"ird.js']);
});

test("the tab follows the focused agent and stays on it while the panel or a plain shell has focus", () => {
  const agentTab = { spaceId: "s1", tabId: "tab1", tabName: "plan", branch: "feat", folder: "/repo", terminal: "t7", isAgent: true, agent: null };
  const followed = nextAgent({ prev: null, focused: agentTab });
  assert.deepEqual(followed, { address: "t7", name: "plan", folder: "/repo", branch: "feat" });
  const shell = { ...agentTab, tabName: "zsh", terminal: "t9", isAgent: false };
  assert.equal(nextAgent({ prev: followed, focused: shell }), followed);
  assert.equal(nextAgent({ prev: followed, focused: null }), followed);
  assert.deepEqual(nextAgent({ prev: followed, focused: { ...agentTab, tabName: "impl", terminal: "t8" } }), { address: "t8", name: "impl", folder: "/repo", branch: "feat" });
  assert.equal(nextAgent({ prev: null, focused: shell }), null);
});

test("with shouldConfirmReject on, Reject all and a file's Reject ask first; a block's Reject never asks", () => {
  assert.equal(needsRejectConfirm({ scope: "all", shouldConfirmReject: true }), true);
  assert.equal(needsRejectConfirm({ scope: "file", shouldConfirmReject: true }), true);
  assert.equal(needsRejectConfirm({ scope: "block", shouldConfirmReject: true }), false);
  assert.equal(needsRejectConfirm({ scope: "all", shouldConfirmReject: false }), false);
});

test("new files to read: the edited ones (all with All files on or no transcript), never the ignored ones", () => {
  const paths = ["src/new.js", "notes.md", "web/pnpm-lock.yaml"];
  const ignore = ["pnpm-lock.yaml"];
  assert.deepEqual(filterPaths({ paths, edited: ["src/new.js"], isAll: false, ignore }), ["src/new.js"]);
  assert.deepEqual(filterPaths({ paths, edited: ["src/new.js"], isAll: true, ignore }), ["src/new.js", "notes.md"]);
  assert.deepEqual(filterPaths({ paths, edited: null, isAll: false, ignore }), ["src/new.js", "notes.md"]);
});
