import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getStartPlan, getQuickName, readNameReply, getNameArgs, readSpaceRepo, getRepoGroups, getDefaultRepo,
  getWorkLinkReason, getSuggestedBranch, getOpensLabel, getCheckoutOptions, getDefaultCheckout, keepCheckout, getChildArgs, getWorkPromptArgs, getLeadMenu, AGENT_TYPE, getPrRepo, getPrRepoSwitch,
  readWorktreeList, toWorktreeValue, readWorktreeValue, LEAD_CHECKOUT, MAIN_CHECKOUT, NEW_WORKTREE, getRepoMenu, getRepoFolder, getSeedRecent, shortenHome, readNewAgentSettings, changeNewAgentSettings,
  AUTO_REPO, DEFAULT_NAME, RECENT_MAX, RECENT_STARTS_MAX, getRecentStartKey, isWebUrl, getPopupAt, getMenuStep, getTabStep, POPUP_GAP, POPUP_MARGIN, getMenuHeight,
} from "../gh44-omnia/mods/gh44-agents/newAgent.js";

/** @type {import("../gh44-omnia/mods/gh44-agents/newAgent.js").SpaceRepo[]} */
const SPACE_REPOS = [
  { space: "wt", repo: "web", main: "/c/web", isWorktree: true },
  { space: "web", repo: "web", main: "/c/web", isWorktree: false },
  { space: "api", repo: "api", main: "/c/api", isWorktree: false },
];

test("on another machine: a new space there, or a tab in its picked open space", () => {
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", machine: "vps" }), { kind: "machine", machine: "vps" });
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", machine: "vps", machineSpace: "vps/sp1" }), { kind: "tab", space: "vps/sp1" });
});

test("Recent starts: newest first, one per place, capped; a start here uses its repo; × and Clear forget", () => {
  /** @param {Partial<import("../gh44-omnia/mods/gh44-agents/newAgent.js").RecentStart>} start */
  const at = (start) => ({ machine: null, repo: "", space: null, label: null, checkout: /** @type {const} */ ("main"), type: /** @type {const} */ ("agent"), ...start });
  let text = changeNewAgentSettings({ text: null, change: { kind: "useStart", start: at({ repo: "web", checkout: "worktree" }) } });
  text = changeNewAgentSettings({ text, change: { kind: "useStart", start: at({ machine: "vps", space: "vps/sp1", label: "api" }) } });
  text = changeNewAgentSettings({ text, change: { kind: "useStart", start: at({ machine: "vps" }) } });
  text = changeNewAgentSettings({ text, change: { kind: "useStart", start: at({ repo: "docs", type: "lead" }) } });
  text = changeNewAgentSettings({ text, change: { kind: "useStart", start: at({ repo: "web" }) } });
  const settings = readNewAgentSettings(text);
  assert.deepEqual(settings.recentStarts.map(getRecentStartKey), ["web", "docs", "vps/", "vps/sp1"]);
  assert.equal(settings.recentStarts[0].checkout, "main");
  // Only this computer's starts are recent repos.
  assert.deepEqual(settings.recent, ["web", "docs"]);
  text = changeNewAgentSettings({ text, change: { kind: "useStart", start: at({ repo: "api" }) } });
  assert.equal(readNewAgentSettings(text).recentStarts.length, RECENT_STARTS_MAX);
  // Auto, or no repo here, is no recent start.
  assert.equal(changeNewAgentSettings({ text, change: { kind: "useStart", start: at({ repo: AUTO_REPO }) } }), text);
  text = changeNewAgentSettings({ text, change: { kind: "removeStart", key: "docs" } });
  assert.deepEqual(readNewAgentSettings(text).recentStarts.map(getRecentStartKey), ["api", "web", "vps/"]);
  text = changeNewAgentSettings({ text, change: { kind: "clearRecent" } });
  assert.deepEqual(readNewAgentSettings(text).recentStarts, []);
  assert.deepEqual(readNewAgentSettings(text).recent, []);
  // A broken entry is dropped on read.
  assert.deepEqual(readNewAgentSettings(JSON.stringify({ recentStarts: [{ repo: 3 }, at({ repo: "web", type: "boss" })] })).recentStarts, []);
});

const NEW = /** @type {const} */ ({ kind: "new", branch: null });

test("main checkout: a tab in an open space of the repo's main checkout, the box's own first", () => {
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", spaceRepos: SPACE_REPOS, ownSpace: "api" }), { kind: "tab", space: "web" });
  const own = [{ space: "web2", repo: "web", main: "/c/web", isWorktree: false }, ...SPACE_REPOS];
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", spaceRepos: own, ownSpace: "web" }), { kind: "tab", space: "web" });
  // A worktree's space is not the main checkout.
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", spaceRepos: SPACE_REPOS, ownSpace: "wt" }), { kind: "tab", space: "web" });
});

test("main checkout and no open space of the repo: a new space in its main checkout", () => {
  const plan = getStartPlan({ task: "fix it", repo: "docs", spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan, { kind: "work", what: "New work", how: "docs, its main checkout", args: ["--repo", "docs", "--no-worktree"] });
  assert.deepEqual(getStartPlan({ task: "explore caching", spaceRepos: SPACE_REPOS }), {
    kind: "work", what: "New work", how: "Claude picks the repo, its main checkout", args: ["--repo", "auto", "--no-worktree"],
  });
});

test("new worktree on the shown repo: an open space's main checkout as the folder", () => {
  const plan = getStartPlan({ task: "fix it", repo: "web", checkout: NEW, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan, { kind: "work", what: "New work", how: "web, new worktree", args: ["--repo", "/c/web"] });
});

test("a ticket starts in the shown repo, on the ticket's branch; Claude picks only on Auto", () => {
  assert.deepEqual(getStartPlan({ task: "WEB-5091", repo: "web", checkout: NEW, spaceRepos: SPACE_REPOS }),
    { kind: "work", what: "Ticket WEB-5091", how: "web, new worktree", args: ["--repo", "/c/web", "--branch", "WEB-5091"] });
  assert.deepEqual(getStartPlan({ task: "WEB-5091", checkout: NEW }),
    { kind: "work", what: "Ticket WEB-5091", how: "repo from the ticket, new worktree", args: ["--repo", "auto", "--branch", "WEB-5091", "--linear", "WEB-5091"] });
});

test("a typed branch names the new worktree", () => {
  const plan = getStartPlan({ task: "WEB-5091 fix", repo: "api", checkout: { kind: "new", branch: "web-5091-fix" }, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan.kind === "work" && plan.args, ["--repo", "/c/api", "--branch", "web-5091-fix"]);
});

test("an existing worktree: a tab in its open space, else omnia-work on its branch (which reuses it)", () => {
  assert.deepEqual(getStartPlan({ task: "fix it", repo: "web", checkout: { kind: "existing", branch: "feat", space: "wt" }, spaceRepos: SPACE_REPOS }), { kind: "tab", space: "wt" });
  const plan = getStartPlan({ task: "fix it", repo: "web", checkout: { kind: "existing", branch: "feat", space: null }, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan, { kind: "work", what: "New work", how: "web, worktree feat", args: ["--repo", "/c/web", "--branch", "feat"] });
});

test("words next to a Linear link: Claude picks the repo from both", () => {
  const task = "https://linear.app/orbit/issue/web-12/x fix the checkout button";
  const plan = getStartPlan({ task, checkout: NEW });
  assert.equal(plan.kind === "work" && plan.how, "Claude picks the repo, new worktree");
  assert.deepEqual(plan.kind === "work" && plan.args, ["--repo", "auto", "--branch", "WEB-12", "--linear", "WEB-12", "--extra"]);
});

test("a PR link: its PR in its own repo; from another repo a plain new worktree; on Auto the PR's own", () => {
  const own = getStartPlan({ task: "review https://github.com/acme/web/pull/1207", repo: "web", checkout: NEW, spaceRepos: SPACE_REPOS });
  assert.deepEqual(own.kind === "work" && own.args, ["--repo", "/c/web", "--pr", "1207"]);
  // The box switches to web first; kept on api, it never asks api for web's PR.
  const picked = getStartPlan({ task: "review https://github.com/acme/web/pull/1207", repo: "api", checkout: NEW, spaceRepos: SPACE_REPOS });
  assert.deepEqual(picked.kind === "work" && picked.args, ["--repo", "/c/api"]);
  const auto = getStartPlan({ task: "review https://github.com/acme/web/pull/1207", checkout: NEW, spaceRepos: SPACE_REPOS });
  assert.deepEqual(auto.kind === "work" && auto.args, ["--repo", "/c/web", "--pr", "1207"]);
});

test("a lead: a tab in the repo's space, on Auto the box's own; a new worktree too", () => {
  assert.deepEqual(getStartPlan({ task: "plan it", isLead: true, ownSpace: "api", spaceRepos: SPACE_REPOS }), { kind: "tab", space: "api" });
  assert.deepEqual(getStartPlan({ task: "plan it", repo: "web", isLead: true, ownSpace: "api", spaceRepos: SPACE_REPOS }), { kind: "tab", space: "web" });
  const plan = getStartPlan({ task: "WEB-1 plan it", repo: "web", isLead: true, checkout: NEW, spaceRepos: SPACE_REPOS });
  assert.deepEqual(plan.kind === "work" && plan.args, ["--repo", "/c/web", "--branch", "WEB-1"]);
});

test("a repo's worktrees from git worktree list: no main checkout, bare or detached ones", () => {
  const porcelain = [
    "worktree /c/web", "HEAD a1", "branch refs/heads/main", "",
    "worktree /w/web/feat", "HEAD b2", "branch refs/heads/feat/x", "",
    "worktree /w/web/detached", "HEAD c3", "detached", "",
  ].join("\n");
  assert.deepEqual(readWorktreeList(porcelain), [{ folder: "/w/web/feat", branch: "feat/x" }]);
  assert.deepEqual(readWorktreeList(""), []);
});

test("the checkout picker: the lead's only beside a lead in the repo, its worktrees (● open), a new one", () => {
  const worktrees = [{ folder: "/w/a", branch: "a" }, { folder: "/w/b", branch: "b" }];
  const values = (/** @type {{ value: string }[]} */ options) => options.map((o) => o.value);
  assert.deepEqual(getCheckoutOptions({ repo: "web", leadRepo: "web", worktrees, openFolders: ["/w/b"] }), [
    { value: LEAD_CHECKOUT, label: "Lead's checkout" }, { value: MAIN_CHECKOUT, label: "Main checkout" },
    { value: toWorktreeValue("/w/a"), label: "a" }, { value: toWorktreeValue("/w/b"), label: "b ●" }, { value: NEW_WORKTREE, label: "+ new worktree…" },
  ]);
  assert.deepEqual(values(getCheckoutOptions({ repo: "web", leadRepo: "api", worktrees })), [MAIN_CHECKOUT, "wt:/w/a", "wt:/w/b", NEW_WORKTREE]);
  assert.deepEqual(values(getCheckoutOptions({ repo: "web" })), [MAIN_CHECKOUT, NEW_WORKTREE]);
  assert.deepEqual(values(getCheckoutOptions({ repo: "auto", leadRepo: "api", worktrees })), [LEAD_CHECKOUT, NEW_WORKTREE]);
  assert.equal(readWorktreeValue(toWorktreeValue("/w/a")), "/w/a");
  assert.equal(readWorktreeValue(MAIN_CHECKOUT), null);
});

test("the checkout's default: the lead's beside a lead in the repo, else a new worktree for a ticket or PR, else main", () => {
  assert.equal(getDefaultCheckout({ repo: "web", leadRepo: "web", hasWorkLink: true }), LEAD_CHECKOUT);
  assert.equal(getDefaultCheckout({ repo: "web", leadRepo: "api", hasWorkLink: true }), NEW_WORKTREE);
  assert.equal(getDefaultCheckout({ repo: "web", leadRepo: "api" }), MAIN_CHECKOUT);
  assert.equal(getDefaultCheckout({ repo: "web", hasWorkLink: true }), NEW_WORKTREE);
  assert.equal(getDefaultCheckout({ repo: "web" }), MAIN_CHECKOUT);
  const options = [{ value: MAIN_CHECKOUT }, { value: NEW_WORKTREE }];
  assert.equal(keepCheckout({ value: NEW_WORKTREE, options, fallback: MAIN_CHECKOUT }), NEW_WORKTREE);
  assert.equal(keepCheckout({ value: LEAD_CHECKOUT, options, fallback: MAIN_CHECKOUT }), MAIN_CHECKOUT);
  assert.equal(keepCheckout({ value: null, options, fallback: NEW_WORKTREE }), NEW_WORKTREE);
});

test("a lead's child: the lead's folder, another repo's main checkout or worktree, or a new worktree", () => {
  assert.deepEqual(getChildArgs({ checkout: LEAD_CHECKOUT, repo: "web" }), []);
  assert.deepEqual(getChildArgs({ checkout: MAIN_CHECKOUT, repo: "api", mainFolder: "/c/api" }), ["--folder", "/c/api"]);
  assert.deepEqual(getChildArgs({ checkout: toWorktreeValue("/w/api/x"), repo: "api", mainFolder: "/c/api" }), ["--folder", "/w/api/x"]);
  assert.deepEqual(getChildArgs({ checkout: NEW_WORKTREE, repo: "api", mainFolder: "/c/api", branch: "web-1" }), ["--worktree", "/c/api", "web-1"]);
  assert.deepEqual(getChildArgs({ checkout: NEW_WORKTREE, repo: "api", branch: "web-1" }), ["--worktree", "api", "web-1"]);
  assert.equal(getChildArgs({ checkout: NEW_WORKTREE, repo: "api", mainFolder: "/c/api" }), null);
  assert.equal(getChildArgs({ checkout: MAIN_CHECKOUT, repo: "api" }), null);
});

test("the type menu: Agent, Lead, then the repo's leads first and the others with their repo tag; a search filters", () => {
  const leads = [{ address: "t1", name: "Web lead", repo: "web" }, { address: "t2", name: "Api lead", repo: "api" }];
  const under = (/** @type {{ address: string, name: string, repo: string }} */ lead, hasRepoTag) => ({ kind: "under", value: lead.address, lead, hasRepoTag });
  const [web, api] = leads;
  assert.deepEqual(getLeadMenu({ repo: "web", leads }), {
    items: [{ kind: "agent", value: AGENT_TYPE.agent }, { kind: "lead", value: AGENT_TYPE.lead }, under(web, false), under(api, true)],
    leadCount: 2,
  });
  // On Auto every lead shows its repo; in a repo with no lead of its own, the others come in order.
  assert.deepEqual(getLeadMenu({ repo: "auto", leads }).items.slice(2), [under(web, true), under(api, true)]);
  assert.deepEqual(getLeadMenu({ repo: "api", leads }).items.slice(2), [under(api, false), under(web, true)]);
  assert.deepEqual(getLeadMenu({ repo: "web", leads: [] }), { items: [{ kind: "agent", value: AGENT_TYPE.agent }, { kind: "lead", value: AGENT_TYPE.lead }], leadCount: 0 });
  // A search matches a type's title, a lead's name or its repo; leadCount still counts them all.
  assert.deepEqual(getLeadMenu({ repo: "web", leads, query: " API " }), { items: [under(api, true)], leadCount: 2 });
  assert.deepEqual(getLeadMenu({ repo: "web", leads, query: "lead" }).items.map((i) => i.value), [AGENT_TYPE.lead, "t1", "t2"]);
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
});

test("the box's repo: the focused space's, else the last used one, else Auto", () => {
  assert.deepEqual(getDefaultRepo({ space: "wt", spaceRepos: SPACE_REPOS, recent: ["api"] }), { repo: "web", why: "focused space" });
  assert.deepEqual(getDefaultRepo({ space: "scratch", spaceRepos: SPACE_REPOS, recent: ["api", "web"] }), { repo: "api", why: "last used" });
  assert.deepEqual(getDefaultRepo({ space: null, spaceRepos: SPACE_REPOS }), { repo: AUTO_REPO, why: null });
});

test("the quick name: first words without links or skills, a lone ticket's ID, a PR's number", () => {
  assert.equal(getQuickName("/gh44-debug the checkout button fails on submit"), "The checkout button fails");
  assert.equal(getQuickName("Herdr UI, auto-run and sandbox"), "Herdr UI");
  assert.equal(getQuickName("fix login for the"), "Fix login");
  assert.equal(getQuickName("WEB-5091"), "WEB-5091");
  assert.equal(getQuickName("https://linear.app/orbit/issue/web-12/x"), "WEB-12");
  assert.equal(getQuickName("https://github.com/acme/web/pull/41"), "PR #41");
  assert.equal(getQuickName("WEB-5091 hidden form leader"), "Hidden form leader");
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

test("why a worktree: a ticket in the task or an attached PR, nothing for plain words", () => {
  assert.equal(getWorkLinkReason("fix WEB-5022 now"), "WEB-5022 in the task");
  // A PR alone stays in the main checkout: most reviews run there.
  assert.equal(getWorkLinkReason("/gh44-code-review https://github.com/acme/web/pull/7"), null);
  assert.equal(getWorkLinkReason("WEB-1 https://github.com/acme/web/pull/7"), "WEB-1 in the task");
  assert.equal(getWorkLinkReason("how does caching work?"), null);
});

test("a new worktree's suggested branch: the row's, a ticket's (lowercased beside a lead), none for a PR or plain words", () => {
  assert.equal(getSuggestedBranch({ task: "WEB-1", rowBranch: "web-1-fix" }), "web-1-fix");
  assert.equal(getSuggestedBranch({ task: "fix WEB-5022" }), "WEB-5022");
  assert.equal(getSuggestedBranch({ task: "/gh44-implement WEB-4890", isUnderLead: true }), "web-4890");
  assert.equal(getSuggestedBranch({ task: "https://github.com/acme/web/pull/7" }), null);
  assert.equal(getSuggestedBranch({ task: "plain words" }), null);
});

test("where it opens, as the destination line says it", () => {
  assert.equal(getOpensLabel({ kind: "tab", spaceName: "web" }), "new tab in web");
  assert.equal(getOpensLabel({ kind: "work" }), "new space");
  assert.equal(getOpensLabel({ kind: "child", leadName: "Checkout revamp" }), "pane beside Checkout revamp");
  assert.equal(getOpensLabel({ kind: "row", spaceName: "web", isWorktree: true }), "new space");
  assert.equal(getOpensLabel({ kind: "row", spaceName: "web" }), "new tab in web");
  assert.equal(getOpensLabel({ kind: "machine", machineName: "vps" }), "new space on vps");
});

test("New agent settings: recent repos newest first and capped, pins and folded folders toggle, other keys kept", () => {
  assert.deepEqual(readNewAgentSettings(null), { reposFolder: null, recent: [], hasRecent: false, pinned: [], collapsed: [], recentTokens: {}, recentStarts: [] });
  assert.deepEqual(readNewAgentSettings("not json").recent, []);
  let text = JSON.stringify({ reposFolder: "~/Programming" });
  for (const repo of ["a", "b", "c", "d", "e", "f", "b"]) text = changeNewAgentSettings({ text, change: { kind: "useRepo", repo } });
  assert.deepEqual(readNewAgentSettings(text).recent, ["b", "f", "e", "d", "c"]);
  assert.equal(readNewAgentSettings(text).recent.length, RECENT_MAX);
  assert.equal(readNewAgentSettings(text).reposFolder, "~/Programming");
  assert.deepEqual(readNewAgentSettings(changeNewAgentSettings({ text, change: { kind: "useRepo", repo: AUTO_REPO } })).recent, ["b", "f", "e", "d", "c"]);
  assert.deepEqual(readNewAgentSettings(changeNewAgentSettings({ text, change: { kind: "clearRecent" } })).recent, []);
  text = changeNewAgentSettings({ text, change: { kind: "togglePin", repo: "web" } });
  assert.deepEqual(readNewAgentSettings(text).pinned, ["web"]);
  assert.deepEqual(readNewAgentSettings(changeNewAgentSettings({ text, change: { kind: "togglePin", repo: "web" } })).pinned, []);
  text = changeNewAgentSettings({ text, change: { kind: "toggleFolder", folder: "Work" } });
  assert.deepEqual(readNewAgentSettings(text).collapsed, ["Work"]);
});

test("Recent seeds once from the open spaces, the last active first; a Start records its repo; a cleared list stays empty", () => {
  const spaceRepos = [
    { space: "s1", repo: "web", main: "/c/web", isWorktree: false },
    { space: "s2", repo: "api", main: "/c/api", isWorktree: false },
    { space: "s3", repo: "web", main: "/c/web", isWorktree: true },
    { space: "s4", repo: "docs", main: "/c/docs", isWorktree: false },
  ];
  const agents = [{ space: "s1", since: 100 }, { space: "s2", since: 300 }, { space: "s3", since: 500 }, { space: "s2", since: null }];
  assert.deepEqual(getSeedRecent({ spaceRepos, agents }), ["web", "api", "docs"]);
  assert.deepEqual(getSeedRecent({ spaceRepos, agents: [] }), ["web", "api", "docs"]);
  let text = JSON.stringify({ pinnedRepos: ["web"], collapsedFolders: [] });
  text = changeNewAgentSettings({ text, change: { kind: "seedRecent", repos: ["api", "web"] } });
  assert.deepEqual(readNewAgentSettings(text), {
    reposFolder: null, recent: ["api", "web"], hasRecent: true, pinned: ["web"], collapsed: [], recentTokens: {},
    recentStarts: [{ machine: null, repo: "api", space: null, label: null, checkout: "main", type: "agent" }, { machine: null, repo: "web", space: null, label: null, checkout: "main", type: "agent" }],
  });
  assert.deepEqual(readNewAgentSettings(changeNewAgentSettings({ text, change: { kind: "seedRecent", repos: ["docs"] } })).recent, ["api", "web"]);
  assert.deepEqual(readNewAgentSettings(changeNewAgentSettings({ text: null, change: { kind: "useRepo", repo: "docs" } })).recent, ["docs"]);
  text = changeNewAgentSettings({ text, change: { kind: "useRepo", repo: "docs" } });
  assert.deepEqual(readNewAgentSettings(text).recent, ["docs", "api", "web"]);
  text = changeNewAgentSettings({ text, change: { kind: "clearRecent" } });
  assert.deepEqual(readNewAgentSettings(changeNewAgentSettings({ text, change: { kind: "seedRecent", repos: ["api"] } })).recent, []);
});

test("the repo menu: pinned repos first, then folders without them; a folded folder says so", () => {
  const menu = getRepoMenu({ listed: ["web", "docs", "Work/billing"], spaceRepos: [], pinned: ["billing", "gone"], collapsed: ["Repos folder"] });
  assert.deepEqual(menu, [
    { title: "Pinned", repos: ["billing"], isFolder: false, isCollapsed: false },
    { title: "Repos folder", repos: ["docs", "web"], isFolder: true, isCollapsed: true },
  ]);
});

test("a repo's main checkout: an open space's, else in the repos folder with ~ expanded", () => {
  const params = { spaceRepos: SPACE_REPOS, listed: ["Work/billing"], reposFolder: "~/Programming", userHome: "/Users/me" };
  assert.equal(getRepoFolder({ repo: "web", ...params }), "/c/web");
  assert.equal(getRepoFolder({ repo: "billing", ...params }), "/Users/me/Programming/Work/billing");
  assert.equal(getRepoFolder({ repo: "nope", ...params }), null);
  assert.equal(shortenHome({ path: "/Users/me/Programming/web", userHome: "/Users/me" }), "~/Programming/web");
  assert.equal(shortenHome({ path: "/c/web", userHome: "/Users/me" }), "/c/web");
});

test("isNewAgentOpen: a box is open while its beat is fresh", async () => {
  const { isNewAgentOpen, NEW_AGENT_BEAT_MS } = await import("../gh44-omnia/mods/gh44-agents/newAgent.js");
  assert.equal(isNewAgentOpen({ state: { overlay: "o1", alive: 1000 }, now: 1000 + NEW_AGENT_BEAT_MS }), true);
  assert.equal(isNewAgentOpen({ state: { overlay: "o1", alive: 1000 }, now: 1000 + NEW_AGENT_BEAT_MS * 3 }), false);
  assert.equal(isNewAgentOpen({ state: null, now: 1000 }), false);
  assert.equal(isNewAgentOpen({ state: { overlay: "o1" }, now: 1000 }), false);
});

test("getPopupAt: under the part, left-aligned; flipped above when only that fits; kept in the window", () => {
  const viewport = { width: 1200, height: 800 };
  const chip = { left: 400, top: 300, width: 80, height: 26 };
  assert.deepEqual(getPopupAt({ anchor: chip, width: 300, height: 260, viewport }), { x: 400, y: 300 + 26 + POPUP_GAP });
  const low = { ...chip, top: 650 };
  assert.deepEqual(getPopupAt({ anchor: low, width: 300, height: 260, viewport }), { x: 400, y: 650 - POPUP_GAP - 260 });
  // Fits neither side: the roomier one, inside the window.
  const mid = { ...chip, top: 380 };
  assert.deepEqual(getPopupAt({ anchor: mid, width: 300, height: 600, viewport }), { x: 400, y: 800 - 600 - POPUP_MARGIN });
  // Near the right edge: moved left so it stays on screen.
  assert.equal(getPopupAt({ anchor: { ...chip, left: 1100 }, width: 300, height: 200, viewport }).x, 1200 - 300 - POPUP_MARGIN);
  // No window size: simply under the part. No part: centred.
  assert.deepEqual(getPopupAt({ anchor: chip, width: 300, height: 260, viewport: null }), { x: 400, y: 331 });
  assert.deepEqual(getPopupAt({ anchor: null, width: 300, height: 200, viewport }), { x: 450, y: 300 });
});

test("getMenuStep and getTabStep wrap at both ends and start from no row", () => {
  assert.equal(getMenuStep({ index: 0, step: 1, count: 3 }), 1);
  assert.equal(getMenuStep({ index: 2, step: 1, count: 3 }), 0);
  assert.equal(getMenuStep({ index: 0, step: -1, count: 3 }), 2);
  assert.equal(getMenuStep({ index: -1, step: 1, count: 3 }), 0);
  assert.equal(getMenuStep({ index: -1, step: -1, count: 3 }), 2);
  assert.equal(getMenuStep({ index: 5, step: 1, count: 3 }), 0);
  assert.equal(getMenuStep({ index: 0, step: 1, count: 0 }), -1);
  assert.equal(getTabStep({ index: 6, isBack: false, count: 7 }), 0);
  assert.equal(getTabStep({ index: 0, isBack: true, count: 7 }), 6);
  assert.equal(getTabStep({ index: -1, isBack: false, count: 7 }), 0);
});

test("getMenuHeight: frame, padding above and below, search, rows with their gaps; capped at max", () => {
  // Agent 30, Lead 34, line 9, header 28, one lead 34 with its preview 26: 2 + 12 + 30 + 6 + 161 + 4 gaps.
  assert.equal(getMenuHeight({ children: [30, 34, 9, 28, 60], rowGap: 1, max: 440 }), 2 + 12 + 30 + 6 + 161 + 4);
  assert.equal(getMenuHeight({ children: [], max: 440 }), 50);
  assert.equal(getMenuHeight({ children: Array(20).fill(34), rowGap: 1, max: 440 }), 440);
});

test("a PR link from another repo moves the box to the PR's repo, unless that was undone or on Auto", () => {
  const task = "review https://github.com/acme/web/pull/1207";
  assert.equal(getPrRepo(task), "web");
  assert.equal(getPrRepo("fix it"), null);
  assert.equal(getPrRepoSwitch({ task, repo: "api" }), "web");
  assert.equal(getPrRepoSwitch({ task, repo: "web" }), null);
  assert.equal(getPrRepoSwitch({ task, repo: "auto" }), null);
  assert.equal(getPrRepoSwitch({ task, repo: "api", dismissed: "web" }), null);
  assert.equal(getPrRepoSwitch({ task: "fix it", repo: "api" }), null);
});

test("the repo hint says what opened the box: the focused space, a space's menu or a lead's", () => {
  assert.equal(getDefaultRepo({ space: "api", spaceRepos: SPACE_REPOS }).why, "focused space");
  assert.equal(getDefaultRepo({ space: "api", spaceRepos: SPACE_REPOS, trigger: "spaceMenu" }).why, "space menu");
  assert.equal(getDefaultRepo({ space: "api", spaceRepos: SPACE_REPOS, trigger: "lead" }).why, "lead's space");
});

test("a start records its tokens per repo too: the newest first, without repeats, pasted images or skills, capped", () => {
  const PR_URL = "https://github.com/o/web/pull/1";
  const token = (/** @type {string} */ id) => ({ id, text: id.startsWith("pr:") ? PR_URL : id, label: id });
  let text = changeNewAgentSettings({ text: null, change: { kind: "useRepo", repo: "web", tokens: [token("file:a"), token("image:1"), token("skill:gh44-plan"), token("pr:x")] } });
  assert.deepEqual(readNewAgentSettings(text).recent, ["web"]);
  assert.deepEqual(readNewAgentSettings(text).recentTokens, { web: [token("file:a"), token("pr:x")] });
  text = changeNewAgentSettings({ text, change: { kind: "useRepo", repo: "web", tokens: ["b", "c", "d", "e", "pr:x"].map(token) } });
  // A start without tokens keeps the repo's.
  assert.equal(readNewAgentSettings(changeNewAgentSettings({ text, change: { kind: "useRepo", repo: "web" } })).recentTokens.web.length, 5);
  assert.deepEqual(readNewAgentSettings(text).recentTokens.web.map((t) => t.id), ["b", "c", "d", "e", "pr:x"]);
  assert.equal(readNewAgentSettings(changeNewAgentSettings({ text, change: { kind: "useRepo", repo: AUTO_REPO, tokens: [token("z")] } })).recentTokens.auto, undefined);
  // Broken entries are dropped on read.
  assert.deepEqual(readNewAgentSettings(JSON.stringify({ recentTokens: { web: [{ id: 1 }, token("ok")], api: "no" } })).recentTokens, { web: [token("ok")] });
});

test("a link opens only when it is an http(s) URL with a host", () => {
  assert.equal(isWebUrl("https://github.com/o/r/pull/51"), true);
  assert.equal(isWebUrl("http://docs.example.com/a"), true);
  assert.equal(isWebUrl("file:///etc/passwd"), false);
  assert.equal(isWebUrl("/Applications/Calculator.app"), false);
  assert.equal(isWebUrl("javascript:alert(1)"), false);
  assert.equal(isWebUrl("https://a.com/x y"), false);
  assert.equal(isWebUrl("not a url"), false);
});

test("recent link tokens that are not web links are dropped on read; other kinds keep any text", () => {
  const recentTokens = { web: [
    { id: "pr:1", text: "https://github.com/o/web/pull/1" },
    { id: "docs:x", text: "/Applications/Calculator.app" },
    { id: "issue:2", text: "file:///etc/passwd" },
    { id: "file:a", text: "@src/a.js" },
  ] };
  assert.deepEqual(readNewAgentSettings(JSON.stringify({ recentTokens })).recentTokens.web.map((t) => t.id), ["pr:1", "file:a"]);
});

test("omnia-work names a lead's branch from its topic: the brief goes in --prompt", () => {
  const first = "You are a lead now. Never do the work yourself.\n\nYour topic: fix the login redirect";
  assert.deepEqual(getWorkPromptArgs({ first, task: "fix the login redirect" }), ["--prompt", first, "--", "fix the login redirect"]);
});

test("omnia-work gets an agent's task once, pasted images' paths in --prompt, no task bare", () => {
  assert.deepEqual(getWorkPromptArgs({ first: "fix it", task: "fix it" }), ["--", "fix it"]);
  const first = "fix [Image #1: /tmp/omnia-images.x/image-1.png]";
  assert.deepEqual(getWorkPromptArgs({ first, task: "fix [Image #1]" }), ["--prompt", first, "--", "fix [Image #1]"]);
  assert.deepEqual(getWorkPromptArgs({ first: "", task: "" }), ["--"]);
});
