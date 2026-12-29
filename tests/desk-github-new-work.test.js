import { test } from "node:test";
import assert from "node:assert/strict";
import { getPrHandoff, getPrPlace, getPrToken } from "../gh44-omnia/mods/gh44-desk/model/githubNewWork.js";
import { getCodeNote, getDraftTitle, getOpeningPrompt, getPreselection, keepLastPlace, pickWhere, getStartPlan, isOnlyGiven, isPromptChanged } from "../gh44-omnia/mods/gh44-desk/model/newWork.js";

const URL = "https://github.com/orbit-labs/storefront/pull/1281";
const PR = { id: "PR_1281", url: URL, number: 1281, title: "Cart: show the free shipping bar", branch: "feat/free-shipping-bar", isFork: false };
const space = (/** @type {Partial<import("../gh44-omnia/mods/gh44-desk/model/githubRepos.js").RepoSpace>} */ s) => ({ id: "s1", folder: "/c/storefront", machine: null, branch: "main", isLinked: false, ...s });
const repo = (/** @type {Partial<import("../gh44-omnia/mods/gh44-desk/model/githubRepos.js").GithubRepo>} */ r) => ({ repo: "orbit-labs/storefront", name: "storefront", main: "/c/shop", machine: null, at: null, spaces: [], ...r });
const place = (/** @type {ReturnType<typeof repo>} */ r, ids = r.spaces.map((s) => s.id)) => getPrPlace({ repo: r, branch: PR.branch, spaces: ids.map((id) => ({ id })) });

test("the PR's chip shows its number and title and sends its link; a long title is cut", () => {
  assert.deepEqual(getPrToken(PR), { id: `pr:${URL}`, text: URL, label: "#1281 Cart: show the free shipping bar" });
  const long = getPrToken({ ...PR, title: "word ".repeat(40) }).label ?? "";
  assert.ok(long.length <= 70 && long.endsWith("…"), long);
});

test("New work takes the PR's branch, a fork's as the local one it is fetched into", () => {
  assert.equal(getPrHandoff(PR).branch, "feat/free-shipping-bar");
  assert.equal(getPrHandoff({ ...PR, isFork: true }).branch, "pr-1281-feat/free-shipping-bar");
  assert.equal(getOpeningPrompt({ handoff: getPrHandoff(PR), drafts: [] }).token?.text, URL);
  assert.equal(getOpeningPrompt({ handoff: getPrHandoff(PR), drafts: [] }).fromPr, "PR_1281", "its row gets the keyboard back");
});

test("the PR's repo: its open main checkout, else the repo by its folder", () => {
  assert.equal(place(repo({ spaces: [space({ id: "wt", isLinked: true }), space({ id: "main" })] })), "space:main");
  assert.equal(place(repo({ spaces: [space({ id: "wt", isLinked: true })] })), "repo:shop");
  assert.equal(place(repo({ spaces: [space({ id: "gone" })] }), []), "repo:shop");
  assert.equal(place(repo({ main: null })), "repo:storefront");
});

test("a repo on another machine opens in a space there, the PR's branch first", () => {
  const spaces = [space({ id: "main", machine: "mini" }), space({ id: "wt", machine: "mini", isLinked: true, branch: PR.branch })];
  assert.equal(place(repo({ machine: "mini", spaces })), "space:wt");
  assert.equal(place(repo({ machine: "mini", spaces: spaces.slice(0, 1) })), "space:main");
});

test("with only the PR's chip nothing is lost by closing, and Start asks for words", () => {
  const given = { name: "", text: `${URL} `, branch: PR.branch, picks: "p" };
  assert.equal(isPromptChanged({ ...given, opened: given }), false);
  assert.equal(isPromptChanged({ ...given, text: `${URL} why does it fail?`, opened: given }), true);
  assert.equal(isOnlyGiven({ text: `${URL} `, given }), true);
  assert.equal(isOnlyGiven({ text: `${URL} why?`, given }), false);
  assert.equal(isOnlyGiven({ text: "", given }), false);
  assert.equal(isOnlyGiven({ text: URL, given: null }), false);
});

test("a saved draft about a PR is titled by its chip, not its link", () => {
  const text = `${URL} why does it fail?`;
  assert.equal(getDraftTitle({ name: "", text, content: { text, tokens: [{ range: { start: 0, end: URL.length }, token: getPrToken(PR) }] } }), "#1281 Cart: show the free shipping bar why does it fail?");
  assert.equal(getDraftTitle({ name: "Cart", text, content: text }), "Cart");
  assert.equal(getDraftTitle({ name: "", text, content: text }), text);
});

test("a PR opens in a new worktree on its repo for that open only: your last repo and checkout come back", () => {
  const world = /** @type {any} */ ({ spaces: [{ id: "sp1", name: "theme", machine: null }, { id: "sp2", name: "shop", machine: null }], members: [] });
  const open = (/** @type {any} */ last, /** @type {any} */ extra = {}) => getPreselection({ world, tab: null, last, ...extra }).choice;
  const fromPr = (/** @type {any} */ last) => keepLastPlace({ choice: pickWhere({ world, choice: open(last, { checkout: "new" }), value: "space:sp2", spaceRepos: [] }), last });
  for (const last of [{ space: "sp1", repo: null, checkout: "main", type: "agent", machine: "local" }, { space: null, repo: "docs", checkout: "current", type: "agent", machine: "local" }]) {
    const once = fromPr(last);
    assert.deepEqual([once.space, once.checkout], ["sp2", "new"], "the PR's");
    assert.deepEqual(open(once), last, "yours again");
    assert.deepEqual(open(fromPr(once)), last, "after a second PR too");
  }
});

const FORK = "pr-1281-feat/free-shipping-bar";
test("a fork's PR starts with omnia-work --pr and its link; without the link, or with another branch, with --branch", () => {
  const args = (/** @type {string} */ text, /** @type {string} */ branch, checkout = "new") => {
    const plan = getStartPlan({ text, branch, choice: { space: null, repo: "shop", checkout, type: "agent", machine: "local" }, space: null, lead: null, nonce: "n1" });
    return plan.kind === "work" ? plan.args : plan.kind;
  };
  assert.deepEqual(args(`${URL} why?`, FORK), ["--repo", "shop", "--pr", URL]);
  assert.deepEqual(args("why?", FORK), ["--repo", "shop", "--branch", FORK]);
  assert.deepEqual(args(`${URL} why?`, "mine"), ["--repo", "shop", "--branch", "mine"]);
  assert.deepEqual(args(`${URL} why?`, "pr-12-x"), ["--repo", "shop", "--branch", "pr-12-x"], "another PR's number");
  assert.deepEqual(args(`${URL} why?`, FORK, "main"), ["--repo", "shop", "--no-worktree"]);
});

test("the form says which code a fork's PR, or a changed branch, starts from", () => {
  const note = (/** @type {Partial<Parameters<typeof getCodeNote>[0]>} */ p) => getCodeNote({ text: `${URL} why?`, branch: FORK, opened: FORK, checkout: "new", isChild: false, isLocal: true, ...p });
  assert.match(note({}) ?? "", /^Starts from the code of PR #1281, fetched from its fork/);
  assert.match(note({ opened: null }) ?? "", /^Starts from the code of PR #1281/, "a saved draft of it too");
  assert.match(note({ isChild: true }) ?? "", /^Starts from the default branch, not from PR #1281/);
  assert.match(note({ text: "why?" }) ?? "", /link is no longer in the prompt/);
  assert.match(note({ branch: "mine" }) ?? "", /^Not the PR's branch/);
  assert.equal(note({ branch: PR.branch, opened: PR.branch }), null, "the field says it");
  assert.equal(note({ checkout: "main" }), null);
  assert.equal(note({ isLocal: false }), null);
  assert.equal(note({ branch: "mine", opened: null }), null, "not from a PR");
});
