import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { GITHUB_SITUATIONS, getGithubSituation } from "../gh44-omnia/mods/gh44-omnia/settings.js";
import { ROLES } from "../gh44-omnia/mods/gh44-desk/model/tokens.js";
import {
  GITHUB_TYPES, OPEN_CHOICE, getChoiceOptions, getGithubTypeId, getTypeChoice, setTypeChoice,
} from "../gh44-omnia/mods/gh44-desk/model/githubTypes.js";
import { GITHUB_GROUPS, formatElapsed, getGithubGroups, getGithubRow, makePrAgentFinder } from "../gh44-omnia/mods/gh44-desk/model/githubList.js";
import {
  DESK_GITHUB_DEFAULTS, canSaveSet, clearFilters, getGithubChips, getGithubFilterDefs, getGithubListQuery, getGithubSets, getMarkedWords, getRepoFilters, getShownPrs, isGithubQuery,
  isNarrowed, isTextMatch, pickFilter, pickScope, toGithubFilters, toSetFilters,
} from "../gh44-omnia/mods/gh44-desk/model/githubFilters.js";
import { getAgentDetails, getStatusDetails } from "../gh44-omnia/mods/gh44-desk/model/githubDetails.js";
import { getBranchCheckout, getBranchProblem, getForkUrl, getGitFolder, getGithubRepos, getPlaceKey, getRepoOptions, getShownRepo, getReviewProblemText, getStartedText, isRemoteOf, toShownRepo } from "../gh44-omnia/mods/gh44-desk/model/githubRepos.js";
import { getGithubFailure, getNeedsQuery, getRetryMs, getSearchDocument, withDetails, withNodes } from "../gh44-omnia/mods/gh44-desk/model/githubQuery.js";
import * as oldFilters from "../gh44-omnia/mods/gh44-omnia/filters.js";
import { saveFilterSet } from "../gh44-omnia/mods/gh44-desk/lib/omnia/saved-filters.js";
import { DEMO_LOGIN, DEMO_SAVED_SETS, DEMO_TEAMS, getDemoPrs, searchDemoPrs } from "../gh44-omnia/mods/gh44-desk/model/githubDemo.js";

const NOW = Date.parse("2026-12-28T10:00:00Z");
const REPO = "orbit-labs/storefront";
const TEAMS = DEMO_TEAMS.filter((t) => t.isMine).map((t) => t.value);
const PRS = getDemoPrs({ repo: REPO, now: NOW });
const byNumber = (n) => PRS.find((p) => p.number === n);
const BUSY = { id: "t71", name: "promo fix", state: "working", since: NOW - 12 * 60_000, space: "s1" };
const row = (pr, rest = {}) => getGithubRow({ pr, login: DEMO_LOGIN, teams: TEAMS, agent: null, savedSkills: {}, skills: null, isStarting: false, seen: { since: new Date(NOW).toISOString(), prs: {} }, now: NOW, ...rest });
const words = (r) => r.reason.map((p) => p.text).join(" · ");
const rows = () => PRS.map((pr) => row(pr, pr.number === 1284 ? { agent: BUSY } : {}));

test("the ten types are gh44-omnia's, with icons and color roles that exist", () => {
  assert.deepEqual(GITHUB_TYPES.map((t) => t.id), GITHUB_SITUATIONS.map((s) => s.id));
  for (const t of GITHUB_TYPES) {
    assert.ok(existsSync(new URL(`../gh44-omnia/mods/gh44-desk/ui/icons/${t.icon}.svg`, import.meta.url)), t.icon);
    assert.ok(t.tone in ROLES, t.tone);
  }
});

test("every PR gets the type gh44-omnia gives it", () => {
  const base = byNumber(1276);
  const variants = [
    ...PRS, { ...base, isDraft: true, hasConflicts: true }, { ...base, decision: "APPROVED" }, { ...base, decision: "CHANGES_REQUESTED", ci: "failing" }, { ...base, threads: byNumber(1281).threads },
    { ...byNumber(1283), threads: [] }, { ...byNumber(1283), threads: [], headCommittedAt: new Date(NOW).toISOString() },
  ];
  for (const pr of variants) for (const login of [DEMO_LOGIN, "theo-r", null]) assert.equal(getGithubTypeId({ pr, login }), getGithubSituation({ pr, login }), `#${pr.number} ${login}`);
});

test("a type runs its stored choice, else its default; the default is not stored", () => {
  assert.equal(getTypeChoice({ saved: null, typeId: "myConflicts" }), "gh44-resolve-conflicts");
  for (const typeId of ["myApproved", "myDraft", "myPullRequest", "othersReadyToApprove", "othersReplied"]) assert.equal(getTypeChoice({ saved: {}, typeId }), OPEN_CHOICE);
  const saved = setTypeChoice({ saved: {}, typeId: "myConflicts", choice: OPEN_CHOICE });
  assert.deepEqual(saved, { myConflicts: OPEN_CHOICE });
  assert.deepEqual(setTypeChoice({ saved, typeId: "myConflicts", choice: "gh44-resolve-conflicts" }), {});
  assert.deepEqual(getChoiceOptions({ skills: [{ name: "a" }], choice: "gone" }).map((o) => o.value), [OPEN_CHOICE, "gone", "a"]);
});

test("the sample PRs fall into the six groups, needs you first and the most pressing type on top", () => {
  const groups = getGithubGroups({ rows: rows(), sort: "newest", fold: { wait: true }, isNarrowed: false });
  assert.deepEqual(groups.map((g) => g.id), GITHUB_GROUPS.map((g) => g.id));
  const numbers = Object.fromEntries(groups.map((g) => [g.id, g.rows.map((r) => r.number)]));
  assert.deepEqual(numbers.needs, [1277, 1281, 1279, 1287, 1283, 1291, 1288]);
  assert.deepEqual([numbers.agent, numbers.draft], [[1284], [1269]]);
  assert.deepEqual([...numbers.team].sort(), [1272, 1286]);
  assert.equal(groups.find((g) => g.id === "wait").isFolded, true);
  assert.equal(getGithubGroups({ rows: rows(), sort: "newest", fold: { wait: true }, isNarrowed: true }).some((g) => g.isFolded), false);
});

test("a row carries its age, size and labels with their colors", () => {
  const pr = PRS.find((p) => p.number === 1284);
  const { age, additions, deletions, labels } = row({ ...pr, labelColors: { bug: "#ff0000" } });
  assert.deepEqual([age, additions, deletions, labels.slice(0, 2)], ["1d", 44, 6, [{ name: "checkout", color: null }, { name: "bug", color: "#ff0000" }]]);
});

test("a row says why in one line", () => {
  assert.equal(words(row(byNumber(1277))), "Conflicts · 4d");
  assert.equal(words(row(byNumber(1279))), "Ready to merge · 1d");
  assert.equal(words(row(byNumber(1283))), "theo-r replied · 2d");
  assert.equal(words(row(byNumber(1276))), "Waiting for theo-r · 4d");
  assert.equal(words(row(byNumber(1284), { agent: BUSY })), "promo fix · working 12m");
  assert.equal(row({ ...byNumber(1279), ci: "pending" }).group, "wait");
  assert.equal(formatElapsed(0), "1m");
});

test("the button goes to the agent, runs the skill or opens the page", () => {
  const pr = byNumber(1277);
  assert.equal(row(pr).action.kind, "run");
  assert.equal(row(pr).action.skill, "gh44-resolve-conflicts");
  const starting = row(pr, { step: "Fetching…" });
  assert.deepEqual([starting.action.kind, starting.action.label, starting.step, row(pr).step], ["starting", "Fetching…", "Fetching…", null]);
  assert.equal(row(pr, { skills: ["other"] }).action.kind, "open");
  assert.equal(row(pr, { agent: BUSY }).action.kind, "agent");
  assert.equal(row(pr, { agent: { ...BUSY, state: "done" } }).action.kind, "run");
  assert.equal(row(byNumber(1279)).action.kind, "open");
});

test("an agent is on a PR by its label, else by its branch in a worktree of the PR's repo", () => {
  const pr = byNumber(1284);
  const member = { id: "t1", name: "a", state: "working", since: null, space: "s1", branch: pr.branch, worktreeOf: REPO, labels: {} };
  const find = (members) => makePrAgentFinder({ repo: REPO, members })(pr)?.id ?? null;
  assert.equal(find([member]), "t1");
  assert.equal(find([{ ...member, worktreeOf: "o/other" }]), null);
  assert.equal(find([{ ...member, worktreeOf: null }]), null, "in the main checkout");
  const fork = { ...pr, isFork: true };
  assert.equal(makePrAgentFinder({ repo: REPO, members: [member] })(fork), null, "a fork's branch only shares the name");
  assert.equal(makePrAgentFinder({ repo: REPO, members: [{ ...member, labels: { "link.pr": pr.url } }] })(fork)?.id, "t1");
  assert.equal(find([{ ...member, worktreeOf: null, labels: { "link.pr": pr.url } }]), "t1");
  assert.equal(find([{ ...member, labels: { "link.pr": byNumber(1277).url } }]), null);
  assert.equal(find([{ ...member, space: "s2", branch: null, labels: { "link.pr": `${pr.url}/` } }]), "t1");
  assert.equal(find([{ ...member, labels: { "link.pr": "none" } }]), "t1");
  assert.equal(find([{ ...member, state: "idle" }, { ...member, id: "t2", state: "needs" }]), "t2");
});

test("filters start at Pull requests, are kept per repo and survive junk", () => {
  assert.equal(DESK_GITHUB_DEFAULTS.scope, "all");
  assert.deepEqual(toGithubFilters({ scope: "x", authors: "y", sort: 3 }), DESK_GITHUB_DEFAULTS);
  assert.deepEqual(getRepoFilters({ stored: { [REPO]: { scope: "mine" } }, repo: "other/repo" }), DESK_GITHUB_DEFAULTS);
  let f = pickFilter({ filters: DESK_GITHUB_DEFAULTS, field: "authors", value: "theo-r" });
  assert.equal(isNarrowed({ filters: f, text: "" }), true);
  f = pickFilter({ filters: { ...f, scope: "mine" }, field: "checks", value: "failing" });
  assert.deepEqual(clearFilters(f), { ...DESK_GITHUB_DEFAULTS, scope: "mine" });
  assert.equal(isNarrowed({ filters: clearFilters(f), text: " " }), false);
  assert.deepEqual(pickFilter({ filters: f, field: "authors", value: "theo-r" }).authors, []);
});

test("chips name the picked values, any of n for many", () => {
  const filters = { ...DESK_GITHUB_DEFAULTS, authors: ["theo-r"], labels: ["cart", "bug", "search"] };
  const defs = getGithubFilterDefs({ statuses: { teams: "ready", labels: "ready", people: "ready" }, prs: PRS, filters, users: [], labels: [], teams: DEMO_TEAMS });
  const chips = getGithubChips({ defs, filters });
  assert.deepEqual(chips.map((c) => c.field), ["authors", "labels"]);
  assert.match(JSON.stringify(chips[0]), /theo-r/);
  assert.match(JSON.stringify(chips[1]), /any of 3/);
});

test("a saved set is found when its filters are on, and a scope leaves it", () => {
  const [set] = getGithubSets({ repo: REPO, saved: DEMO_SAVED_SETS, filters: DESK_GITHUB_DEFAULTS, text: "" }).sets;
  assert.equal(getGithubSets({ repo: REPO, saved: DEMO_SAVED_SETS, filters: set.filters, text: "" }).active?.id, set.id);
  assert.deepEqual(pickScope({ filters: set.filters, scope: "mine", hasActiveSet: true }), { ...DESK_GITHUB_DEFAULTS, scope: "mine" });
  assert.equal(pickScope({ filters: set.filters, scope: "mine", hasActiveSet: false }).labels.length, 1);
});

test("a set keeps the search's text, and is in use only while that matches too", () => {
  const filters = { ...DESK_GITHUB_DEFAULTS, scope: "mine" };
  const saved = saveFilterSet({ saved: DEMO_SAVED_SETS, tab: REPO, name: "Cart", filters: toSetFilters({ filters, text: " cart " }), id: "1" });
  const active = (/** @type {string} */ text) => getGithubSets({ repo: REPO, saved, filters, text }).active;
  assert.equal(active("cart")?.name, "Cart");
  assert.equal(active("cart")?.text, "cart");
  assert.equal(active(""), null);
  assert.equal(active("cart bar"), null);
  const [old] = getGithubSets({ repo: REPO, saved, filters, text: "" }).sets;
  assert.equal(old.text, "", "saved before sets had a text");
  assert.equal(getGithubSets({ repo: REPO, saved, filters: old.filters, text: "cart" }).active, null);
  assert.equal("text" in toSetFilters({ filters, text: "  " }), false);
});

test("there is a set to save with a filter, a text or another scope on", () => {
  assert.equal(canSaveSet({ filters: DESK_GITHUB_DEFAULTS, text: " " }), false);
  assert.equal(canSaveSet({ filters: DESK_GITHUB_DEFAULTS, text: "cart" }), true);
  assert.equal(canSaveSet({ filters: { ...DESK_GITHUB_DEFAULTS, scope: "mine" }, text: "" }), true);
  assert.equal(canSaveSet({ filters: { ...DESK_GITHUB_DEFAULTS, checks: ["failing"] }, text: "" }), true);
});

test("Reviews and CI take several picks, any of them; none picked is no filter; Sort takes one", () => {
  const pick = (filters, field, value) => pickFilter({ filters, field, value });
  let f = pick(pick(DESK_GITHUB_DEFAULTS, "reviews", "approved"), "reviews", "none");
  assert.deepEqual(f.reviews, ["none", "approved"], "in the options' order, so the same picks are the same set");
  f = pick(f, "checks", "failing");
  const query = (filters, text = "") => getGithubListQuery({ repo: "o/r", filters, text, isComplete: false });
  assert.match(query(f), / \(review:none OR review:approved\) status:failure$/);
  assert.doesNotMatch(query(DESK_GITHUB_DEFAULTS), /review:|status:/);
  assert.doesNotMatch(query(f, "is:pr author:ana"), /review:|status:/, "a pasted query runs as it is");
  assert.deepEqual(pick(pick(f, "reviews", "none"), "reviews", "approved").reviews, []);
  assert.equal(pick(pick(f, "sort", "oldest"), "sort", "small").sort, "small");
  const defs = getGithubFilterDefs({ statuses: { teams: "ready", labels: "ready", people: "ready" }, prs: [], filters: f, users: [], labels: [], teams: [] });
  assert.deepEqual(defs.filter((d) => !d.isMulti).map((d) => d.field), ["sort"]);
  assert.equal(defs.some((d) => d.field !== "sort" && d.options.some((o) => o.value === "any")), false);
  assert.deepEqual(getGithubChips({ defs, filters: f }).map((c) => c.text), ["No reviews, Approved", "Failing"]);
});

test("every pick asks GitHub what gh44-omnia asked for it", () => {
  const LISTS = { reviews: oldFilters.REVIEW_OPTIONS, checks: oldFilters.CI_OPTIONS };
  for (const [field, options] of Object.entries(LISTS)) {
    for (const { value } of options.filter((o) => o.value !== "any")) {
      const old = oldFilters.buildPullRequestQuery({ repo: "o/r", filters: { ...oldFilters.GITHUB_DEFAULTS, scope: "all", [field]: value }, search: "" });
      const own = getGithubListQuery({ repo: "o/r", filters: { ...DESK_GITHUB_DEFAULTS, [field]: [value] }, text: "", isComplete: true });
      assert.deepEqual(own.split(" ").sort(), old.split(" ").sort(), value);
    }
  }
});

test("filters and sets of older shapes are read", () => {
  assert.deepEqual([toGithubFilters({ reviews: "required", checks: "any" }).reviews, toGithubFilters({ reviews: "required", checks: "any" }).checks], [["required"], []]);
  assert.deepEqual(toGithubFilters({ reviews: ["approved", "gone", 3, "any"] }).reviews, ["approved"]);

  const save = (filters) => saveFilterSet({ saved: {}, tab: REPO, name: "Mine", filters: toSetFilters({ filters, text: "" }), id: "1" });
  const one = { ...DESK_GITHUB_DEFAULTS, reviews: ["required"] };
  const several = { ...DESK_GITHUB_DEFAULTS, reviews: ["none", "changes"], checks: ["failing"] };
  for (const filters of [DESK_GITHUB_DEFAULTS, one, several]) {
    const { sets, active } = getGithubSets({ repo: REPO, saved: save(filters), filters, text: "" });
    assert.deepEqual(sets[0].filters, filters);
    assert.equal(active?.id, "1");
  }
  assert.equal(getGithubSets({ repo: REPO, saved: save(several), filters: { ...several, reviews: ["none", "approved"] }, text: "" }).active, null, "other picks are another set");
  assert.equal(getGithubSets({ repo: REPO, saved: { [REPO]: [{ id: "o", name: "Old", filters: { ...oldFilters.GITHUB_DEFAULTS, scope: "all", reviews: "required" } }] }, filters: one, text: "" }).active?.id, "o");

  const older = { [REPO]: [{ id: "p", name: "Picks", filters: { ...oldFilters.GITHUB_DEFAULTS, scope: "all", reviews: "any", reviewPicks: ["none", "changes"], checks: "failing" } }] };
  assert.equal(getGithubSets({ repo: REPO, saved: older, filters: several, text: "" }).active?.id, "p");
});

test("search reads titles and numbers; a pasted query goes to GitHub as it is", () => {
  const found = (text) => PRS.filter((pr) => isTextMatch({ pr, text })).map((p) => p.number).sort();
  assert.deepEqual(found("#1284"), [1284]);
  assert.deepEqual(found("CART drawer"), [1279]);
  assert.deepEqual(found("#cart"), []);
  assert.equal(isGithubQuery("is:pr author:theo-r"), true);
  assert.deepEqual(getMarkedWords("is:pr author:theo-r"), []);
  const params = { repo: REPO, filters: DESK_GITHUB_DEFAULTS };
  assert.doesNotMatch(getGithubListQuery({ ...params, text: "cart", isComplete: true }), /cart/);
  assert.match(getGithubListQuery({ ...params, text: "cart", isComplete: false }), /cart/);
  assert.match(getGithubListQuery({ ...params, text: "is:pr author:theo-r", isComplete: true }), /author:theo-r/);
});

test("Smallest sorts by changed lines", () => {
  const shown = getShownPrs({ prs: PRS, filters: { ...DESK_GITHUB_DEFAULTS, sort: "small" }, text: "", isTextInQuery: false });
  assert.equal(shown[0].number, 1290);
});

test("demo filters answer as GitHub's search would", () => {
  const search = (change) => searchDemoPrs({ repo: REPO, filters: { ...DESK_GITHUB_DEFAULTS, ...change }, text: "", now: NOW }).map((p) => p.number).sort();
  assert.equal(search({}).length, PRS.length);
  assert.deepEqual(search({ checks: ["failing"], scope: "mine" }), [1284]);
  assert.deepEqual(search({ checks: ["failing", "pending"], scope: "mine" }), [1284, 1290]);
  assert.deepEqual(search({ reviews: ["approved", "changes"], scope: "mine" }), [1279, 1281]);
  assert.deepEqual(search({ scope: "review", teams: [TEAMS[0]], labels: ["ready-for-review"] }), [1272, 1286]);
  assert.deepEqual(searchDemoPrs({ repo: "orbit-labs/payments-api", filters: DESK_GITHUB_DEFAULTS, text: "", now: NOW }), []);
});

test("the details list what the data gives and leave out the rest", () => {
  const status = (pr) => Object.fromEntries(getStatusDetails({ pr, now: NOW }).map((d) => [d.label, d.parts.map((p) => p.text).join(" ")]));
  const failing = status(byNumber(1284));
  assert.equal(failing.Checks, "failing · e2e / checkout");
  assert.equal(failing.Size, "+44 −6");
  assert.equal("Threads" in failing, false);
  assert.equal(status(byNumber(1281)).Threads, "3 open");
  assert.equal(status(byNumber(1277)).Merge, "conflicts");
  assert.deepEqual(getAgentDetails({ agent: null, worktree: null, now: NOW }), []);
  assert.deepEqual(getAgentDetails({ agent: BUSY, worktree: "/w", now: NOW }).map((d) => d.label), ["Status", "Tab", "Worktree"]);
});

const SPACES = [
  { id: "s1", folder: "/code/shop", machine: null, branch: "main" },
  { id: "s2", folder: "/wt/promo", machine: null, branch: "fix/promo" },
  { id: "s3", folder: "/code/notes", machine: null, branch: null },
  { id: "s4", folder: "/code/api", machine: null, branch: "main" },
];
const PLACES = {
  [getPlaceKey(SPACES[0])]: { repo: "o/shop", common: "/code/shop/.git", isLinked: false },
  [getPlaceKey(SPACES[1])]: { repo: "o/shop", common: "/code/shop/.git", isLinked: true },
  [getPlaceKey(SPACES[2])]: { repo: null, common: null, isLinked: false },
  [getPlaceKey(SPACES[3])]: { repo: "o/api", common: "/code/api/.git", isLinked: false },
};
const REPOS = getGithubRepos({ spaces: SPACES, places: PLACES });

test("the panel shows the active agent's repo; a pick holds until another agent is active", () => {
  const show = (stored, agent, agentRepo) => getShownRepo({ isFollowing: true, stored, agent, agentRepo });
  const onShop = show(null, "t1", "o/shop");
  assert.deepEqual(onShop, { repo: "o/shop", agent: "t1", isPick: false });
  assert.equal(show(onShop, "t2", "o/api")?.repo, "o/api");
  assert.equal(show(onShop, "t2", null)?.repo, "o/shop", "no repo of its own: the last one stays");
  const pick = { repo: "o/api", agent: "t1", isPick: true };
  assert.equal(show(pick, "t1", "o/shop")?.repo, "o/api");
  assert.equal(show(pick, "t2", "o/shop")?.repo, "o/shop");
  assert.deepEqual(show(pick, "t2", null), { repo: "o/api", agent: "t2", isPick: false });
  assert.equal(show("junk", null, null), null);
});

test("the picker lists the spaces' and the agents' repos, and marks the active agent's", () => {
  assert.deepEqual(REPOS.map((r) => r.repo), ["o/shop", "o/api"]);
  const folders = [{ folder: "/code/lib", machine: null }, { folder: "/wt/promo", machine: null }];
  const all = getGithubRepos({ spaces: SPACES, folders, places: { ...PLACES, [getPlaceKey(folders[0])]: { repo: "o/lib", common: "/code/lib/.git", isLinked: false } } });
  assert.deepEqual(all.map((r) => [r.repo, r.spaces.length]), [["o/shop", 2], ["o/api", 1], ["o/lib", 0]]);
  assert.equal(getGitFolder({ repo: all[2], branch: null })?.folder, "/code/lib");
  const options = (shown, agentRepo) => getRepoOptions({ repos: REPOS, shown, agentRepo }).map((o) => [o.value, o.isActive, o.isShown]);
  assert.deepEqual(options(REPOS[0], "o/api"), [["o/api", true, false], ["o/shop", false, true]]);
  const gone = toShownRepo({ repos: REPOS, repo: "o/gone" });
  assert.deepEqual(options(gone, null).at(-1), ["o/gone", false, true]);
});

test("a PR's agent starts in the checkout that has its branch, in the space open there", () => {
  const checkouts = [{ path: "/code/shop", branch: "main" }, { path: "/code/shop/.wt/a", branch: "a" }, { path: "/wt/promo", branch: "fix/promo" }];
  const spaces = [...REPOS[0].spaces, { id: "s9", folder: "/code/shop/.wt/a/src", machine: null, branch: null, isLinked: true }];
  const find = (branch, machine = null) => getBranchCheckout({ checkouts, branch, main: "/code/shop", machine, spaces });
  assert.deepEqual(find("fix/promo"), { folder: "/wt/promo", isMain: false, space: "s2" });
  assert.deepEqual(find("a"), { folder: "/code/shop/.wt/a", isMain: false, space: "s9" });
  assert.deepEqual(find("main"), { folder: "/code/shop", isMain: true, space: "s1" });
  assert.equal(find("fix/promo", "box")?.space, null);
  assert.equal(find("other"), null);
  assert.equal(getGitFolder({ repo: REPOS[0], branch: "fix/promo" })?.folder, "/wt/promo");
  assert.equal(getGitFolder({ repo: REPOS[0], branch: "other" })?.folder, "/code/shop");
});

test("a branch name git could misread is refused", () => {
  assert.equal(getBranchProblem("fix/promo"), null);
  for (const name of ["--force", "-b", "HEAD", ""]) assert.ok(getBranchProblem(name), name);
});

test("a fork's address keeps the form of origin's", () => {
  const url = (originUrl, repo = "ann/shop") => getForkUrl({ originUrl, repo });
  assert.equal(url("git@github.com:o/shop.git"), "git@github.com:ann/shop.git");
  assert.equal(url("https://github.com/o/shop"), "https://github.com/ann/shop");
  assert.equal(url("git@work:o/shop.git", "--x y/z"), null);
  assert.equal(isRemoteOf({ url: "git@github.com:Ann/Shop.git", repo: "ann/shop" }), true);
  assert.equal(isRemoteOf({ url: "https://github.com/bo/shop", repo: "ann/shop" }), false);
});

test("the toast says where the agent runs, and names the main checkout", () => {
  const text = (kind, unpushed = 0) => getStartedText({ kind, skill: "s", number: 7, branch: "b", unpushed });
  assert.match(text("main"), /main checkout, which has b checked out/);
  assert.match(text("made"), /new worktree/);
  assert.equal(text("review"), "Reviewing #7 in a background tab");
  const later = (rest) => getReviewProblemText({ number: 7, fetchProblem: null, filesProblem: null, ...rest });
  assert.equal(later({}), null, "all went well: no word");
  assert.match(later({ fetchProblem: "no network" }), /review of #7 goes on.*may be old.*no network/);
  assert.match(later({ filesProblem: { kind: "branch", branch: "feat/z" } }), /files were not updated: it is on feat\/z$/);
  assert.match(later({ filesProblem: { kind: "changes" } }), /your changes$/);
  assert.match(later({ filesProblem: { kind: "split" } }), /split from origin$/);
  assert.match(later({ filesProblem: { kind: "busy" } }), /another git was at work/);
  const own = (rest) => getStartedText({ kind: "existing", skill: "s", number: 7, branch: "b", unpushed: 0, ...rest });
  assert.match(own({ filesProblem: { kind: "changes" } }), /in the background\. It is behind GitHub: it has your changes$/);
  assert.match(own({ filesProblem: { kind: "split" } }), /force-push there or commits of your own here$/);
  assert.match(own({ fetchProblem: "no network" }), /The code may be old.*no network$/);
  assert.match(text("made", 2), /b has 2 commits GitHub does not have/);
});

test("gh failures get a reason, and wait longer each time", () => {
  const reason = (text, isThrown) => getGithubFailure({ text, isThrown }).reason;
  assert.equal(reason("API rate limit exceeded"), "rateLimit");
  assert.equal(reason("To get started with GitHub CLI, please run:  gh auth login"), "auth");
  assert.equal(reason("No such file or directory", true), "missing");
  assert.equal(reason("HTTP 502"), "failed");
  assert.deepEqual([1, 2, 9].map((failures) => getRetryMs({ reason: "failed", failures })), [5_000, 10_000, 120_000]);
  assert.ok(getRetryMs({ reason: "rateLimit", failures: 1 }) > 120_000);
});

test("a PR from a fork is known by GitHub's own field", () => {
  for (const hasComments of [true, false]) assert.match(getSearchDocument({ hasComments }), /isCrossRepository/);
  const [a, b] = PRS;
  assert.deepEqual(withNodes({ login: DEMO_LOGIN, prs: [a, b], nodes: [{ url: a.url, isCrossRepository: true }, { url: b.url, isCrossRepository: false }] }).map((p) => p.isFork), [true, false]);
});

test("the list query leaves comments out; the second query's threads join it", () => {
  assert.doesNotMatch(getSearchDocument({ hasComments: false }), /comments/);
  assert.match(getSearchDocument({ hasComments: true }), /recent: comments/);
  assert.match(getNeedsQuery("o/r"), /^repo:o\/r is:pr is:open \(author:@me OR/);
  const bare = PRS.map((pr) => ({ ...pr, threads: [] }));
  const merged = withDetails({ prs: bare, detailed: [byNumber(1281)] });
  assert.equal(merged.find((p) => p.number === 1281).threads.length, 3);
  assert.equal(merged.find((p) => p.number === 1283).threads.length, 0);
});

test("not following: the shown repo stays whatever agent is active, until another is picked", () => {
  const stored = { repo: "o/shop", agent: "t1", isPick: false };
  assert.deepEqual(getShownRepo({ stored, agent: "t2", agentRepo: "o/api", isFollowing: false }), stored);
  assert.equal(getShownRepo({ stored, agent: "t2", agentRepo: "o/api", isFollowing: true }).repo, "o/api", "on again, it follows at once");
  assert.equal(getShownRepo({ stored: null, agent: "t2", agentRepo: "o/api", isFollowing: false }).repo, "o/api", "the first one is the active agent's");
});

test("a row, its news and the people in the filters carry a picture's path, or null", () => {
  const getAvatar = (/** @type {string} */ login) => (login === "theo-r" ? "data/hub/avatars/theo-r.png" : null);
  const rows = PRS.map((pr) => row(pr, { getAvatar }));
  for (const r of rows) assert.deepEqual([r.author, r.avatar], [r.pr.author, getAvatar(r.pr.author)]);
  assert.ok(rows.some((r) => r.news?.avatar), "and the news' person");
  assert.ok(rows.every((r) => !r.news || r.news.avatar === getAvatar(r.news.by)));
  const defs = getGithubFilterDefs({ statuses: { teams: "ready", labels: "ready", people: "ready" }, prs: PRS, filters: DESK_GITHUB_DEFAULTS, users: [], labels: [], teams: [], getAvatar });
  for (const field of ["authors", "assignees"]) assert.ok(defs.find((d) => d.field === field)?.options.filter((o) => o.value !== oldFilters.NO_ASSIGNEE).every((o) => o.avatarUrl === getAvatar(o.value)));
  assert.equal(defs.find((d) => d.field === "authors")?.options.find((o) => o.value === "theo-r")?.avatarUrl, "data/hub/avatars/theo-r.png");
});

test("a review run: gh44-omnia's own review skills and the known reading ones on someone else's PR, nothing else", async () => {
  const { getReviewSkills, isReviewRun } = await import("../gh44-omnia/mods/gh44-desk/model/githubTypes.js");
  const old = await import("../gh44-omnia/mods/gh44-omnia/settings.js");
  const list = [{ name: "team-review", key: null }, { name: "gh44-code-review", key: null }, { name: "ask", key: null }];
  const saved = (order, hidden = []) => ({ skills: { github: { list, cases: { othersPullRequest: { order, hidden, rules: [], where: "default", afterDone: null } } } } });
  const cases = [undefined, {}, saved(["team-review", "gh44-code-review", "(open)"]), saved(["team-review", "gh44-code-review", "(open)"], ["team-review"]), saved(["(open)", "team-review"]), saved(["ask", "team-review"])];
  for (const settings of cases) {
    const { others } = old.getReviewSkills({ skills: old.getSettings({ saved: settings }).skills, tab: "github" });
    assert.deepEqual(getReviewSkills(settings), [...new Set(others)], JSON.stringify(settings));
  }
  const reviewSkills = getReviewSkills(undefined);
  const isRun = (skill) => isReviewRun({ typeId: "othersPullRequest", skill, reviewSkills });
  for (const skill of ["gh44-code-review", "review-pr", "code-review", "join-code-review", "join-code-rereview"]) assert.equal(isRun(skill), true, skill);
  for (const skill of ["security-review", "join-review", "gh44-address-review", "gh44-resolve-conflicts", "resolve-pr-review", "fix-it"]) assert.equal(isRun(skill), false, skill);
  assert.equal(isReviewRun({ typeId: "othersPullRequest", skill: "team-review", reviewSkills: getReviewSkills(saved(["team-review"])) }), true);
  assert.equal(isReviewRun({ typeId: "myPullRequest", skill: "review-pr", reviewSkills }), false);
  assert.equal(isReviewRun({ typeId: "myPullRequest", skill: "gh44-code-review", reviewSkills }), false);
});
