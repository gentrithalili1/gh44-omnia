import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoWorld, getDemoGit, isDemoOn, DEMO_STORE } from "../gh44-omnia/mods/gh44-agents/demoWorld.js";
import { getLeadModel } from "../gh44-omnia/mods/gh44-agents/leads.js";

const NOW = Date.parse("2026-12-15T10:00:00Z");
const world = getDemoWorld({ now: NOW });

test("demo mode is the panel's switch, on only when it is true", () => {
  assert.equal(DEMO_STORE, "omnia.demo");
  assert.equal(isDemoOn(true), true);
  assert.equal(isDemoOn("true"), false);
  assert.equal(isDemoOn(undefined), false);
});

test("every agent, pane and terminal points at a demo space and tab that exist", () => {
  const tabs = new Set(world.spaces.flatMap((s) => s.tabs.map((t) => t.id)));
  const spaces = new Set(world.spaces.map((s) => s.id));
  for (const a of world.agents) {
    assert.ok(spaces.has(a.space), a.address);
    assert.ok(tabs.has(a.tab), a.address);
  }
  for (const p of world.panes) assert.ok(tabs.has(p.tab), p.pane);
  const terminals = new Set(world.terminals.map((t) => t.address));
  for (const p of world.panes) assert.ok(terminals.has(p.terminal), p.pane);
  assert.equal(world.spaces.filter((s) => s.active).length, 1);
  assert.equal(world.panes.filter((p) => p.focused).length, 1);
});

test("the demo shows every agent state, a lead with its team, a second machine and dev servers with ports", () => {
  assert.deepEqual([...new Set(world.agents.map((a) => a.status))].sort(), ["blocked", "done", "idle", "working"]);
  const lead = world.terminals.find((t) => t.labels["omnia.role"] === "lead");
  assert.ok(lead);
  assert.equal(world.terminals.filter((t) => t.parent === lead.address).length, 2);
  assert.ok(world.spaces.some((s) => s.machine === "build-box"));
  assert.ok(world.agents.some((a) => a.address.startsWith("build-box/")));
  assert.deepEqual(Object.values(world.ports).flat().sort((a, b) => a - b), [5173, 5432, 6006, 8080]);
});

test("worktree spaces sit under their checkout and share its repo", () => {
  assert.deepEqual(world.spaceParents, { "demo-sp-412": "demo-sp-storefront", "demo-sp-398": "demo-sp-storefront" });
  assert.equal(world.spaceRepos["demo-sp-412"], world.spaceRepos["demo-sp-storefront"]);
  assert.notEqual(world.spaceRepos["demo-sp-design"], world.spaceRepos["demo-sp-storefront"]);
});

test("a space and a tab show their loudest agent; ages are relative to now", () => {
  const storefront = world.spaces.find((s) => s.id === "demo-sp-storefront");
  assert.equal(storefront?.status, "blocked");
  assert.equal(storefront?.tabs.find((t) => t.id === "demo-tab-lead")?.status, "done");
  assert.equal(storefront?.tabs.find((t) => t.id === "demo-tab-dev")?.status, null);
  assert.equal(world.agents.find((a) => a.address === "demo-t21")?.since, NOW - 12 * 60_000);
});

test("Herdr's own program wins over the fallback", () => {
  const own = { key: "claude", name: "Claude", icon: "icons/own.svg", tint: true, tile: null, color: null, shell: false, agent: true };
  const w = getDemoWorld({ now: NOW, programOf: (key) => (key === "claude" ? own : null) });
  assert.equal(w.agents[0].program, own);
  assert.equal(w.panes.find((p) => p.program.key === "pnpm")?.program.icon, "icons/pnpm.svg");
});

test("the lead model reads the demo lead and its team", () => {
  const model = getLeadModel({ agents: world.agents.map((a) => ({ address: a.address, space: a.space, title: a.title })), terminals: world.terminals });
  assert.deepEqual(model.leads.map((l) => [l.address, l.followers]), [["demo-t11", ["demo-t12", "demo-t13"]]]);
});

test("git answers for demo folders: a worktree is linked to its checkout's repo, anything else is no repo", () => {
  const checkout = getDemoGit({ cwd: "/demo/orbit-labs/storefront", on: null });
  assert.deepEqual(checkout, { name: "storefront", branch: "main", ahead: 0, behind: 3, repo: JSON.stringify([null, "/demo/orbit-labs/storefront/.git"]), linked: false });
  const worktree = getDemoGit({ cwd: "/demo/orbit-labs/storefront/.worktrees/web-412-keep-promo-code", on: null });
  assert.equal(worktree?.repo, checkout?.repo);
  assert.equal(worktree?.linked, true);
  assert.equal(worktree?.branch, "web-412-keep-promo-code");
  assert.equal(getDemoGit({ cwd: "/srv/orbit-labs/api", on: "build-box" })?.repo, JSON.stringify(["build-box", "/srv/orbit-labs/api/.git"]));
  assert.equal(getDemoGit({ cwd: "/srv/orbit-labs/api", on: null }), null);
  assert.equal(getDemoGit({ cwd: "/Users/someone/real", on: null }), null);
});

test("New agent's demo settings, repos and skills are made up and every recent repo is listed", () => {
  for (const repo of world.newAgentFile.recentRepos) assert.ok(world.repos.includes(repo), repo);
  assert.ok(world.skills.length > 0);
  assert.equal(world.packages[0].dir, "/demo/orbit-labs/storefront");
});

test("the demo's custom view sorts agents into nested sections that exist", async () => {
  const { readAgentViews } = await import("../gh44-omnia/mods/gh44-agents/views.js");
  const [view] = readAgentViews({ views: world.views });
  assert.equal(view.name, "Sprint 42");
  assert.equal(view.sections.find((s) => s.id === "s-reviews")?.parentId, "s-checkout");
  const ids = new Set(view.sections.map((s) => s.id));
  const sorted = world.terminals.filter((t) => t.labels[`omnia.section.${view.id}`]);
  assert.ok(sorted.length >= 5);
  for (const t of sorted) assert.ok(ids.has(t.labels[`omnia.section.${view.id}`]), t.address);
});

test("Recently closed reads the demo's closed agents: a lead with its agent, newest first", async () => {
  const { getClosedModel } = await import("../gh44-omnia/mods/gh44-agents/closed.js");
  const model = getClosedModel({ terminals: [...world.terminals, ...world.closedTerminals], now: NOW, hidden: [] });
  assert.deepEqual(model.agents.map((a) => a.name), ["WEB-405 free shipping bar", "WEB-401 gift card balance", "Balance API client", "Fix the flaky checkout e2e"]);
  assert.deepEqual(model.leads.map((l) => [l.address, l.followers]), [["demo-c2", ["demo-c3"]]]);
  assert.equal(model.agents[0].spaceName, "storefront");
});
