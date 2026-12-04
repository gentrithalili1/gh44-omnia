import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getStartPlan, getChildPlan, getQuickName, readNameReply, getNameArgs, readSpaceRepo, getRepoGroups, getDefaultRepo, hasWorkLink, getRepoLock, getWorktreeOffReason,
  AUTO_REPO, DEFAULT_NAME,
} from "../gh44-omnia/mods/gh44-agents/newAgent.js";

/** @type {import("../gh44-omnia/mods/gh44-agents/newAgent.js").SpaceRepo[]} */
const SPACE_REPOS = [
  { space: "wt", repo: "web", main: "/c/web", isWorktree: true },
  { space: "web", repo: "web", main: "/c/web", isWorktree: false },
  { space: "api", repo: "api", main: "/c/api", isWorktree: false },
];

test("opened on a machine: a new space there", () => {
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", machine: "vps" }), { kind: "machine", machine: "vps" });
});

test("no worktree: a tab in an open space of the repo, the box's own first, else its main checkout's", () => {
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", spaceRepos: SPACE_REPOS, ownSpace: "wt" }), { kind: "tab", space: "wt" });
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", spaceRepos: SPACE_REPOS, ownSpace: "api" }), { kind: "tab", space: "web" });
});

test("no worktree and no open space of the repo: a new space in its main checkout", () => {
  const plan = getStartPlan({ task: "fix it", repo: "docs", spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan, { kind: "work", what: "New work", how: "docs, its main checkout", args: ["--repo", "docs", "--no-worktree"] });
  assert.deepEqual(getStartPlan({ task: "explore caching", spaceRepos: SPACE_REPOS }), {
    kind: "work", what: "New work", how: "Claude picks the repo, its main checkout", args: ["--repo", "auto", "--no-worktree"],
  });
});

test("new worktree on the picked repo: an open space's main checkout as the folder", () => {
  const plan = getStartPlan({ task: "fix it", repo: "web", isWorktree: true, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan, { kind: "work", what: "New work", how: "web, new worktree", args: ["--repo", "/c/web"] });
});

test("a ticket on the default repo: the ticket's label picks the repo, on the ticket's branch", () => {
  const plan = getStartPlan({ task: "THU-5091", repo: "web", isWorktree: true, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan, { kind: "work", what: "Ticket THU-5091", how: "repo from the ticket, new worktree", args: ["--repo", "auto", "--branch", "THU-5091", "--linear", "THU-5091"] });
});

test("a ticket with a repo picked in the select: that repo", () => {
  const plan = getStartPlan({ task: "THU-5091", repo: "api", isRepoPicked: true, isWorktree: true, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan.kind === "work" && plan.args, ["--repo", "/c/api", "--branch", "THU-5091"]);
});

test("words next to a Linear link: Claude picks the repo from both", () => {
  const task = "https://linear.app/join/issue/thu-12/x fix the checkout button";
  const plan = getStartPlan({ task, isWorktree: true });
  assert.equal(plan.kind === "work" && plan.how, "Claude picks the repo, new worktree");
  assert.deepEqual(plan.kind === "work" && plan.args, ["--repo", "auto", "--branch", "THU-12", "--linear", "THU-12", "--extra"]);
});

test("a PR link: its own repo and branch, whatever the select says", () => {
  const plan = getStartPlan({ task: "review https://github.com/acme/web/pull/1207", repo: "api", isRepoPicked: true, isWorktree: true, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan.kind === "work" && plan.args, ["--repo", "/c/web", "--pr", "1207"]);
  assert.deepEqual(getStartPlan({ task: "https://github.com/acme/web/pull/1", spaceRepos: SPACE_REPOS, ownSpace: "web" }), { kind: "tab", space: "web" });
});

test("a lead gets no worktree: on Auto it opens in the box's own space", () => {
  assert.deepEqual(getStartPlan({ task: "THU-1 plan it", isLead: true, isWorktree: true, ownSpace: "api", spaceRepos: SPACE_REPOS }), { kind: "tab", space: "api" });
  assert.deepEqual(getStartPlan({ task: "plan it", repo: "web", isLead: true, isWorktree: true, ownSpace: "api", spaceRepos: SPACE_REPOS }), { kind: "tab", space: "web" });
});

test("new worktree's default: on for a ticket or PR link, off for plain words", () => {
  assert.equal(hasWorkLink("THU-12 fix it"), true);
  assert.equal(hasWorkLink("https://github.com/acme/web/pull/3"), true);
  assert.equal(hasWorkLink("explore covid-19 data"), false);
});

test("a space's repo from the spaces list's store: this computer's only, bare repos too", () => {
  assert.deepEqual(readSpaceRepo(JSON.stringify([null, "/c/web/.git"])), { repo: "web", main: "/c/web" });
  assert.deepEqual(readSpaceRepo(JSON.stringify([null, "/c/web.git"])), { repo: "web", main: "/c/web.git" });
  assert.deepEqual(readSpaceRepo(JSON.stringify([null, "/c/web/.bare"])), { repo: "web", main: "/c/web" });
  assert.equal(readSpaceRepo(JSON.stringify(["vps", "/c/web/.git"])), null);
  assert.equal(readSpaceRepo("not json"), null);
  assert.equal(readSpaceRepo(undefined), null);
});

test("the Repo select: repos grouped by parent folder, top level first, open spaces' others last; the space's repo by default", () => {
  assert.deepEqual(getRepoGroups({ listed: ["web", "docs", "Work/billing", "Personal/gh44/omnia", "Work/web"], spaceRepos: SPACE_REPOS }), [
    { title: "Repos folder", repos: ["docs", "web"] },
    { title: "Personal/gh44", repos: ["omnia"] },
    { title: "Work", repos: ["billing"] },
    { title: "Open spaces", repos: ["api"] },
  ]);
  assert.deepEqual(getRepoGroups({ listed: [], spaceRepos: [] }), []);
  assert.equal(getDefaultRepo({ space: "wt", spaceRepos: SPACE_REPOS }), "web");
  assert.equal(getDefaultRepo({ space: null, spaceRepos: SPACE_REPOS }), AUTO_REPO);
});

test("the quick name: first words without links or skills, a lone ticket's ID, a PR's number", () => {
  assert.equal(getQuickName("/gh44-debug the checkout button fails on submit"), "The checkout button fails");
  assert.equal(getQuickName("Herdr UI, auto-run and sandbox"), "Herdr UI");
  assert.equal(getQuickName("fix login for the"), "Fix login");
  assert.equal(getQuickName("THU-5091"), "THU-5091");
  assert.equal(getQuickName("https://linear.app/join/issue/thu-12/x"), "THU-12");
  assert.equal(getQuickName("https://github.com/acme/web/pull/41"), "PR #41");
  assert.equal(getQuickName("THU-5091 hidden form leader"), "Hidden form leader");
  assert.equal(getQuickName("  "), DEFAULT_NAME);
});

test("Haiku's reply: its first line without quotes or period; too long is no name", () => {
  assert.equal(readNameReply('"checkout button bug."\n'), "Checkout button bug");
  assert.equal(readNameReply("\n  Context tab feature\nextra"), "Context tab feature");
  assert.equal(readNameReply(""), null);
  assert.equal(readNameReply("one two three four five six seven"), null);
});

test("the naming call is a bare Haiku call with the task last", () => {
  const args = getNameArgs("fix it");
  assert.deepEqual(args.slice(0, 3), ["-p", "--model", "haiku"]);
  assert.equal(args.at(-1), "fix it");
  assert.equal(args.includes("--strict-mcp-config"), true);
});

test("a child of a lead: a ticket in the task gets its own worktree on the ticket's branch, else the lead's checkout", () => {
  assert.deepEqual(getChildPlan({ task: "/gh44-implement THU-4890" }), { branch: "thu-4890", how: "worktree thu-4890" });
  assert.deepEqual(getChildPlan({ task: "https://linear.app/join/issue/THU-12/x fix it" }), { branch: "thu-12", how: "worktree thu-12" });
  assert.deepEqual(getChildPlan({ task: "check the logs" }), { branch: null, how: "the lead's checkout" });
  assert.deepEqual(getChildPlan({ task: "" }), { branch: null, how: "the lead's checkout" });
});

test("the Repo select is locked to a row's repo, else to the lead's under a lead", () => {
  assert.deepEqual(getRepoLock({ leadRepo: "api", isLeadPicked: true, rowRepo: "web" }).lockedRepo, "web");
  assert.deepEqual(getRepoLock({ leadRepo: "api", isLeadPicked: true, rowRepo: null }).lockedRepo, "api");
  assert.deepEqual(getRepoLock({ leadRepo: null, isLeadPicked: true, rowRepo: null }).lockedRepo, AUTO_REPO);
  assert.deepEqual(getRepoLock({ leadRepo: null, isLeadPicked: false, rowRepo: null }), { lockedRepo: null, disabledReason: null });
});

test("New worktree is off with a reason for a lead, under a lead and a row without one", () => {
  assert.equal(getWorktreeOffReason({ isLead: false, isUnderLead: false, row: null }), null);
  assert.match(getWorktreeOffReason({ isLead: true, isUnderLead: false, row: null }) ?? "", /lead/);
  assert.match(getWorktreeOffReason({ isLead: false, isUnderLead: true, row: null }) ?? "", /Under a lead/);
  assert.equal(getWorktreeOffReason({ isLead: false, isUnderLead: true, row: { canWorktree: true } }), null);
  assert.match(getWorktreeOffReason({ isLead: false, isUnderLead: false, row: { canWorktree: false } }) ?? "", /no worktree/);
});
