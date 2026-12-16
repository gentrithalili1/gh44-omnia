// The Omnia panel's loaded data and settings: the module-scope cache of PR, ticket and worktree
// lists, the session, the saved filters and settings, and the loading Hub runs every tick
// (PanelDataMethods, taken as Hub's own in main.js).
import { focused, home, layout, notify, panes, setShared, shared, spaces } from "herdr";
import { GITHUB_DEFAULTS, GITHUB_SCOPES, LINEAR_DEFAULTS, buildIssueFilter, buildPullRequestQuery } from "./filters.js";
import { ONCALL_DEFAULTS, ONCALL_FILTERS_STORE } from "./oncall/decisions.js";
import { SAVED_FILTERS_STORE, getFilterSets } from "./saved-filters.js";
import {
  findAgentFor, loadIssues, loadLinearMeta, loadMergedWorktrees, loadOrgTeams, loadPullRequests, loadRepoId, loadRepoLabels, loadRepoName, loadRepoUsers, loadWorktrees,
} from "./data.js";
import { getNewlyBlocked } from "./row-action.js";
import { getRunnableSkills, getSettings, getShownTab, getSkillRole } from "./settings.js";
import { getTicketBranch } from "./worktree-path.js";
import { loadRepoSkills } from "./actions.js";
import { requestAvatars } from "./avatars.js";
import { toMessage } from "./guards.js";
import { getLegacyStore } from "./legacy-stores.js";

// A PR and a ticket from the lists, as the case editor and the agent watch read them.
/**
 * @typedef {import("./settings.js").PullRequestShape & import("./row-action.js").PullRequestFactsShape
 *   & { id: string, number: number, title: string, branch: string, url: string, labels: string[], requestedUsers: string[], failingChecks: string[], authorAvatarUrl?: string | null,
 *   labelColors: Record<string, string>, requestedTeams: { value: string, label: string }[] }} PullRequestItem
 */
/**
 * @typedef {{ id: string, identifier: string, title: string, url: string, state: string, stateType: string, isMyPullRequest: boolean, prUrl: string | null,
 *   branch: string | null, project: string | null, labels: string[], labelColors: Record<string, string>, priority: number, team: string, assignee: string | null }} IssueItem
 */

export const STORE = {
  tab: "omnia.tab",
  // The header tabs' order, changed by dragging a tab.
  tabOrder: "omnia.tabOrder",
  github: "omnia.github.filters",
  linear: "omnia.linear.filters",
  collapsed: "omnia.collapsed",
  // Merged worktree paths whose notice was closed with ✕.
  dismissedMerged: "omnia.dismissedMerged",
  settings: "omnia.settings",
  // The repo picked for the GitHub tab: { value: its folder }, null to show the active space's.
  repoPick: "omnia.repoPick",
};
// GitHub filters are kept per repo ("omnia.github.filters|<repo id>"); Linear's are shared.
const isGithubStore = (store) => store.startsWith(STORE.github);
/** @param {string} store */
export const defaultsFor = (store) => {
  if (store === ONCALL_FILTERS_STORE) return ONCALL_DEFAULTS;
  return isGithubStore(store) ? GITHUB_DEFAULTS : LINEAR_DEFAULTS;
};

const REFRESH_MS = 120_000;
// Other repos' PR lists load in the background at most this often, while the panel is open.
const PREFETCH_MS = REFRESH_MS;
// A failed load or "not a repo" is retried this soon, so a hiccup never sticks.
const ERROR_RETRY_MS = 5_000;
// Opening the panel or switching space/tab refreshes the shown list, at most this often.
const MIN_REVALIDATE_MS = 15_000;
// Typing in the PR search runs the GitHub query once it pauses this long.
const SEARCH_DEBOUNCE_MS = 700;

// Module scope so results survive tab switches and new panel copies:
// key -> { result, at }. A key is a repo + scope, or a Linear filter.
export const cache = new Map();
export const inflight = new Set();
// The cache keeps the most recently written lists only: one per repo, filter and search seen.
const CACHE_LIMIT = 30;
export function cacheSet(key, value) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}
// folder -> repo id (shared git dir) or null; when a null was last checked.
const repoIds = new Map();
const repoCheckedAt = new Map();
export const repoNames = new Map();
export const repoLabels = new Map();
export const repoUsers = new Map();
const repoNameCheckedAt = new Map();
// org -> its teams, mine marked, for the Team filter.
/** @type {Map<string, { value: string, label: string, isMine: boolean }[]>} */
export const orgTeams = new Map();
// Each watched row's agent status as last seen, to notify once when one turns to needing you,
// and the agent the last such notification is about (its click, `gh44-omnia.agent-needs-you`, goes there).
/** @type {Record<string, import("herdr").Status>} */
let agentStatuses = {};
/** @type {{ space: string, tab: string } | null} */
export let blockedAgent = null;
// Bumped by each Linear meta load and key change: only the newest load writes session.meta.
let metaLoad = 0;
// linearAccount: who the saved Linear key belongs to, checked when the settings open.
export const session = {
  login: null,
  meta: { status: "idle", teams: [], projects: [] },
  /** @type {{ status: "idle" | "checking" | "connected" | "missing" | "failed", name?: string, message?: string }} */
  linearAccount: { status: "idle" },
  // Folder names in ~/.claude/skills; null until listed.
  /** @type {string[] | null} */
  installedSkills: null,
  // The focused repo (id: its shared git dir) with its name and own skills, for repo actions.
  /** @type {{ id: string | null, folder: string | null } & import("./settings.js").RepoSkills} */
  repo: { id: null, folder: null, name: null, skills: null },
};

// The focused repo's name ("owner/name", else its folder's name) and its .claude skills.
// Loaded again for another worktree of the same repo; kept only while the panel still shows that folder.
/** @param {{ cx: import("gpui-kit").Context, repoId: string | null, folder: string | null }} params */
export function loadFocusedRepo({ cx, repoId, folder }) {
  const isOtherFolder = session.repo.folder !== folder;
  session.repo = session.repo.id === repoId ? { ...session.repo, folder } : { id: repoId, folder, name: null, skills: null };
  if (!repoId) return;
  const machine = machineFor(folder);
  cx.spawn(async (cx) => {
    const [name, skills] = await Promise.all([loadRepoName({ folder, machine }), loadRepoSkills({ folder, machine })]);
    // A newer focus (another repo or worktree) loads its own.
    if (session.repo.id !== repoId || session.repo.folder !== folder) return;
    const fallbackName = repoId.replace(/\/\.git\/?$/, "").split("/").pop() ?? null;
    session.repo = { ...session.repo, name: name ?? fallbackName, skills: skills ?? (isOtherFolder ? null : session.repo.skills) };
    cx.notify();
  });
}

export const getFilters = (store) => {
  // A repo without its own filters reads its hub.* key (older versions), then the ones saved before
  // filters were per repo. moveLegacyStores can't move per-repo keys: the repos aren't known up front.
  const isRepoStore = isGithubStore(store) && store !== STORE.github;
  const legacyStore = isRepoStore ? getLegacyStore(store) : null;
  const legacy = legacyStore ? shared(legacyStore) : null;
  const saved = shared(store) ?? legacy ?? (isGithubStore(store) ? shared(STORE.github) : null) ?? {};
  const f = { ...defaultsFor(store), ...saved };
  // A scope saved by an older version falls back to review requests.
  if (isGithubStore(store) && !GITHUB_SCOPES.some((o) => o.value === f.scope)) f.scope = "review";
  return f;
};
export const patchFilters = ({ store, patch }) => setShared(store, { ...getFilters(store), ...patch });
// Saved filter sets are kept per tab; GitHub's apply to whichever repo is shown.
/** @param {string} store @returns {import("./settings.js").Tab} */
export const tabOfStore = (store) => {
  if (store === ONCALL_FILTERS_STORE) return "oncall";
  return isGithubStore(store) ? "github" : "linear";
};
/** @param {string} store */
export const getSavedSets = (store) => getFilterSets({ saved: shared(SAVED_FILTERS_STORE), tab: tabOfStore(store) });

// Group ids ("pr-fix", "ln-In Progress") whose rows are hidden; kept across reloads.
export const isCollapsed = (id) => (shared(STORE.collapsed) ?? []).includes(id);
export const toggleCollapsed = (id) => {
  const ids = shared(STORE.collapsed) ?? [];
  setShared(STORE.collapsed, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
};
// Only what the user changed is saved; getSettings fills in the rest.
export const getSavedSettings = () => {
  const saved = shared(STORE.settings);
  return saved && typeof saved === "object" ? saved : {};
};
/** @param {Record<string, unknown>} patch */
export const patchSettings = (patch) => setShared(STORE.settings, { ...getSavedSettings(), ...patch });
// Only the tab that changed is saved; the other keeps following the defaults until edited.
/** @param {{ tab: import("./settings.js").Tab, skills: import("./settings.js").Skills }} params */
export const saveSkills = ({ tab, skills }) => {
  const saved = getSavedSettings();
  const savedSkills = "skills" in saved && saved.skills && typeof saved.skills === "object" ? saved.skills : {};
  patchSettings({ skills: { ...savedSkills, [tab]: skills[tab] } });
};
// One render reads settings and the shown tab for every row; build them once per render.
// Outside a render (handlers, ticks) they are read fresh.
/** @type {{ settings: import("./settings.js").Settings, tab: import("./settings.js").PanelTab, rowSkills?: import("./settings.js").Skills } | null} */
let frame = null;
/** @param {typeof frame} next */
export const setFrame = (next) => { frame = next; };
export const readPanelSettings = () => getSettings({ saved: shared(STORE.settings), installedSkills: session.installedSkills });
export const getPanelSettings = () => frame?.settings ?? readPanelSettings();
// The skills rows run: the settings' ones without those not installed. Once per render: every
// row reads them, and fitting each tab's cases per row ran the render past its time limit.
const readRowSkills = () => getRunnableSkills({ skills: getPanelSettings().skills, installedSkills: session.installedSkills, repo: session.repo });
export const getRowSkills = () => {
  if (!frame) return readRowSkills();
  frame.rowSkills ??= readRowSkills();
  return frame.rowSkills;
};
/** @param {string} skill */
export const getRole = (skill) => getSkillRole({ skills: getPanelSettings().skills, skill });
export const currentTab = () => frame?.tab ?? getShownTab({ saved: shared(STORE.tab), settings: getPanelSettings() });

// The shown space's repo folder: its focused terminal, else any terminal in the shown tab,
// else any terminal in the space, else where the space was made.
export function currentFolder() {
  const space = spaces().find((s) => s.active);
  if (!space) return null;
  const f = focused();
  if (f?.space === space.id && f.cwd) return f.cwd;
  const tabIds = new Set((space.tabs ?? []).map((tab) => tab.id));
  const activeTab = (space.tabs ?? []).find((tab) => tab.active)?.id;
  const terminals = panes().filter((p) => tabIds.has(p.tab) && p.cwd);
  return terminals.find((p) => p.tab === activeTab && p.focused)?.cwd
    ?? terminals.find((p) => p.tab === activeTab)?.cwd
    ?? terminals[0]?.cwd
    ?? space.folder
    ?? null;
}
export const activeMachine = () => spaces().find((s) => s.active)?.machine ?? undefined;
// The machine of a space working in a folder; the active space's when none is.
/** @param {string | null} folder */
const machineFor = (folder) => getSpaceFolders().find((f) => f.folder === folder)?.machine ?? activeMachine();

/** @returns {string | null} */
export const getRepoPick = () => {
  const pick = shared(STORE.repoPick);
  const value = pick && typeof pick === "object" && "value" in pick ? pick.value : null;
  return typeof value === "string" && value ? value : null;
};
/** @param {string | null} folder */
export const setRepoPick = (folder) => setShared(STORE.repoPick, { value: folder });

// Every folder an open space works in: where it starts and where its terminals are now.
/** @returns {{ folder: string, machine: string | null }[]} */
export function getSpaceFolders() {
  const paneList = panes();
  /** @type {Map<string, { folder: string, machine: string | null }>} */
  const folders = new Map();
  for (const sp of spaces()) {
    const tabIds = new Set((sp.tabs ?? []).map((tb) => tb.id));
    const cwds = paneList.filter((p) => tabIds.has(p.tab) && p.cwd).map((p) => p.cwd);
    for (const folder of [sp.folder, ...cwds]) if (folder && !folders.has(folder)) folders.set(folder, { folder, machine: sp.machine });
  }
  return [...folders.values()];
}

/** @param {string} repoId */
const getRepoLabel = (repoId) => repoNames.get(repoId) || repoId.replace(/\/\.git\/?$/, "").split("/").pop() || repoId;

// The active space's repo: the one its focused terminal is in. null: not a repo, or not checked yet.
/** @returns {{ folder: string, repoId: string, name: string } | null} */
export function getActiveRepo() {
  const folder = currentFolder();
  const repoId = folder ? repoIds.get(folder) : null;
  return folder && repoId ? { folder, repoId, name: getRepoLabel(repoId) } : null;
}

// The repos the open spaces work in, one entry each, in space order. Folders not checked yet are left out.
/** @returns {{ folder: string, repoId: string, name: string }[]} */
export function getSpaceRepos() {
  /** @type {Map<string, { folder: string, repoId: string, name: string }>} */
  const repos = new Map();
  for (const { folder } of getSpaceFolders()) {
    const repoId = repoIds.get(folder);
    if (repoId && !repos.has(repoId)) repos.set(repoId, { folder, repoId, name: getRepoLabel(repoId) });
  }
  return [...repos.values()];
}

// Folders whose repo is being looked up, so each is checked once.
const checkingFolders = new Set();

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

// The Omnia panel is open and showing this mod (not Files or Changes).
const isPanelShown = () => {
  const root = layout();
  const panel = findNode(root, "panel");
  return Boolean(panel) && !panel.hidden && findNode(root, "panel-body")?.active === "omnia";
};

// How many of a filter's values are picked; a single choice counts when it differs from the default.
export const countPicked = ({ store, def }) => {
  const value = getFilters(store)[def.field];
  return def.isMulti ? value.length : Number(value !== defaultsFor(store)[def.field]);
};

// Since when an agent works (its tab's working_since) or needs you (its tab's last change).
// null: Herdr has no time for it, so none is shown.
/** @param {{ status: string, tab: string }} agent @returns {number | null} */
const agentSince = (agent) => {
  const tab = spaces().flatMap((sp) => sp.tabs ?? []).find((tb) => tb.id === agent.tab);
  if (!tab) return null;
  if (agent.status === "working") return tab.working_since ?? null;
  return agent.status === "blocked" ? tab.changed_at ?? null : null;
};

// An agent as row-action.js reads it.
/** @param {ReturnType<typeof findAgentFor>} agent @returns {import("./row-action.js").RowAgent | null} */
export const toRowAgent = (agent) => (agent ? { status: agent.status, tabName: agent.tab_name, since: "since" in agent && typeof agent.since === "number" ? agent.since : agentSince(agent) } : null);

export class PanelDataMethods {
  // The folder whose repo the GitHub tab shows: the picked one, else the active space's.
  // Following the active space, a switch to another space drops the pick; not following,
  // the first repo shown stays picked.
  shownFolder() {
    const active = currentFolder();
    const spaceId = spaces().find((sp) => sp.active)?.id ?? null;
    const isFollowing = getPanelSettings().shouldFollowSpace;
    const isSpaceSwitch = this.activeSpaceId !== undefined && spaceId !== this.activeSpaceId;
    this.activeSpaceId = spaceId;
    const pick = getRepoPick();
    if (isFollowing && isSpaceSwitch && pick) {
      setRepoPick(null);
      return active;
    }
    if (!isFollowing && !pick && active) setRepoPick(active);
    return pick ?? active;
  }

  // Every second, no I/O unless needed: pick the cache keys for what is shown,
  // and fetch only what is missing or older than REFRESH_MS.
  // The repo (and its name) of every folder the open spaces work in, for the repo picker.
  /** @param {import("gpui-kit").Context} cx */
  checkSpaceRepos(cx) {
    for (const { folder, machine } of getSpaceFolders()) {
      if (repoIds.has(folder) || checkingFolders.has(folder)) continue;
      checkingFolders.add(folder);
      cx.spawn(async (cx) => {
        try {
          const repoId = await loadRepoId({ folder, machine: machine ?? undefined });
          repoIds.set(folder, repoId);
          if (repoId && !repoNames.get(repoId)) repoNames.set(repoId, await loadRepoName({ folder, machine: machine ?? undefined }));
          cx.notify();
        } finally {
          checkingFolders.delete(folder);
        }
      });
    }
  }

  tick(cx) {
    this.settingsView.tick(cx);
    if (isPanelShown() && getPanelSettings().shouldShowGithub) this.checkSpaceRepos(cx);
    this.watchAgents();
    this.oncallView.tick({ cx, isShown: isPanelShown() && currentTab() === "oncall" && !this.settingsView.isOpen });
    this.contextView.tick({ cx, isShown: isPanelShown() && currentTab() === "context" && !this.settingsView.isOpen, isHeadlineOn: getPanelSettings().shouldAutoHeadline });
    if (getPanelSettings().shouldShowReview) this.reviewView.tick({ cx, isShown: isPanelShown() });
    const folder = this.shownFolder();
    const isIdStale = repoIds.get(folder) === null && Date.now() - (repoCheckedAt.get(folder) ?? 0) > ERROR_RETRY_MS;
    if (folder !== this.folder || isIdStale) {
      this.folder = folder;
      if (!repoIds.has(folder) || isIdStale) {
        const machine = machineFor(folder);
        repoCheckedAt.set(folder, Date.now());
        cx.spawn(async (cx) => { repoIds.set(folder, await loadRepoId({ folder, machine })); this.tick(cx); });
        if (!repoIds.has(folder)) return;
      }
    }
    if (!repoIds.has(folder)) return;
    const repoId = repoIds.get(folder);

    // Another repo: refresh its cached list in the background. Opening the panel, worktrees
    // of the same repo and tab switches show the cache; it refreshes once older than REFRESH_MS.
    const isShown = isPanelShown();
    if (repoId !== this.repoId) this.shouldRevalidate = true;
    this.repoId = repoId;
    // Another worktree of the same repo has its own .claude skills.
    if (repoId !== session.repo.id || folder !== session.repo.folder) loadFocusedRepo({ cx, repoId, folder });

    const ln = getFilters(STORE.linear);
    const linearKey = `ln|${JSON.stringify(buildIssueFilter(ln))}`;
    // Back to a filter combination seen before: refresh its cached list if it's not recent.
    if (this.shouldRevalidate || linearKey !== this.linearKey) this.revalidate(linearKey);
    this.linearKey = linearKey;
    // Nothing is fetched while the panel is closed; opening it refreshes both tabs.
    if (isShown && getPanelSettings().shouldShowLinear) this.ensure({ cx, key: this.linearKey, load: () => loadIssues(ln) });
    // A hidden GitHub tab loads nothing of its own: no repo details, PRs, worktrees or prefetch.
    if (!getPanelSettings().shouldShowGithub) {
      this.shouldRevalidate = false;
      return;
    }

    // The repo's name (for the search query) and labels (for the Label filter), once per repo.
    // A failed name lookup is retried after ERROR_RETRY_MS instead of blocking the repo for good.
    const isNameStale = repoId && repoNames.get(repoId) === null && Date.now() - (repoNameCheckedAt.get(repoId) ?? 0) > ERROR_RETRY_MS;
    if (repoId && (!repoNames.has(repoId) || isNameStale)) {
      const machine = machineFor(folder);
      repoNames.set(repoId, null);
      repoNameCheckedAt.set(repoId, Date.now());
      cx.spawn(async (cx) => {
        repoNames.set(repoId, await loadRepoName({ folder, machine }));
        this.tick(cx);
      });
      return;
    }
    const repo = repoId ? repoNames.get(repoId) : null;
    if (repoId && !repo) return;
    // Labels and people only feed the filters, so they load after the PR list has started.
    if (!repoLabels.has(repoId)) {
      const machine = machineFor(folder);
      repoLabels.set(repoId, []);
      cx.spawn(async (cx) => {
        const [labels, users] = await Promise.all([loadRepoLabels({ folder, machine }), loadRepoUsers({ repo, machine })]);
        repoLabels.set(repoId, labels);
        repoUsers.set(repoId, users);
        requestAvatars({ people: users, cx });
        cx.notify();
      });
    }
    const org = repo?.split("/")[0];
    if (org && session.login && !orgTeams.has(org)) {
      orgTeams.set(org, []);
      const login = session.login;
      cx.spawn(async (cx) => { orgTeams.set(org, await loadOrgTeams({ org, login })); cx.notify(); });
    }
    if (Date.now() - this.searchChangedAt > SEARCH_DEBOUNCE_MS) this.committedSearch = this.githubSearch.value();
    this.githubQuery = repo ? buildPullRequestQuery({ repo, filters: getFilters(this.githubStore()), search: this.committedSearch }) : null;
    const githubKey = `gh|${repoId}|${this.githubQuery}`;
    if (githubKey !== this.githubKey) this.revalidate(githubKey);
    this.githubKey = githubKey;
    requestAvatars({ people: (cache.get(githubKey)?.result?.items ?? []).map((/** @type {PullRequestItem} */ pr) => ({ login: pr.author, avatarUrl: pr.authorAvatarUrl })), cx });
    // The repo's worktrees (to reuse a ticket's checkout) and which are merged (to clean up).
    const main = this.repoMain();
    if (isShown && repo && main) {
      const machine = machineFor(folder);
      this.ensure({
        cx, key: `wt|${repoId}`,
        load: async () => {
          const items = await loadWorktrees({ main, machine });
          // Only checkouts made for tickets: gh44's .worktrees/ and Herdr's worktree folder.
          const ours = items.filter((w) => w.path.startsWith(`${main}/.worktrees/`) || w.path.startsWith(`${home()}/.herdr/worktrees/`));
          return { status: "success", items, merged: await loadMergedWorktrees({ repo, main, worktrees: ours, machine }) };
        },
      });
    }
    if (this.shouldRevalidate) this.revalidate(this.githubKey);
    this.shouldRevalidate = false;
    const query = this.githubQuery;
    if (isShown) this.ensure({ cx, key: this.githubKey, load: () => (query ? loadPullRequests({ query }) : Promise.resolve({ status: "error", reason: "notRepo" })) });
    if (isShown && Date.now() - (session.prefetchedAt ?? 0) > PREFETCH_MS) this.prefetchOtherRepos(cx);
  }

  // The PR lists of the other repos with an open space, one after another in the background,
  // with each repo's saved filters and no search: a first switch to one shows its list at once.
  prefetchOtherRepos(cx) {
    session.prefetchedAt = Date.now();
    const shownRepoId = this.repoId;
    const targets = getSpaceFolders();
    cx.spawn(async () => {
      for (const { folder, machine } of targets) {
        if (!repoIds.has(folder)) repoIds.set(folder, await loadRepoId({ folder, machine }));
        const repoId = repoIds.get(folder);
        if (!repoId || repoId === shownRepoId) continue;
        if (!repoNames.get(repoId)) repoNames.set(repoId, await loadRepoName({ folder, machine }));
        const repo = repoNames.get(repoId);
        if (!repo) continue;
        const query = buildPullRequestQuery({ repo, filters: getFilters(`${STORE.github}|${repoId}`), search: "" });
        const key = `gh|${repoId}|${query}`;
        const entry = cache.get(key);
        if ((entry && Date.now() - entry.at < REFRESH_MS) || inflight.has(key)) continue;
        inflight.add(key);
        try {
          const result = await loadPullRequests({ query });
          if (result.status === "success") cacheSet(key, { result, at: Date.now() });
        } finally {
          inflight.delete(key);
        }
      }
    });
  }

  // The next page of PRs, added to the cached list.
  loadMore(cx) {
    const key = this.githubKey;
    const entry = cache.get(key);
    const moreKey = `${key}|more`;
    if (!entry?.result.hasMore || inflight.has(moreKey)) return;
    inflight.add(moreKey);
    cx.notify();
    const query = this.githubQuery;
    cx.spawn(async (cx) => {
      try {
        const next = await loadPullRequests({ query, after: entry.result.cursor });
        const current = cache.get(key);
        if (next.status === "success" && current?.result.status === "success") {
          const seen = new Set(current.result.items.map((pr) => pr.id));
          const items = [...current.result.items, ...next.items.filter((pr) => !seen.has(pr.id))];
          cacheSet(key, { ...current, result: { ...current.result, items, cursor: next.cursor, hasMore: next.hasMore } });
        }
      } finally {
        inflight.delete(moreKey);
        cx.notify();
      }
    });
  }

  // Mark a list stale so the next ensure refetches it in the background; the old list stays on screen.
  revalidate(key) {
    const entry = cache.get(key);
    if (entry && Date.now() - entry.at > MIN_REVALIDATE_MS) cacheSet(key, { ...entry, at: 0 });
  }

  ensure({ cx, key, load }) {
    const entry = cache.get(key);
    const maxAge = entry?.result.status === "error" ? ERROR_RETRY_MS : REFRESH_MS;
    if ((entry && Date.now() - entry.at < maxAge) || inflight.has(key)) return;
    inflight.add(key);
    // A throw anywhere below still clears the key, so the spinner can't stick.
    try {
      cx.notify();
      cx.spawn(async (cx) => {
        try {
          /** @type {{ status: string, reason?: string, message?: string }} */
          let result;
          try {
            result = await load();
          } catch (error) {
            // A loader that throws shows as a failed load, retried after ERROR_RETRY_MS.
            result = { status: "error", reason: "failed", message: toMessage(error) };
          }
          // A failed refresh keeps the last good list on screen.
          const keepOld = result.status !== "success" && entry?.result.status === "success";
          cacheSet(key, { result: keepOld ? entry.result : result, at: Date.now() });
          if (result.status === "success" && key.startsWith("ln|") && session.meta.status !== "success") this.loadMeta(cx);
        } finally {
          inflight.delete(key);
          cx.notify();
        }
      });
    } catch (error) {
      inflight.delete(key);
      throw error;
    }
  }

  loadMeta(cx) {
    if (session.meta.status === "loading") return;
    session.meta = { ...session.meta, status: "loading" };
    const load = ++metaLoad;
    cx.spawn(async (cx) => {
      let meta;
      try {
        const result = await loadLinearMeta();
        meta = result.status === "success" ? result : { ...result, teams: [], projects: [] };
      } catch (error) {
        meta = { status: "error", reason: "failed", message: toMessage(error), teams: [], projects: [] };
      }
      // A load started before a key change answers for the old key.
      if (load !== metaLoad) return;
      session.meta = meta;
      cx.notify();
    });
  }

  githubStore() {
    return `${STORE.github}|${this.repoId ?? "none"}`;
  }

  // Forgets everything loaded, so the next tick loads it again (after demo mode switches).
  resetLoadedData() {
    for (const map of [cache, repoIds, repoCheckedAt, repoNames, repoLabels, repoUsers, repoNameCheckedAt, orgTeams]) map.clear();
    session.login = null;
    session.repo = { id: null, folder: null, name: null, skills: null };
    this.folder = null;
    this.repoId = null;
    this.githubKey = null;
    this.linearKey = null;
  }

  // Where a branch is checked out: a space on it (it may be in another repo), else one of the
  // focused repo's worktrees. null: nowhere known.
  /** @param {string | null} branch @returns {string | null} */
  worktreeFor(branch) {
    if (!branch) return null;
    const space = spaces().find((sp) => sp.branch === branch);
    return space?.folder ?? (cache.get(`wt|${this.repoId}`)?.result.items ?? []).find((w) => w.branch === branch)?.path ?? null;
  }

  // A ticket's branch (worktree-path.js getTicketBranch): web-123, or Linear's long one if only it is checked out.
  /** @param {IssueItem} issue @returns {string} */
  ticketBranch(issue) {
    return getTicketBranch({ identifier: issue.identifier, linearBranch: issue.branch, isCheckedOut: (b) => Boolean(this.worktreeFor(b)) });
  }

  // The repo's main checkout (the folder holding the shared .git), for new worktrees.
  repoMain() {
    return this.repoId?.endsWith("/.git") ? this.repoId.slice(0, -"/.git".length) : null;
  }

  // The Linear lists and filters load again with the new key, or show the key field without one.
  /** @param {import("gpui-kit").Context} cx */
  reloadLinear(cx) {
    for (const key of [...cache.keys()]) if (key.startsWith("ln|")) cache.delete(key);
    // Another key may be another account: drop the list kept for filter changes.
    this.lastLinear = null;
    metaLoad++;
    session.meta = { status: "idle", teams: [], projects: [] };
    if (getPanelSettings().shouldShowLinear) this.loadMeta(cx);
    this.tick(cx);
  }

  // Each tick: a row's agent that just turned to needing you notifies once, its click goes to the agent.
  watchAgents() {
    const github = cache.get(this.githubKey)?.result;
    const linear = cache.get(this.linearKey)?.result;
    const rows = [
      ...(github?.status === "success" ? github.items.map((/** @type {PullRequestItem} */ pr) => ({
        id: `pr-${pr.id}`, ref: `#${pr.number}`, title: pr.title, agent: findAgentFor({ label: `#${pr.number}`, branch: pr.branch }),
      })) : []),
      ...(linear?.status === "success" ? linear.items.map((/** @type {IssueItem} */ issue) => ({
        id: `ln-${issue.id}`, ref: issue.identifier, title: issue.title, agent: findAgentFor({ label: issue.identifier, branch: this.ticketBranch(issue) }),
      })) : []),
    ];
    const { notices, next } = getNewlyBlocked({ previous: agentStatuses, rows: rows.map((row) => ({ ...row, status: row.agent?.status ?? null })) });
    agentStatuses = next;
    if (!getPanelSettings().shouldNotifyBlocked) return;
    for (const notice of notices) {
      const agent = rows.find((row) => row.id === notice.id)?.agent;
      if (!agent) continue;
      blockedAgent = { space: agent.space, tab: agent.tab };
      notify({ title: `${notice.ref} needs you`, body: notice.title, level: "warning", action: { name: "gh44-omnia.agent-needs-you" } });
    }
  }
}
