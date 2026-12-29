// Render-check scenes of the GitHub panel tab, spread into parts/scenes.js: the demo's list, its
// menus and filters, and the states the demo data never reaches, as a change to the view it reads.
// At the panel's least width: desk-shot.sh --do 'layout.resize {"id":"right","px":280}' github-many
import { DEMO_GITHUB_REPOS, DEMO_SAVED_SETS, DEMO_TEAMS } from "../model/githubDemo.js";
import { getStoreDefault } from "../store.js";
import { isDemo } from "../io/live.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("../model/githubFilters.js").GithubField} GithubField */
// menu, field: open this one; a row's ▾ of the row at stop. isNaming: its set's name field, with the keyboard. stop: the row with the keyboard's ring. hovered: the row drawn as under the pointer. hasKeyboard: the panel has it, on nothing yet. dragged: a section held over a stop, part of the way down it. change: the view to draw.
/** @typedef {{ menu?: "repo" | "scope" | "filters" | "chip" | "row", field?: GithubField, isNaming?: boolean, stop?: (stops: import("../model/githubPanel.js").GithubStop[]) => string | null, hovered?: number, hasKeyboard?: boolean, dragged?: { id: import("../model/githubList.js").GithubGroupId, over: string, part: number }, change?: (view: GithubView) => GithubView }} SceneAsk */

const [STOREFRONT] = DEMO_GITHUB_REPOS.map((r) => r.repo);
const PANEL_PX = 360;
const MANY = 100;
// A saved set of a search text alone.
const TEXT_SET = { id: "demo-cart", name: "Cart work", filters: { scope: "all", text: "cart" } };
const STORES = ["githubRepo", "githubRepoDemo", "githubSeenDemo", "githubFilters", "githubText", "githubFold", "githubOrder", "githubSkillsDemo", "githubSetsDemo"];

/** @type {(SceneAsk & { at: number }) | null} */
let scene = null;
let count = 0;

// Module scope is shared by every copy: the tab row sets the scene, the panel's copy draws it.
/** @param {SceneAsk | null} ask */
export const setGithubScene = (ask) => {
  count += 1;
  scene = { ...ask, at: count };
};
export const readGithubScene = () => (scene && isDemo() ? scene : null);

/** @param {Partial<GithubView>} patch @returns {(view: GithubView) => GithubView} */
const withPatch = (patch) => (view) => ({ ...view, groups: [], ...patch });

// The filters' options not all there: of each list only what is picked.
/** @param {import("../model/githubMenus.js").OptionsStatus} optionsStatus @returns {(view: GithubView) => GithubView} */
const withOptions = (optionsStatus) => (view) => ({
  ...view, filterDefs: view.filterDefs.map((def) => (def.isMulti ? { ...def, optionsStatus, options: def.options.filter((o) => view.filters[def.field].includes(o.value)) } : def)),
});

// The demo's PRs again and again, every third with a title too long for its row.
/** @param {GithubView} view @returns {GithubView} */
const withManyRows = (view) => {
  const all = view.groups.flatMap((g) => g.rows);
  const rows = Array.from({ length: MANY }, (_, i) => {
    const row = all[i % all.length];
    return { ...row, id: `${row.id}-${i}`, title: i % 3 === 0 ? `${row.title}, and keep the old way for every shop that has not moved yet` : row.title };
  });
  return {
    ...view, shownCount: MANY, total: 240, hasMore: true,
    groups: view.groups.map((g) => {
      const own = rows.filter((r) => r.group === g.id);
      return { ...g, isFolded: false, count: own.length, rows: own };
    }),
  };
};

/** @param {(tools: SceneTools) => void} base the demo's three Desk tabs @returns {Record<string, (tools: SceneTools) => void>} */
export const getGithubScenes = (base) => {
  /** @param {SceneAsk & { stores?: Record<string, unknown> }} [ask] @returns {(tools: SceneTools) => void} */
  const open = ({ stores = {}, ...ask } = {}) => (tools) => {
    base(tools);
    setGithubScene(ask);
    for (const name of STORES) tools.writeStore({ name, value: stores[name] ?? getStoreDefault(name) });
    tools.writeStore({ name: "panel", value: "github" });
    tools.run("layout.resize", { id: "right", px: PANEL_PX });
  };
  /** @param {Record<string, unknown>} filters */
  const filtered = (filters) => ({ githubFilters: { [STOREFRONT]: filters } });
  const team = filtered({ scope: "review", teams: [DEMO_TEAMS[0].value], labels: ["ready-for-review"] });
  /** @type {Record<string, (tools: SceneTools) => void>} */
  const scenes = {
    "github-list": open({ stop: (stops) => stops[2]?.key ?? null }),
    // Rest, hover and focus beside the sidebar's rows.
    "github-rows": open({ stop: (stops) => stops[2]?.key ?? null, hovered: 3 }),
    "github-row-menu": open({ menu: "row", stop: (stops) => stops[2]?.key ?? null }),
    "github-filters": open({ menu: "filters", field: "labels", stores: filtered({ labels: ["cart", "checkout"], checks: ["failing"] }) }),
    "github-naming": open({ menu: "filters", isNaming: true, stores: { githubText: { repo: STOREFRONT, text: "cart" } } }),
    "github-scope": open({ menu: "scope", stores: { ...team, githubSetsDemo: { [STOREFRONT]: [...DEMO_SAVED_SETS[STOREFRONT], TEXT_SET] } } }),
    "github-repo": open({ menu: "repo" }),
    "github-chip": open({ menu: "chip", field: "checks", stores: filtered({ checks: ["passing"], authors: ["mara-k", "theo-r"] }) }),
    "github-labels": open({ menu: "chip", field: "labels", stores: team }),
    "github-options-loading": open({ menu: "chip", field: "teams", stores: team, change: withOptions("loading") }),
    "github-options-failed": open({ menu: "filters", field: "teams", stores: team, change: withOptions("error") }),
    "github-search": open({ stores: { githubText: { repo: STOREFRONT, text: "checkout the" } } }),
    "github-query": open({ hasKeyboard: true, stores: { githubText: { repo: STOREFRONT, text: `is:open label:"ready for review" -label:bug author:ines-m foo:bar cart` } } }),
    "github-nomatch": open({ stores: { githubText: { repo: STOREFRONT, text: "nothing like this" } } }),
    "github-empty": open({ change: withPatch({ status: "empty" }) }),
    "github-loading": open({ change: withPatch({ status: "loading" }) }),
    "github-error": open({ change: withPatch({ status: "notConnected", reason: "auth" }) }),
    "github-failed": open({ change: withPatch({ status: "error", reason: "failed", message: "HTTP 502: Bad Gateway (https://api.github.com/graphql)" }) }),
    "github-stale": open({ change: (view) => ({ ...view, isRefreshing: true, refreshError: { reason: "failed", message: "HTTP 502: Bad Gateway" } }) }),
    "github-refreshing": open({ change: (view) => ({ ...view, isRefreshing: true, isUserRefresh: true }) }),
    "github-section-drag": open({ dragged: { id: "team", over: "group:needs", part: 0.2 } }),
    "github-section-focus": open({ stop: (stops) => stops.find((s) => s.key === "group:team")?.key ?? null }),
    "github-many": open({ change: withManyRows }),
    "github-chips": open({ hasKeyboard: true, stores: { ...filtered({ authors: ["mara-k", "theo-r"], labels: ["checkout", "cart", "bug"], teams: [DEMO_TEAMS[0].value], sort: "small" }), githubText: { repo: STOREFRONT, text: "cart" } } }),
  };
  return Object.fromEntries(Object.entries(scenes).flatMap(([name, run]) => [[name, run], [`${name}-light`, run]]));
};
