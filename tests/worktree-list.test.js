import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseCheckouts, getShownCheckouts, getCheckoutCount, formatAge, toTilde, getSpacesInCheckout,
  getRemoveStep, getRemoveCommands, getRiskText, getChosenAfterRemove,
} from "../gh44-omnia/mods/gh44-spaces/worktreeList.js";

const listText = [
  "worktree /r/app\nHEAD aaa\nbranch refs/heads/main",
  "worktree /w/app/old\nHEAD bbb\nbranch refs/heads/old",
  "worktree /w/app/new\nHEAD ccc\nbranch refs/heads/feat/new\nlocked busy",
  "worktree /w/app/gone\nHEAD ddd\nbranch refs/heads/gone\nprunable gitdir file points to non-existent location",
  "worktree /w/app/loose\nHEAD eee\ndetached",
].join("\n\n");
const refsText = "main\t300\nold\t100\nfeat/new\t200\ngone\t400\n";

test("checkouts list the main one first, then the most recently committed, without prunable ones", () => {
  const checkouts = parseCheckouts({ listText, refsText });
  assert.deepEqual(checkouts.map((c) => c.path), ["/r/app", "/w/app/new", "/w/app/old", "/w/app/loose"]);
  assert.deepEqual(checkouts[0], { path: "/r/app", branch: "main", head: "aaa", isMain: true, isLocked: false, at: 300 });
  assert.equal(checkouts[1].branch, "feat/new");
  assert.equal(checkouts[1].isLocked, true);
  assert.equal(checkouts[3].branch, null);
});

test("the filter matches branch or path, case ignored, and the count says how many show", () => {
  const checkouts = parseCheckouts({ listText, refsText });
  assert.deepEqual(getShownCheckouts({ checkouts, filter: " FEAT " }).map((c) => c.path), ["/w/app/new"]);
  assert.equal(getShownCheckouts({ checkouts, filter: "/w/app" }).length, 3);
  assert.equal(getShownCheckouts({ checkouts, filter: "" }).length, 4);
  assert.equal(getCheckoutCount({ shown: 4, total: 4 }), "4 checkouts");
  assert.equal(getCheckoutCount({ shown: 1, total: 4 }), "1/4 checkouts");
});

test("ages read in minutes, hours, days, then months", () => {
  const now = 1_000_000_000;
  assert.equal(formatAge({ at: now / 1000 - 10, now }), "1m ago");
  assert.equal(formatAge({ at: now / 1000 - 7200, now }), "2h ago");
  assert.equal(formatAge({ at: now / 1000 - 86400 * 3, now }), "3d ago");
  assert.equal(formatAge({ at: now / 1000 - 86400 * 90, now }), "3mo ago");
});

test("paths under home show from ~", () => {
  assert.equal(toTilde({ path: "/Users/me/w/app", home: "/Users/me" }), "~/w/app");
  assert.equal(toTilde({ path: "C:/Users/me/w", home: "C:\\Users\\me" }), "~/w");
  assert.equal(toTilde({ path: "/Users/meow/w", home: "/Users/me" }), "/Users/meow/w");
  assert.equal(toTilde({ path: "/x", home: null }), "/x");
});

test("a checkout's spaces are those on its machine inside it, not inside a deeper checkout", () => {
  const checkouts = [{ path: "/r/app" }, { path: "/r/app/.worktrees/a" }].map((c) => ({ ...c, branch: null, head: null, isMain: false, isLocked: false, at: 0 }));
  const spaces = [
    { id: "main", machine: null, at: "/r/app/src" },
    { id: "nested", machine: null, at: "/r/app/.worktrees/a" },
    { id: "remote", machine: "vps", at: "/r/app" },
    { id: "none", machine: null, at: null },
  ];
  assert.deepEqual(getSpacesInCheckout({ path: "/r/app", checkouts, spaces, machine: null }), ["main"]);
  assert.deepEqual(getSpacesInCheckout({ path: "/r/app/.worktrees/a", checkouts, spaces, machine: null }), ["nested"]);
  assert.deepEqual(getSpacesInCheckout({ path: "/r/app", checkouts, spaces, machine: "vps" }), ["remote"]);
});

test("removing a clean merged worktree goes ahead without asking or forcing", () => {
  assert.deepEqual(getRemoveStep({ isDirty: false, isMerged: true, hasSubmodules: false, isConfirmed: false }), { status: "remove", isForced: false });
  assert.deepEqual(getRemoveStep({ isDirty: false, isMerged: true, hasSubmodules: true, isConfirmed: false }), { status: "remove", isForced: true });
});

test("uncommitted or unmerged work asks once, and the confirmed removal forces", () => {
  assert.deepEqual(getRemoveStep({ isDirty: true, isMerged: false, hasSubmodules: false, isConfirmed: false }), { status: "ask", risks: ["dirty", "unmerged"] });
  assert.deepEqual(getRemoveStep({ isDirty: false, isMerged: false, hasSubmodules: false, isConfirmed: false }), { status: "ask", risks: ["unmerged"] });
  assert.deepEqual(getRemoveStep({ isDirty: true, isMerged: true, hasSubmodules: false, isConfirmed: true }), { status: "remove", isForced: true });
});

test("the branch stays unless deleting it was ticked", () => {
  assert.deepEqual(getRemoveCommands({ path: "/w/a", branch: "a", isForced: false, isLocked: false, shouldDeleteBranch: false }), { worktree: ["worktree", "remove", "/w/a"], branch: null });
  assert.deepEqual(getRemoveCommands({ path: "/w/a", branch: "a", isForced: true, isLocked: false, shouldDeleteBranch: true }), { worktree: ["worktree", "remove", "--force", "/w/a"], branch: ["branch", "-D", "a"] });
  assert.equal(getRemoveCommands({ path: "/w/a", branch: null, isForced: false, isLocked: false, shouldDeleteBranch: true }).branch, null);
  assert.deepEqual(getRemoveCommands({ path: "/w/a", branch: "a", isForced: false, isLocked: true, shouldDeleteBranch: false }).worktree, ["worktree", "remove", "--force", "--force", "/w/a"]);
});

test("the ask names what would be lost", () => {
  assert.equal(getRiskText({ risks: ["dirty", "unmerged"], base: "origin/main" }), "It has uncommitted changes and commits not merged into origin/main.");
  assert.equal(getRiskText({ risks: ["unmerged"], base: null }), "It has commits not merged.");
});

test("after a removal the same place stays chosen, or the new last row", () => {
  assert.equal(getChosenAfterRemove({ at: 1, count: 3 }), 1);
  assert.equal(getChosenAfterRemove({ at: 3, count: 3 }), 2);
  assert.equal(getChosenAfterRemove({ at: 0, count: 0 }), 0);
});
