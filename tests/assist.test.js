import { test } from "node:test";
import assert from "node:assert/strict";
import { getAssistActions, getShownAssistActions, getNewAssistActions, getSeenKeys, hasAssistNeed, isAssistIssue, getPullRequestRun, getTicketRun } from "../gh44-omnia/mods/gh44-omnia/brain/assist.js";
import { toSnapshot } from "../gh44-omnia/mods/gh44-omnia/brain/service/watch.mjs";
import { toIssueSnapshot } from "../gh44-omnia/mods/gh44-omnia/brain/service/watch-linear.mjs";
import { getPicks, getSkillLists } from "../gh44-omnia/mods/gh44-omnia/brain/picks.js";
import { getSettings, getDefaultSkill, setCaseHidden, setCaseModelPick } from "../gh44-omnia/mods/gh44-omnia/settings.js";

const ME = "mara";
const AT = "2026-12-01T09:00:00Z";
const BEFORE = "2026-12-01T08:00:00Z";

/** @param {Record<string, unknown>} patch */
const pr = (patch = {}) => ({
  id: "PR_1", number: 1291, title: "Search: debounce", url: "https://github.com/o/r/pull/1291", repo: "o/r", branch: "thu-12", author: ME, role: "author",
  isDraft: false, mergeable: "MERGEABLE", reviewDecision: null, ci: "passing", headCommittedAt: BEFORE, updatedAt: BEFORE,
  reviews: [], comments: [], threads: [], ...patch,
});
/** @param {Record<string, unknown>} patch */
const issue = (patch = {}) => ({
  id: "ISS_1", identifier: "THU-431", title: "Saved filters", url: "https://linear.app/o/issue/THU-431", team: "THU", branch: "mara/thu-431-saved-filters",
  description: "", state: "In Progress", stateType: "started", priority: 2, labels: [], updatedAt: BEFORE, prUrl: null, isMyPullRequest: true, comments: [], ...patch,
});
const othersThread = { isResolved: false, authors: ["jonas"], last: { author: "jonas", isBot: false, url: "", createdAt: AT } };

/** @param {{ prs?: any[], issues?: any[], merged?: any[], branches?: string[], verdicts?: Record<string, any>, isWatching?: boolean }} params */
const actions = ({ prs = [], issues = [], merged = [], branches = [], verdicts = {}, isWatching = true }) => getAssistActions({
  snapshot: toSnapshot({ prs, takenAt: AT, login: ME }), issues: toIssueSnapshot({ issues, takenAt: AT }),
  worktrees: { merged, branches }, verdicts, isWatching,
});

test("with Watch my work off, only the merged worktrees show, whatever the last check left", () => {
  const merged = [{ path: "/w/thu-1", branch: "thu-1", pr: 12, prUrl: null }];
  assert.deepEqual(actions({ prs: [pr({ ci: "failing" })], issues: [issue({ branch: null })], merged, isWatching: false }).map((a) => a.kind), ["cleanup"]);
  assert.deepEqual(actions({ prs: [pr({ ci: "failing" })], isWatching: false }), []);
});
/** @param {any[]} list */
const summary = (list) => list.map((a) => [a.kind, a.reason]);

test("my PR with changes requested, failing checks or others' new review comments asks to address the review", () => {
  const list = actions({
    prs: [
      pr({ id: "PR_1", reviewDecision: "CHANGES_REQUESTED" }),
      pr({ id: "PR_2", number: 1292, ci: "failing" }),
      pr({ id: "PR_3", number: 1293, threads: [othersThread, othersThread] }),
      pr({ id: "PR_4", number: 1294, threads: [{ ...othersThread, last: { ...othersThread.last, author: ME } }] }),
    ],
  });
  assert.deepEqual(summary(list), [
    ["addressReview", "Changes requested"], ["addressReview", "Checks failing"], ["addressReview", "2 new review comments"],
  ]);
  assert.deepEqual(list.map((a) => a.pr.number), [1291, 1292, 1293]);
});

test("my approved PR with green checks is ready to merge; pending checks or no approval are not", () => {
  const list = actions({
    prs: [
      pr({ id: "PR_1", reviewDecision: "APPROVED", ci: "passing" }),
      pr({ id: "PR_2", reviewDecision: "APPROVED", ci: "none" }),
      pr({ id: "PR_3", reviewDecision: "APPROVED", ci: "pending" }),
      pr({ id: "PR_4", reviewDecision: "REVIEW_REQUIRED" }),
      pr({ id: "PR_5", reviewDecision: "APPROVED", isDraft: true }),
    ],
  });
  assert.deepEqual(list.map((a) => [a.kind, a.pr.id, a.reason]), [["readyToMerge", "PR_1", "Approved, checks green"], ["readyToMerge", "PR_2", "Approved, checks green"]]);
});

test("my PR with merge conflicts asks to resolve them, once, ahead of failing checks", () => {
  const list = actions({ prs: [pr({ mergeable: "CONFLICTING", ci: "failing", reviewDecision: "CHANGES_REQUESTED" })] });
  assert.deepEqual(summary(list), [["resolveConflicts", "Merge conflicts"]]);
  assert.equal(list[0].id, "resolveConflicts:PR_1");
});

test("my In Progress ticket with no PR, branch or worktree asks to start a worktree and plan", () => {
  const list = actions({
    issues: [
      issue({ id: "ISS_1" }),
      issue({ id: "ISS_2", identifier: "THU-432", branch: null }),
      issue({ id: "ISS_3", identifier: "THU-433", prUrl: "https://github.com/o/r/pull/7" }),
      issue({ id: "ISS_4", identifier: "THU-434", state: "Todo", stateType: "unstarted" }),
      issue({ id: "ISS_5", identifier: "THU-435" }),
      issue({ id: "ISS_6", identifier: "THU-436", branch: "mara/thu-436-x" }),
    ],
    branches: ["thu-435", "mara/thu-436-x"],
  });
  assert.deepEqual(list.map((a) => [a.kind, a.issue.identifier, a.reason]), [
    ["startTicket", "THU-431", "In progress, no worktree yet"], ["startTicket", "THU-432", "In progress, no worktree yet"],
  ]);
});

test("merged worktrees make one clean-up action", () => {
  const merged = [{ path: "/w/thu-1", branch: "thu-1", pr: 12, prUrl: null }, { path: "/w/thu-2", branch: "thu-2", pr: 13, prUrl: null }];
  const list = actions({ merged });
  assert.deepEqual(summary(list), [["cleanup", "2 worktrees merged"]]);
  assert.deepEqual(list[0].worktrees, merged);
  assert.deepEqual(summary(actions({ merged: merged.slice(0, 1) })), [["cleanup", "1 worktree merged"]]);
  assert.deepEqual(actions({ merged: [] }), []);
});

test("other people's PRs never show, whatever state they are in", () => {
  const list = actions({
    prs: [
      pr({ id: "PR_1", role: "reviewer", author: "jonas", mergeable: "CONFLICTING" }),
      pr({ id: "PR_2", role: "reviewer", author: "jonas", reviewDecision: "APPROVED" }),
      pr({ id: "PR_3", role: "reviewer", author: "jonas", ci: "failing", threads: [othersThread] }),
      pr({ id: "PR_4", author: "jonas", reviewDecision: "CHANGES_REQUESTED" }),
    ],
  });
  assert.deepEqual(list, []);
});

test("the model's reason for the item's current version replaces the rule's, and its ignore hides the action", () => {
  const prs = [pr({ id: "PR_1", ci: "failing" }), pr({ id: "PR_2", ci: "failing", title: "Bump lodash", author: ME })];
  const [first, second] = Object.values(toSnapshot({ prs, takenAt: AT, login: ME }).items);
  const verdicts = {
    [`PR_1@${first.version}`]: { skill: "gh44-address-review", reason: "Lint fails on the new hook", isIgnored: false, skillSource: "model" },
    [`PR_2@${second.version}`]: { skill: null, reason: "Dependency bump", isIgnored: true, skillSource: "caseDefault" },
  };
  assert.deepEqual(summary(actions({ prs, verdicts })), [["addressReview", "Lint fails on the new hook"]]);
  const stale = { "PR_1@old": verdicts[`PR_1@${first.version}`] };
  assert.deepEqual(summary(actions({ prs: prs.slice(0, 1), verdicts: stale })), [["addressReview", "Checks failing"]]);
});

test("× hides an action until its item changes; the clean-up until another worktree merges", () => {
  const list = actions({ prs: [pr({ ci: "failing" })], merged: [{ path: "/w/thu-1", branch: "thu-1", pr: 12, prUrl: null }] });
  const dismissed = list.flatMap((a) => a.dismissKeys);
  assert.deepEqual(getShownAssistActions({ actions: list, dismissed }), []);
  const changed = actions({
    prs: [pr({ ci: "failing", updatedAt: AT })],
    merged: [{ path: "/w/thu-1", branch: "thu-1", pr: 12, prUrl: null }, { path: "/w/thu-2", branch: "thu-2", pr: 13, prUrl: null }],
  });
  assert.deepEqual(getShownAssistActions({ actions: changed, dismissed }).map((a) => a.kind), ["addressReview", "cleanup"]);
  const removed = actions({ merged: [] });
  assert.deepEqual(getShownAssistActions({ actions: removed, dismissed }), []);
});

test("a toast goes out once per new action; an action that left and came back is new again", () => {
  const failing = actions({ prs: [pr({ ci: "failing" })] });
  assert.deepEqual(getNewAssistActions({ actions: failing, seenKeys: [] }).map((a) => a.id), ["addressReview:PR_1"]);
  const seen = getSeenKeys({ actions: failing, seenKeys: [] });
  const later = actions({ prs: [pr({ ci: "failing", updatedAt: AT }), pr({ id: "PR_2", mergeable: "CONFLICTING" })] });
  assert.deepEqual(getNewAssistActions({ actions: later, seenKeys: seen }).map((a) => a.id), ["resolveConflicts:PR_2"]);
  const fixed = getSeenKeys({ actions: actions({ prs: [pr()] }), seenKeys: seen });
  assert.deepEqual(getNewAssistActions({ actions: failing, seenKeys: fixed }).map((a) => a.id), ["addressReview:PR_1"]);
});

test("a merged worktree toasts once, also after the panel showed another repo meanwhile", () => {
  const one = { path: "/w/thu-1", branch: "thu-1", pr: 12, prUrl: null };
  const two = { path: "/w/thu-2", branch: "thu-2", pr: 13, prUrl: null };
  const seen = getSeenKeys({ actions: actions({ merged: [one] }), seenKeys: [] });
  const otherRepo = getSeenKeys({ actions: actions({ merged: [] }), seenKeys: seen });
  assert.deepEqual(getNewAssistActions({ actions: actions({ merged: [one] }), seenKeys: otherRepo }), []);
  assert.deepEqual(getNewAssistActions({ actions: actions({ merged: [one, two] }), seenKeys: otherRepo }).map((a) => a.kind), ["cleanup"]);
});

test("the service judges for Assist only my PRs with a next step and my In Progress issues", () => {
  const snapshot = toSnapshot({ prs: [pr({ ci: "failing" }), pr({ id: "PR_2" }), pr({ id: "PR_3", author: "jonas", role: "reviewer", ci: "failing" })], takenAt: AT, login: ME });
  assert.deepEqual(["PR_1", "PR_2", "PR_3"].map((id) => hasAssistNeed({ item: snapshot.items[id], login: ME })), [true, false, false]);
  const issues = toIssueSnapshot({ issues: [issue(), issue({ id: "ISS_2", state: "Todo", stateType: "unstarted" })], takenAt: AT });
  assert.deepEqual(["ISS_1", "ISS_2"].map((id) => isAssistIssue(issues.items[id])), [true, false]);
});

// ---------- where an action runs ----------

test("a PR's skill runs in its worktree only in the shown repo with a worktree on its branch; else the button opens the PR", () => {
  const repoWorktrees = [{ path: "/code/r/.worktrees/thu-12", branch: "thu-12" }];
  assert.deepEqual(getPullRequestRun({ pr: { repo: "o/r", branch: "thu-12" }, shownRepo: "o/r", repoWorktrees }), { kind: "worktree", worktree: "/code/r/.worktrees/thu-12" });
  assert.deepEqual(getPullRequestRun({ pr: { repo: "o/other", branch: "thu-12" }, shownRepo: "o/r", repoWorktrees }), { kind: "open" });
  assert.deepEqual(getPullRequestRun({ pr: { repo: "o/r", branch: "thu-99" }, shownRepo: "o/r", repoWorktrees }), { kind: "open" });
  assert.deepEqual(getPullRequestRun({ pr: { repo: "o/r", branch: "thu-12" }, shownRepo: null, repoWorktrees }), { kind: "open" });
});

test("a ticket gets a new worktree only from a shown repo already used for its team's tickets; else the button opens it", () => {
  const ticket = { identifier: "THU-431", team: "THU" };
  const used = [{ path: "/code/r/.worktrees/thu-12", branch: "thu-12" }];
  assert.deepEqual(getTicketRun({ issue: ticket, repoMain: "/code/r", repoBranches: ["main", "thu-12"] }), { kind: "worktree", main: "/code/r" });
  assert.deepEqual(getTicketRun({ issue: ticket, repoMain: "/code/r", repoBranches: ["main", "mara/thu-7-search"] }), { kind: "worktree", main: "/code/r" });
  assert.deepEqual(getTicketRun({ issue: ticket, repoMain: "/code/r", repoBranches: ["main", "web-3", "athu-1"] }), { kind: "open" });
  assert.deepEqual(getTicketRun({ issue: ticket, repoMain: null, repoBranches: used.map((w) => w.branch) }), { kind: "open" });
});

// ---------- row picks ----------

test("rows get the model's skill for their item's current version, with its reason and the time it judged", () => {
  const snapshot = toSnapshot({ prs: [pr({ ci: "failing" }), pr({ id: "PR_2", url: "https://github.com/o/r/pull/7", author: "jonas", role: "reviewer" })], takenAt: AT, login: ME });
  const issues = toIssueSnapshot({ issues: [issue()], takenAt: AT });
  const mine = snapshot.items.PR_1;
  const theirs = snapshot.items.PR_2;
  const ticket = issues.items.ISS_1;
  const verdicts = {
    [`PR_1@${mine.version}`]: { reason: "Lint fails in search", isIgnored: false, skill: "gh44-address-review" },
    [`PR_2@${theirs.version}`]: { reason: "Small, ready to review", isIgnored: true, skill: "gh44-code-review" },
    "ISS_1@old": { reason: "Needs a plan", isIgnored: false, skill: "gh44-plan" },
  };
  assert.deepEqual(getPicks({ snapshot, issues, verdicts }), {
    [mine.url]: { skill: "gh44-address-review", reason: "Lint fails in search", updatedAt: BEFORE },
  });
  const planned = { ...verdicts, [`ISS_1@${ticket.version}`]: { reason: "Needs a plan", isIgnored: false, skill: "gh44-plan" } };
  assert.equal(getPicks({ snapshot, issues, verdicts: planned })[ticket.url].skill, "gh44-plan");
  assert.deepEqual(getPicks({ snapshot: null, issues: null, verdicts }), {});
});

test("the service gets, per case that lets the model pick, the case's shown skills in order and its default", () => {
  const { skills } = getSettings({ saved: undefined });
  const lists = getSkillLists(skills);
  assert.deepEqual(lists.github.cases.myPullRequest, { names: ["gh44-address-review", "gh44-code-review", "gh44-resolve-conflicts", "ask"], caseDefault: "gh44-address-review" });
  assert.equal(lists.github.cases.myApproved, undefined);
  assert.equal(lists.linear.cases.todo?.caseDefault, getDefaultSkill({ skills, tab: "linear", situation: "todo" }));
  const hidden = setCaseHidden({ skills, tab: "github", situation: "myPullRequest", skill: "gh44-code-review", isHidden: true });
  assert.deepEqual(getSkillLists(hidden).github.cases.myPullRequest.names, ["gh44-address-review", "gh44-resolve-conflicts", "ask"]);
  const off = setCaseModelPick({ skills, tab: "linear", situation: "todo", isOn: false });
  assert.equal(getSkillLists(off).linear.cases.todo, undefined);
});
