import { test } from "node:test";
import assert from "node:assert/strict";
import { getStartPlan, getQuickName, readNameReply, getNameArgs, getRepoChoices, DEFAULT_NAME } from "../gh44-omnia/mods/gh44-agents/newAgent.js";

test("this space: a Claude tab there; opened on a machine: a new space there", () => {
  assert.deepEqual(getStartPlan({ task: "fix it", where: "space", space: "s1" }), { kind: "tab", space: "s1" });
  assert.deepEqual(getStartPlan({ task: "fix it", where: "auto", space: "s1", machine: "vps" }), { kind: "machine", machine: "vps" });
});

test("auto with only a ticket: the ticket's label picks the repo, on the ticket's branch", () => {
  const plan = getStartPlan({ task: "THU-5091", where: "auto", space: null });
  assert.deepEqual(plan, { kind: "work", what: "Ticket THU-5091", how: "repo from the ticket", args: ["--repo", "auto", "--branch", "THU-5091", "--linear", "THU-5091", "--", "THU-5091"] });
});

test("auto with words next to a Linear link: Claude picks the repo", () => {
  const task = "https://linear.app/join/issue/thu-12/x fix the checkout button";
  const plan = getStartPlan({ task, where: "auto", space: null });
  assert.equal(plan.kind === "work" && plan.how, "Claude picks the repo");
  assert.deepEqual(plan.kind === "work" && plan.args.slice(0, 7), ["--repo", "auto", "--branch", "THU-12", "--linear", "THU-12", "--extra"]);
});

test("a PR link: its repo and branch; a picked repo wins over the link's", () => {
  const task = "review https://github.com/acme/frontend/pull/1207";
  assert.deepEqual(getStartPlan({ task, where: "auto", space: null }).kind === "work" && getStartPlan({ task, where: "auto", space: null }).args.slice(0, 4), ["--repo", "frontend", "--pr", "1207"]);
  const picked = getStartPlan({ task, where: "repo:/w/web", space: null });
  assert.deepEqual(picked.kind === "work" && picked.args.slice(0, 2), ["--repo", "/w/web"]);
});

test("a picked repo with plain words: a new branch there", () => {
  assert.deepEqual(getStartPlan({ task: "explore caching", where: "repo:/w/web", space: "s1" }), {
    kind: "work", what: "Explore", how: "web · new branch", args: ["--repo", "/w/web", "--", "explore caching"],
  });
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

test("repo choices: each open space's repo on this computer once, the box's own space's first", () => {
  const spaces = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }];
  const at = (machine, dir) => JSON.stringify([machine, dir]);
  const repoOf = { a: at(null, "/w/web/.git"), b: at(null, "/w/api/.git"), c: at(null, "/w/web/.git"), d: at(null, "/w/docs/.git"), e: at("vps", "/srv/x/.git") };
  assert.deepEqual(getRepoChoices({ spaces, repoOf, space: "b", limit: 2 }), [{ id: "repo:/w/api", name: "api" }, { id: "repo:/w/web", name: "web" }]);
  assert.deepEqual(getRepoChoices({ spaces, repoOf, space: null, limit: 5 }).map((r) => r.name), ["web", "api", "docs"]);
  assert.deepEqual(getRepoChoices({ spaces, repoOf: { a: "not json" }, space: "a", limit: 5 }), []);
});
