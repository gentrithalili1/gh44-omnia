import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { getPullRequestGroup, getTeamOptions } from "../gh44-omnia/mods/gh44-omnia/filters.js";
import { getSettings, getGithubSituation, getDefaultSkill } from "../gh44-omnia/mods/gh44-omnia/settings.js";
import { getPullRequestFacts, getFactParts, getRowDetails, getPullRequestLinks } from "../gh44-omnia/mods/gh44-omnia/row-action.js";

// github.js runs gh through Herdr's exec; toPullRequest never calls it, so a stub stands in.
const HERDR_STUB = "data:text/javascript,export const exec = async () => ({ code: 1, stdout: '', stderr: '' }); export const appHome = () => '';";
registerHooks({ resolve: (specifier, context, next) => (specifier === "herdr" ? { url: HERDR_STUB, shortCircuit: true } : next(specifier, context)) });
const { toPullRequest, loadRepoUsers, loadMergedWorktrees } = await import("../gh44-omnia/mods/gh44-omnia/github.js");

const PR_URL = "https://github.com/o/r/pull/7";
const comment = ({ login, typename = "User", at = "2026-11-01T10:00:00Z", id = 1 }) => ({
  author: { login, __typename: typename }, createdAt: at, url: `${PR_URL}#discussion_r${id}`,
});
// A thread as GitHub gives it: its first comment and its last ones.
const rawThread = ({ isResolved = false, first, recent }) => ({ isResolved, first: { nodes: [first] }, recent: { nodes: recent } });

// A thread as toPullRequest maps it.
const thread = ({ isResolved = false, authors, last = authors[authors.length - 1], isBot = false, url = `${PR_URL}#discussion_r9`, at = "2026-11-01T10:00:00Z" }) => ({
  isResolved, authors, last: { author: last, isBot, url, createdAt: at },
});
const pr = (params) => ({
  url: PR_URL, author: "me", hasConflicts: false, ci: "passing", decision: null, isDraft: false, requestedUsers: [], reviewers: [], threads: [],
  createdAt: null, additions: 1, deletions: 0, ...params,
});
const LOGIN = "me";

test("a PR's review threads map to whether they are resolved, who started or last commented, and the last comment", () => {
  const copilot = comment({ login: "copilot", typename: "Bot", id: 4 });
  const dependabot = comment({ login: "dependabot[bot]", id: 5 });
  const raw = {
    number: 7, url: PR_URL, title: "t", headRefName: "b",
    reviewThreads: { nodes: [
      rawThread({ first: comment({ login: "bo", id: 1 }), recent: [comment({ login: "me", id: 2 }), comment({ login: "ana", id: 3 }), comment({ login: "me", id: 6 })] }),
      rawThread({ isResolved: true, first: copilot, recent: [copilot] }),
      rawThread({ first: dependabot, recent: [dependabot] }),
    ] },
  };
  assert.deepEqual(toPullRequest(raw).threads, [
    { isResolved: false, authors: ["bo", "me", "ana"], last: { author: "me", isBot: false, url: `${PR_URL}#discussion_r6`, createdAt: "2026-11-01T10:00:00Z" } },
    { isResolved: true, authors: ["copilot"], last: { author: "copilot", isBot: true, url: `${PR_URL}#discussion_r4`, createdAt: "2026-11-01T10:00:00Z" } },
    {
      isResolved: false, authors: ["dependabot[bot]"],
      last: { author: "dependabot[bot]", isBot: true, url: `${PR_URL}#discussion_r5`, createdAt: "2026-11-01T10:00:00Z" },
    },
  ]);
  assert.deepEqual(toPullRequest({ number: 8, url: PR_URL }).threads, []);
});

test("my PR with a thread whose last comment isn't mine needs fixing, a bot's too", () => {
  const unresolved = pr({ threads: [thread({ authors: ["me", "ana"] })] });
  assert.equal(getPullRequestGroup({ pr: unresolved, login: LOGIN }), "fix");
  assert.equal(getGithubSituation({ pr: unresolved, login: LOGIN }), "myUnresolvedComments");
  const bot = pr({ threads: [thread({ authors: ["copilot"], isBot: true })] });
  assert.equal(getGithubSituation({ pr: bot, login: LOGIN }), "myUnresolvedComments");
});

test("a resolved thread or one where I answered last leaves my PR waiting", () => {
  const answered = pr({ threads: [thread({ authors: ["ana", "me"] }), thread({ isResolved: true, authors: ["ana"] })] });
  assert.equal(getPullRequestGroup({ pr: answered, login: LOGIN }), "waiting");
  assert.equal(getGithubSituation({ pr: answered, login: LOGIN }), "myPullRequest");
});

test("unresolved comments come after conflicts, failing checks and changes requested", () => {
  const threads = [thread({ authors: ["ana"] })];
  const situation = (params) => getGithubSituation({ pr: pr({ threads, ...params }), login: LOGIN });
  assert.equal(situation({ decision: "CHANGES_REQUESTED" }), "myChangesRequested");
  assert.equal(situation({ ci: "failing" }), "myChecksFailing");
  assert.equal(situation({ hasConflicts: true }), "myConflicts");
  assert.equal(situation({ decision: "APPROVED" }), "myUnresolvedComments");
});

test("an approved PR is ready to merge only with no unresolved threads; no CI still counts", () => {
  const approved = (params) => getPullRequestGroup({ pr: pr({ decision: "APPROVED", ...params }), login: LOGIN });
  assert.equal(approved({}), "merge");
  assert.equal(approved({ ci: "none" }), "merge");
  assert.equal(approved({ threads: [thread({ authors: ["ana"] })] }), "fix");
});

test("unresolved comments run address-review, also on settings saved before the case", () => {
  const unresolved = pr({ threads: [thread({ authors: ["ana"] })] });
  const situation = getGithubSituation({ pr: unresolved, login: LOGIN });
  assert.equal(situation, "myUnresolvedComments");
  const { skills: builtIn } = getSettings({ saved: undefined });
  assert.equal(getDefaultSkill({ skills: builtIn, tab: "github", situation }), "gh44-address-review");
  const list = [{ name: "gh44-code-review", key: "r" }, { name: "gh44-address-review", key: "a" }];
  const cases = { myPullRequest: { order: ["gh44-address-review", "(open)"], hidden: [] }, othersPullRequest: { order: ["gh44-code-review", "(open)"], hidden: [] } };
  const { skills: old } = getSettings({ saved: { skills: { github: { list, cases } } } });
  assert.equal(getDefaultSkill({ skills: old, tab: "github", situation }), "gh44-address-review");
});

test("the fix chip counts unresolved threads, in the danger tone, after the other reasons", () => {
  const threads = [thread({ authors: ["ana"] }), thread({ authors: ["copilot"], isBot: true }), thread({ authors: ["ana", "me"] })];
  const facts = getPullRequestFacts({ pr: pr({ threads, decision: "CHANGES_REQUESTED" }), groupId: "fix", login: LOGIN });
  assert.deepEqual(facts.slice(0, 2), ["changes requested", "2 unresolved"]);
  assert.deepEqual(getFactParts("2 unresolved"), [{ text: "2 unresolved", tone: "danger" }]);
});

// A PR's details with one suggested skill: the reason its case gives it.
const detailReason = ({ pr: row, groupId, skill, saved = undefined }) => {
  const { skills } = getSettings({ saved });
  const menu = [{ id: "suggested", title: null, items: [{ kind: "skill", skill, key: null }] }];
  const details = getRowDetails({
    row: { kind: "pullRequest", pr: { branch: "b", requestedTeams: [], ...row }, groupId, login: LOGIN }, skills, menu, agent: null, worktree: null, repoMain: null, main: null,
  });
  return details.suggested[0].reason;
};

test("details: address-review on my PR with comments to address gives their count", () => {
  assert.equal(detailReason({ pr: pr({ threads: [thread({ authors: ["ana"] })] }), groupId: "fix", skill: "gh44-address-review" }), "1 unresolved");
});

const REVIEWED_AT = "2026-11-02T10:00:00Z";
const COMMITTED_AFTER = "2026-11-03T10:00:00Z";
// Someone else's PR I reviewed: ana's, my latest review left without approving, a commit pushed since.
const reviewedPr = (params) => pr({
  author: "ana", reviewers: [LOGIN], reviews: [{ author: LOGIN, state: "COMMENTED", submittedAt: REVIEWED_AT }], headCommittedAt: COMMITTED_AFTER, ...params,
});
const myReview = (state) => [{ author: LOGIN, state, submittedAt: REVIEWED_AT }];

test("a PR's latest reviews map to who reviewed, how and when, and its head commit to when it was committed", () => {
  const raw = {
    number: 7, url: PR_URL,
    latestReviews: { nodes: [{ author: { login: "me" }, state: "APPROVED", submittedAt: REVIEWED_AT }, { author: { login: "bo" }, state: "COMMENTED", submittedAt: COMMITTED_AFTER }] },
    commits: { nodes: [{ commit: { committedDate: COMMITTED_AFTER } }] },
  };
  const mapped = toPullRequest(raw);
  assert.deepEqual(mapped.reviewers, ["me", "bo"]);
  assert.deepEqual(mapped.reviews, [{ author: "me", state: "APPROVED", submittedAt: REVIEWED_AT }, { author: "bo", state: "COMMENTED", submittedAt: COMMITTED_AFTER }]);
  assert.equal(mapped.headCommittedAt, COMMITTED_AFTER);
  assert.equal(toPullRequest({ number: 8, url: PR_URL }).headCommittedAt, null);
});

test("someone else's PR I reviewed without approving, my threads resolved, checks passing or none and no conflicts: ready to approve", () => {
  const resolved = [thread({ isResolved: true, authors: [LOGIN, "ana"] }), thread({ authors: ["bo"] })];
  for (const ci of ["passing", "none"]) {
    const ready = reviewedPr({ ci, threads: resolved });
    assert.equal(getPullRequestGroup({ pr: ready, login: LOGIN }), "approve");
    assert.equal(getGithubSituation({ pr: ready, login: LOGIN }), "othersReadyToApprove");
  }
});

test("not ready to approve: an open thread of mine, checks pending or failing, conflicts, my latest review approved, or no commit since it", () => {
  const group = (params) => getPullRequestGroup({ pr: reviewedPr(params), login: LOGIN });
  assert.equal(group({ threads: [thread({ authors: [LOGIN] })] }), "reviewed");
  assert.equal(group({ ci: "pending" }), "reviewed");
  assert.equal(group({ ci: "failing" }), "reviewed");
  assert.equal(group({ hasConflicts: true }), "reviewed");
  assert.equal(group({ reviews: myReview("APPROVED") }), "reviewed");
  assert.equal(group({ headCommittedAt: REVIEWED_AT }), "reviewed");
  assert.equal(group({ headCommittedAt: "2026-11-01T10:00:00Z" }), "reviewed");
  assert.equal(group({ headCommittedAt: null }), "reviewed");
  assert.equal(group({ reviewers: [], reviews: [] }), "review");
  assert.equal(getGithubSituation({ pr: reviewedPr({ reviews: myReview("APPROVED") }), login: LOGIN }), "othersPullRequest");
});

test("ready to approve wins over review again", () => {
  assert.equal(getPullRequestGroup({ pr: reviewedPr({ requestedUsers: [LOGIN] }), login: LOGIN }), "approve");
  assert.equal(getPullRequestGroup({ pr: reviewedPr({ requestedUsers: [LOGIN], ci: "pending" }), login: LOGIN }), "rereview");
});

test("ready to approve opens the PR by default, also on settings saved before the case", () => {
  const { skills: builtIn } = getSettings({ saved: undefined });
  assert.equal(getDefaultSkill({ skills: builtIn, tab: "github", situation: "othersReadyToApprove" }), null);
  assert.equal(builtIn.github.cases.othersReadyToApprove.order[0], "(open)");
  const list = [{ name: "gh44-code-review", key: "r" }];
  const { skills: old } = getSettings({ saved: { skills: { github: { list, cases: { othersPullRequest: { order: ["gh44-code-review", "(open)"], hidden: [] } } } } } });
  assert.equal(getDefaultSkill({ skills: old, tab: "github", situation: "othersReadyToApprove" }), null);
});

test("the ready to approve chip, in green", () => {
  const facts = getPullRequestFacts({ pr: reviewedPr({}), groupId: "approve", login: LOGIN });
  assert.equal(facts[0], "ready to approve");
  assert.deepEqual(getFactParts("ready to approve"), [{ text: "ready to approve", tone: "success" }]);
});

// GitHub settings where only the given case runs code-review.
const savedWithCodeReviewOn = (situation) => ({ skills: { github: {
  list: [{ name: "gh44-code-review", key: "r" }],
  cases: { othersPullRequest: { order: ["(open)", "gh44-code-review"], hidden: [] }, [situation]: { order: ["gh44-code-review", "(open)"], hidden: [] } },
} } });

test("details: a skill of ready to approve gives it as its reason", () => {
  const saved = savedWithCodeReviewOn("othersReadyToApprove");
  assert.equal(detailReason({ pr: reviewedPr({}), groupId: "approve", skill: "gh44-code-review", saved }), "ready to approve");
});

// Someone else's PR with a thread I started and ana answered.
const repliedPr = (params) => pr({ author: "ana", reviewers: [LOGIN], threads: [thread({ authors: [LOGIN, "ana"] })], ...params });

test("someone else's PR where a non-bot answered last in an open thread I commented on: replied to you", () => {
  const replied = repliedPr({ ci: "pending" });
  assert.equal(getPullRequestGroup({ pr: replied, login: LOGIN }), "replied");
  assert.equal(getGithubSituation({ pr: replied, login: LOGIN }), "othersReplied");
  assert.equal(getPullRequestGroup({ pr: repliedPr({ requestedUsers: [LOGIN] }), login: LOGIN }), "replied");
});

test("no reply to you: a bot answered, I answered last, the thread is resolved, or I never commented on it", () => {
  const group = (threads) => getPullRequestGroup({ pr: repliedPr({ ci: "pending", threads }), login: LOGIN });
  assert.equal(group([thread({ authors: [LOGIN, "copilot"], isBot: true })]), "reviewed");
  assert.equal(group([thread({ authors: ["ana", LOGIN] })]), "reviewed");
  assert.equal(group([thread({ isResolved: true, authors: [LOGIN, "ana"] })]), "reviewed");
  assert.equal(group([thread({ authors: ["bo", "ana"] })]), "reviewed");
});

test("replied to you opens the PR by default, also on settings saved before the case", () => {
  const { skills: builtIn } = getSettings({ saved: undefined });
  assert.equal(builtIn.github.cases.othersReplied.order[0], "(open)");
  const list = [{ name: "gh44-code-review", key: "r" }];
  const { skills: old } = getSettings({ saved: { skills: { github: { list, cases: { othersPullRequest: { order: ["gh44-code-review", "(open)"], hidden: [] } } } } } });
  assert.equal(old.github.cases.othersReplied.order[0], "(open)");
});

test("a replied PR's Open goes to the newest reply", () => {
  const threads = [
    thread({ authors: [LOGIN, "ana"], url: `${PR_URL}#discussion_r1`, at: "2026-11-02T10:00:00Z" }),
    thread({ authors: [LOGIN, "bo"], url: `${PR_URL}#discussion_r2`, at: "2026-11-03T10:00:00Z" }),
  ];
  const open = getPullRequestLinks({ pr: repliedPr({ threads }), login: LOGIN }).find((l) => l.entry === "(open)");
  assert.equal(open.url, `${PR_URL}#discussion_r2`);
  assert.equal(open.label, "Open the reply");
  assert.equal(getPullRequestLinks({ pr: reviewedPr({}), login: LOGIN }).some((l) => l.entry === "(open)"), false);
});

test("the replied chip names who replied, in the warning tone", () => {
  const chip = (threads) => getPullRequestFacts({ pr: repliedPr({ threads }), groupId: "replied", login: LOGIN })[0];
  assert.equal(chip([thread({ authors: [LOGIN, "ana"] })]), "ana replied");
  assert.equal(chip([thread({ authors: [LOGIN, "ana"] }), thread({ authors: [LOGIN, "bo"] }), thread({ authors: [LOGIN, "bo"] })]), "ana and bo replied");
  assert.deepEqual(getFactParts("ana replied"), [{ text: "ana replied", tone: "warning" }]);
});

test("details: a skill of replied to you names who replied as its reason", () => {
  const saved = savedWithCodeReviewOn("othersReplied");
  assert.equal(detailReason({ pr: repliedPr({}), groupId: "replied", skill: "gh44-code-review", saved }), "ana replied");
});

test("team options: mine first and marked, then the org's others, a lost pick kept", () => {
  const teams = [
    { value: "org/platform", label: "platform", isMine: false },
    { value: "org/web", label: "web", isMine: true },
    { value: "org/data", label: "data", isMine: false },
  ];
  assert.deepEqual(getTeamOptions({ teams, picked: ["org/gone"] }), [
    { value: "org/web", label: "web (yours)" },
    { value: "org/data", label: "data" },
    { value: "org/gone", label: "gone" },
    { value: "org/platform", label: "platform" },
  ]);
});

test("repo loaders outside a repo (repo null) give an empty list, not a TypeError", async () => {
  assert.deepEqual(await loadRepoUsers({ repo: null, machine: undefined }), []);
  assert.deepEqual(await loadMergedWorktrees({ repo: null, main: "/x", worktrees: [{ path: "/x/w", branch: "b", head: "h" }], machine: undefined }), []);
});
