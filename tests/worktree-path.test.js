import { test } from "node:test";
import assert from "node:assert/strict";
import { getWorktreesRoot, slugBranch, getWorktreePath, getTicketBranch } from "../gh44-omnia/mods/gh44-omnia/worktree-path.js";

test("worktrees root defaults to ~/.herdr/worktrees", () => {
  assert.equal(getWorktreesRoot({ settingsText: null, userHome: "/Users/me" }), "/Users/me/.herdr/worktrees");
  assert.equal(getWorktreesRoot({ settingsText: "{}", userHome: "/Users/me/" }), "/Users/me/.herdr/worktrees");
});

test("worktrees root reads worktrees.directory", () => {
  const settingsText = JSON.stringify({ worktrees: { directory: "~/wt/" } });
  assert.equal(getWorktreesRoot({ settingsText, userHome: "/Users/me" }), "/Users/me/wt");
  assert.equal(getWorktreesRoot({ settingsText: JSON.stringify({ worktrees: { directory: "/srv/wt" } }), userHome: "/Users/me" }), "/srv/wt");
});

test("worktrees root is null for an unusable setting", () => {
  assert.equal(getWorktreesRoot({ settingsText: "{not json", userHome: "/Users/me" }), null);
  assert.equal(getWorktreesRoot({ settingsText: JSON.stringify({ worktrees: { directory: "relative/wt" } }), userHome: "/Users/me" }), null);
  assert.equal(getWorktreesRoot({ settingsText: JSON.stringify({ worktrees: { directory: " " } }), userHome: "/Users/me" }), null);
});

test("branch slug matches Herdr's dialog", () => {
  assert.equal(slugBranch("web-4886-level-2-category"), "web-4886-level-2-category");
  assert.equal(slugBranch("feat/WEB-1 thing"), "feat-WEB-1-thing");
  assert.match(slugBranch("///"), /^branch-[0-9a-f]{8}$/);
});

test("worktree path tries the plain folder, then numbered ones", () => {
  const params = { root: "/h/.herdr/worktrees", repo: "storefront", name: "web-4886-x" };
  assert.equal(getWorktreePath({ ...params, attempt: 0 }), "/h/.herdr/worktrees/storefront/web-4886-x");
  assert.equal(getWorktreePath({ ...params, attempt: 1 }), "/h/.herdr/worktrees/storefront/web-4886-x-2");
  assert.equal(getWorktreePath({ ...params, attempt: 2 }), "/h/.herdr/worktrees/storefront/web-4886-x-3");
});

test("ticket worktree folder keeps the identifier's case", () => {
  assert.equal(getWorktreePath({ root: "/h/wt", repo: "storefront", name: "WEB-4919", attempt: 0 }), "/h/wt/storefront/WEB-4919");
});

test("ticket branch is the lowercased identifier", () => {
  const linearBranch = "web-4919-tracking-add-phone";
  assert.equal(getTicketBranch({ identifier: "WEB-4919", linearBranch, isCheckedOut: () => false }), "web-4919");
  assert.equal(getTicketBranch({ identifier: "WEB-4919", linearBranch: null, isCheckedOut: () => false }), "web-4919");
});

test("ticket branch keeps Linear's long one when only it is checked out", () => {
  const linearBranch = "web-4919-tracking-add-phone";
  assert.equal(getTicketBranch({ identifier: "WEB-4919", linearBranch, isCheckedOut: (b) => b === linearBranch }), linearBranch);
  assert.equal(getTicketBranch({ identifier: "WEB-4919", linearBranch, isCheckedOut: () => true }), "web-4919");
});
