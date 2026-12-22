import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRefs, getBase, parseCommitFacts, parsePrs, getItems, getHits, getGroup, getFact, getRowState, isSafe, isCleanable, getLoss, hasMoreToLose, getAgentsText,
  getBranchText, getKeptReason, getRemovedText, getNameProblem, getTypedName, getStarts, getLead, getDemoWorktrees, NO_FACTS,
} from "../gh44-omnia/mods/gh44-desk/model/worktrees.js";

const NOW = 1_800_000_000_000;
const demo = (change = {}) => {
  const d = getDemoWorktrees({ now: NOW });
  return getItems({ ...d, machine: null, ...change });
};
const of = (items, name) => items.find((i) => i.name === name);

test("branch lines and commit counts parse; a commit git could not count stays unknown", () => {
  assert.deepEqual(parseRefs("a/b\t12\tabc\torigin/a/b\nc\t9\tdef\t\n"), [
    { name: "a/b", at: 12, head: "abc", upstream: "origin/a/b" }, { name: "c", at: 9, head: "def", upstream: null },
  ]);
  assert.deepEqual(parseCommitFacts("abc\t2\t5\ndef\t\t\n"), { abc: { unpushed: 2, behind: 5 } });
});

test("the base: the remote's default, else main or master, else the main checkout's branch", () => {
  assert.deepEqual(getBase({ text: "refs/remotes/origin/HEAD\trefs/remotes/origin/develop\nrefs/heads/main\t\n", mainBranch: "x" }), { ref: "origin/develop", branch: "develop" });
  assert.deepEqual(getBase({ text: "refs/heads/main\t\nrefs/remotes/origin/main\t\n", mainBranch: "x" }), { ref: "origin/main", branch: "main" });
  assert.deepEqual(getBase({ text: "refs/heads/master\t\n", mainBranch: "x" }), { ref: "master", branch: "master" });
  assert.deepEqual(getBase({ text: "", mainBranch: "trunk" }), { ref: "trunk", branch: "trunk" });
  assert.equal(getBase({ text: "", mainBranch: null }), null);
});

test("a branch's PR: the open one before a newer closed one, a fork's left out", () => {
  const pr = (number, state, more = {}) => ({ number, state, isDraft: false, headRefName: "a", headRefOid: `h${number}`, url: `u${number}`, ...more });
  assert.equal(parsePrs([JSON.stringify([pr(1, "OPEN"), pr(2, "CLOSED")])]).a.number, 1);
  assert.equal(parsePrs([JSON.stringify([pr(3, "CLOSED")]), JSON.stringify([pr(4, "MERGED")])]).a.state, "merged");
  assert.equal(parsePrs([JSON.stringify([pr(5, "OPEN", { isDraft: true })]), ""]).a.state, "draft");
  assert.deepEqual(parsePrs([JSON.stringify([pr(6, "OPEN", { isCrossRepository: true })])]), {});
});

test("worktrees and branches are apart, worktrees in Open, Not open, Merged", () => {
  const items = demo();
  const trees = getHits({ items, tab: "worktree", query: "" });
  assert.deepEqual(trees.map((i) => `${getGroup(i)} ${i.name}`), [
    "open main", "open omnia-v2", "open fix-new-agent-focus", "shut pane-close-undo", "shut rail-peek-delay", "merged spike-read-view", "merged layout-recipe",
  ]);
  assert.deepEqual(getHits({ items, tab: "branch", query: "" }).map((i) => i.name), ["oncall-sentry", "terminals-guidelines"]);
  assert.deepEqual(getHits({ items, tab: "worktree", query: "#17" }).map((i) => i.pr.number), [179, 176, 170, 171]);
});

test("a row says one thing, the riskiest first, and marks its most urgent agent", () => {
  const items = demo();
  const say = (name) => getFact(of(items, name))?.text ?? "";
  assert.deepEqual(["main", "omnia-v2", "fix-new-agent-focus", "spike-read-view", "oncall-sentry", "terminals-guidelines"].map(say), ["", "3 changed", "#179", "", "4 not pushed", "PR closed"]);
  assert.equal(getRowState(of(items, "omnia-v2")), "needs");
  assert.equal(getRowState(of(items, "fix-new-agent-focus")), null);
  assert.equal(getLead({ item: of(items, "rail-peek-delay"), now: NOW }), "Worktree, not open · last commit 4d ago");
});

test("nothing is safe to remove before git has answered, and the main checkout and base never are", () => {
  const early = demo({ facts: NO_FACTS });
  assert.ok(early.every((i) => !isSafe(i) && !isCleanable(i)));
  assert.equal(getLoss({ item: of(early, "rail-peek-delay"), shouldDeleteBranch: false }), null);
  assert.equal(getKeptReason(of(early, "rail-peek-delay")), "still checking");
  assert.equal(isSafe(of(demo(), "main")), false);
  // The main checkout on another branch: main has no folder, and still never goes.
  const d = getDemoWorktrees({ now: NOW });
  const checkouts = d.lists.checkouts.filter((c) => c.branch !== "omnia-v2").map((c) => (c.isMain ? { ...c, branch: "omnia-v2" } : c));
  const items = getItems({ ...d, lists: { ...d.lists, checkouts }, machine: null });
  assert.deepEqual([of(items, "main").path, of(items, "main").isProtected, of(items, "omnia-v2").isProtected], [null, true, true]);
});

test("a merged PR counts only while the branch is where it was merged", () => {
  const d = getDemoWorktrees({ now: NOW });
  const refs = d.lists.refs.map((r) => (r.name === "layout-recipe" ? { ...r, head: "later" } : r));
  const facts = { ...d.facts, commits: { ...d.facts.commits, later: { unpushed: 1, behind: 0 } } };
  const item = of(getItems({ ...d, lists: { ...d.lists, refs }, facts, machine: null }), "layout-recipe");
  assert.equal(item.isMerged, false);
  assert.equal(isCleanable(item), false);
  assert.equal(getFact(item).text, "1 not pushed");
});

test("what a removal loses: files always, commits only with the branch or on no branch", () => {
  const items = demo();
  const v2 = of(items, "omnia-v2");
  assert.deepEqual(getLoss({ item: v2, shouldDeleteBranch: false }), { files: 3, commits: 0, isLossy: true });
  assert.deepEqual(getLoss({ item: v2, shouldDeleteBranch: true }), { files: 3, commits: 6, isLossy: true });
  assert.equal(getLoss({ item: of(items, "rail-peek-delay"), shouldDeleteBranch: true }).isLossy, false);
  assert.equal(getLoss({ item: { ...of(items, "rail-peek-delay"), hasSubmodules: true }, shouldDeleteBranch: false }).isLossy, true);
  assert.equal(getLoss({ item: { ...of(items, "rail-peek-delay"), branch: null, unpushed: 2 }, shouldDeleteBranch: false }).commits, 2);
  const none = { files: 0, commits: 0, isLossy: false };
  assert.equal(hasMoreToLose({ asked: none, now: { files: 1, commits: 0, isLossy: true } }), true);
  assert.equal(hasMoreToLose({ asked: { files: 3, commits: 0, isLossy: true }, now: { files: 2, commits: 0, isLossy: true } }), false);
});

test("the remove step's and the footer's words", () => {
  const items = demo();
  assert.equal(getAgentsText(of(items, "omnia-v2")), "Ends 3 agents (1 needs you, 2 working)");
  assert.equal(getAgentsText(of(items, "rail-peek-delay")), null);
  assert.deepEqual(getBranchText(of(items, "oncall-sentry")), { text: "4 commits not pushed will be lost.", isLost: true });
  assert.equal(getBranchText(of(items, "layout-recipe")).text, "The branch is already merged.");
  assert.equal(getKeptReason(of(items, "omnia-v2")), "3 changed files");
  const peek = of(items, "rail-peek-delay");
  assert.equal(getRemovedText({ items: [peek], shouldDeleteBranch: false }), "Removed the worktree. rail-peek-delay is now in Branches.");
  assert.equal(getRemovedText({ items: [peek, peek], shouldDeleteBranch: true }), "Removed 2 worktrees.");
  assert.equal(getRemovedText({ items: [of(items, "oncall-sentry")], shouldDeleteBranch: true }), "Deleted branch oncall-sentry.");
});

test("names: taken ones say so, a search offers only a new one", () => {
  const items = demo();
  assert.equal(getNameProblem({ items, name: "omnia-v2", tab: "worktree" }), "omnia-v2 already exists.");
  assert.match(getNameProblem({ items, name: "oncall-sentry", tab: "worktree" }), /already a branch/);
  assert.equal(getNameProblem({ items, name: "omnia-v2", own: "omnia-v2" }), null);
  assert.equal(getTypedName({ items, query: "sidebar search fix" }), "sidebar-search-fix");
  assert.equal(getTypedName({ items, query: "main" }), null);
  assert.equal(getTypedName({ items, query: "#179" }), null);
});

test("new work starts from the base or a branch with no worktree, never from a worktree", () => {
  const items = demo();
  const base = { ref: "origin/main", branch: "main" };
  assert.deepEqual(getStarts({ items, base }), [
    { label: "main", ref: "origin/main" }, { label: "oncall-sentry", ref: "oncall-sentry" }, { label: "terminals-guidelines", ref: "terminals-guidelines" },
  ]);
  // Commits on the local main only: start from those.
  assert.equal(getStarts({ items: items.map((i) => (i.isBase ? { ...i, unpushed: 2 } : i)), base })[0].ref, "main");
});
