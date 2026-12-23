import { test } from "node:test";
import assert from "node:assert/strict";
import { getNewPickerGroups, readPick, isPlace, getPickHint, NEW_PICKER_COPY, PICK_WORK, PICK_FOLDER, PICK_REPOS_FOLDER } from "../gh44-omnia/mods/gh44-desk/model/newPicker.js";

const BASE = {
  spaces: [{ id: "sp1", name: "omnia", branch: "main" }, { id: "wt1", name: "omnia-v2", branch: "omnia-v2" }, { id: "wt2", name: "omnia-v2", branch: "omnia-v2" }, { id: "sp3", name: "web", branch: "main", machine: "mini" }],
  spaceRepos: [{ space: "sp1", repo: "gh44-omnia", main: "/c/Gentrit/gh44-omnia", isWorktree: false },
    { space: "wt1", repo: "gh44-omnia", main: "/c/Gentrit/gh44-omnia", isWorktree: true }, { space: "wt2", repo: "gh44-theme", main: "/c/Gentrit/gh44-theme", isWorktree: true }],
  listed: ["Gentrit/gh44-omnia", "Gentrit/gh44-theme", "Join/frontend", "Join/gateway"],
  pinned: [], collapsed: [], hasReposFolder: true, query: "",
};
const titles = (groups) => groups.map((g) => g.title);
const values = (groups) => groups.flatMap((g) => g.options.map((o) => o.value));

test("the New picker lists New work and Another folder…, each repo once in its folder (an open one goes to its space), and no worktrees", () => {
  const groups = getNewPickerGroups(BASE);
  assert.deepEqual(titles(groups), [null, "Gentrit", "Join", "mini"]);
  assert.deepEqual(values(groups), [PICK_WORK, PICK_FOLDER, "space:sp1", "repo:gh44-theme", "repo:frontend", "repo:gateway", "new:mini"]);
  assert.deepEqual(groups[1].options.map((o) => [o.label, o.hint ?? null]), [["gh44-omnia", "open"], ["gh44-theme", null]]);
  assert.equal(groups[0].options[0].hint, "⌘⇧N");
});

test("a folder folds as in New work's [where], pinned repos come first, no Auto and no Recent", () => {
  const groups = getNewPickerGroups({ ...BASE, collapsed: ["Join"], pinned: ["gateway"] });
  assert.deepEqual(titles(groups), [null, "Pinned", "Gentrit", "Join", "mini"]);
  assert.deepEqual(groups.map((g) => g.isFolded ?? null), [null, null, false, true, null]);
});

test("typed words find repos in folded folders too, then start work with the words", () => {
  const groups = getNewPickerGroups({ ...BASE, collapsed: ["Join"], query: "front" });
  assert.deepEqual(values(groups), ["repo:frontend", PICK_WORK]);
  assert.equal(groups[0].isFolded, false);
  const none = getNewPickerGroups({ ...BASE, query: " fix the login bug " });
  assert.deepEqual(none.flatMap((g) => g.options.map((o) => o.label)), [NEW_PICKER_COPY.startWith("fix the login bug")]);
});

test("without a repos folder the picker offers to choose one", () => {
  assert.deepEqual(values(getNewPickerGroups({ ...BASE, listed: [], hasReposFolder: false })).slice(0, 3), [PICK_WORK, PICK_FOLDER, PICK_REPOS_FOLDER]);
});

test("a pick reads back as its place or action, and only places take a task", () => {
  assert.deepEqual(readPick("repo:frontend"), { kind: "repo", repo: "frontend" });
  assert.deepEqual(readPick("space:a:b"), { kind: "space", space: "a:b" });
  assert.deepEqual(readPick("new:mini"), { kind: "machine", machine: "mini" });
  assert.throws(() => readPick("auto"));
  assert.deepEqual([PICK_WORK, PICK_FOLDER, "repo:x", "new:mini"].map(isPlace), [false, false, true, true]);
  assert.equal(getPickHint("repo:x"), NEW_PICKER_COPY.hintRepo);
  assert.equal(getPickHint(null), "");
});
