// The GitHub panel tab: what its views read and call. Loads
// are io/githubLoad.js, starts io/githubRun.js, rules model/github*.js. Thin.
//
// Start it once, in the always-shown tab row: startGithubWatch({ cx }).
// Read (in render; cheap, kept for the run):
//   readGithub()                the panel: GithubView below
//   readGithubDetails(id)       one PR's dialog: { row, repo, typeLabel, status, agent, choice, options } | null (id: a row's id); readGithubDetailsStatus(id) says why not
//   ensureGithubWatch({ cx })   the dialog's: the lists load even when no copy of this build keeps them
//   readGithubMenu(id)          a row's ▾ menu, while it is open: { sections: [{ id: "run" | "links" | "more", title, items: [{ id, label, icon, tip, isDisabled }] }] } | null
//   readGithubTypes()           Settings: each PR type with its choice and the picker's options
//   readGithubSkillsStatus()    the skills of those options: "loading" | "ready" | "error"; retryGithubSkills() reads them again
//   readNeedsCount()            the number on the icon (the watch writes it to panelCounts.github)
// Act:
//   retryGithubOptions(field)   a filter whose options did not load (filterDefs[].optionsStatus "error")
//   requestGithubAvatars(logins)  the people an open list draws, [] as it closes: their pictures load
//   refreshGithub()  pickGithubRepo(repo)  setGithubText(text)  toggleGithubGroup(id)
//   moveGithubSection({ id, over, edge })  a section right "before" or "after" another on screen, for this repo and view
//   pickGithubScope(scope)  pickGithubFilter({ field, value })  clearGithubFilter(field)  clearGithubFilters()
//   saveGithubSet(name)  useGithubSet(id)  removeGithubSet(id)  renameGithubSet({ id, name })  updateGithubSet(id)
//   setGithubChoice({ typeId, choice })  requestGithubSkills()
//   runGithubMenuItem({ id, item, cx })  an item of a row's ▾ menu; openGithubNewWork(id) its New work with a prompt
//   runGithubAction({ id, cx })  openGithubUrl({ url, cx })
//   markGithubSeen(id)          its news is seen; the three ways to open a PR call it (these two and openGithubDetails)
import { shared, spaces } from "herdr";
import { MAX_SETS_PER_TAB, SAVED_FILTERS_STORE, removeFilterSet, renameFilterSet, saveFilterSet } from "../lib/omnia/saved-filters.js";
import { GITHUB_URL, getPullRequestRepo } from "../lib/omnia/github.js";
import { toRecord } from "../lib/omnia/guards.js";
import {
  GITHUB_SCOPES, canSaveSet, clearFilter, clearFilters, countAllPicked, getGithubChips, getGithubFilterDefs, getGithubSets, getMarkedWords, getRepoFilters, getShownPrs, isGithubQuery,
  isNarrowed, pickFilter, pickScope, toSetFilters,
} from "../model/githubFilters.js";
import { getGithubGroups, getGithubRow, makePrAgentFinder } from "../model/githubList.js";
import { GITHUB_TYPES, getChoiceOptions, getReviewSkills, getTypeChoice, isReviewRun, setTypeChoice } from "../model/githubTypes.js";
import { getAgentDetails, getStatusDetails } from "../model/githubDetails.js";
import { START_STEPS, getRepoOptions, getShownRepo, toShownRepo } from "../model/githubRepos.js";
import { getGithubMenu, getMenuSkill } from "../model/githubMenu.js";
import { hasNoRoom, moveSets, toSetsKey } from "../model/githubSets.js";
import { getSeen, markSeen } from "../model/githubNews.js";
import { NO_SET, copyOrder, dropOrder, getGroupOrder, moveGroup } from "../model/githubOrder.js";
import { withDetails } from "../model/githubQuery.js";
import { DEMO_GITHUB_REPOS, DEMO_LOGIN, DEMO_PR_AGENTS, DEMO_SAVED_SETS, DEMO_SKILLS, DEMO_SPACE_REPOS, DEMO_TEAMS, getDemoPrs, searchDemoPrs } from "../model/githubDemo.js";
import { isPanelTabOn } from "../model/panelTabs.js";
import { getShellTerm, getStageMember } from "../model/tabs.js";
import { getMember } from "../model/world.js";
import {
  arePlacesKnown, forgetFresh, runGithubLoads, getGithubLogin, getLastPrs, getKnownPr, getListEntry, getNeedsEntry, getOptionsStatus, getPlace, getKnownSkills, getRepoMeta, getSkills, getSkillsStatus, getTeams, getWorktreeOf, isGithubLooked, isUserRefreshing, lookNow, markTyped, readFolderOf, readFolderOfSpace, readFolderRepos, requestSkills, retryOptions, retrySkills, startGithubLoads,
} from "./githubLoad.js";
import { readSettings } from "./settings.js";
import { getAvatar, setShownPeople } from "./githubAvatars.js";
import { openGithubDetails } from "./githubDetailsDialog.js";
import { dropLostStarts, getStart, isStarting, runQueuedPrStarts, startPrAgent } from "./githubRun.js";
import { openPrNewWork } from "./githubNewWork.js";
import { readOpenPanelTab } from "./panel.js";
import { readStore, writeStore } from "./shared.js";
import { keepForRun } from "./runCache.js";
import { putOnStage } from "./stage.js";
import { readWorld, isDemo } from "./live.js";
import { showToast } from "./toasts.js";

/** @typedef {import("../model/githubTypes.js").GithubPr} GithubPr */
/** @typedef {import("../model/githubTypes.js").GithubTypeId} GithubTypeId */
/** @typedef {import("../model/githubList.js").GithubRow} GithubRow */
/** @typedef {import("../model/githubRepos.js").GithubRepo} GithubRepo */
// loading: GitHub has not answered this search yet, nor is an answer of it kept; a list on screen never goes back to it by itself.
// isRefreshing: any load behind the list; isUserRefresh: one the person asked for (refreshGithub), until it ends.
// idle: nothing to load, reason "off" (its switch) or "noRepo" (the active agent has no GitHub repo, nor had one before it).
// empty: the repo has no open PR. ready with no groups: nothing matches (isNarrowed), or none in the scope.
// notConnected: reason "auth" (gh auth login) or "missing" (gh is not installed).
// error: reason "rateLimit" or "failed", with gh's words. refreshError: the list stays, its refresh failed.
/** @typedef {"idle" | "loading" | "ready" | "empty" | "notConnected" | "error"} GithubStatus */
/**
 * @typedef {{
 *   status: GithubStatus, reason: string | null, message: string, isRefreshing: boolean, isUserRefresh: boolean, refreshError: { reason: string, message: string } | null,
 *   repo: { repo: string, name: string, url: string, pullsUrl: string } | null, repos: ReturnType<typeof getRepoOptions>,
 *   text: string, isPasted: boolean, markedWords: string[], isNarrowed: boolean,
 *   scope: string, scopeLabel: string, scopes: { value: string, label: string }[], sets: { id: string, name: string, isActive: boolean }[], activeSet: { id: string, name: string } | null,
 *   canSaveSet: boolean, filters: import("../model/githubFilters.js").GithubFilters, filterDefs: import("../model/githubFilters.js").GithubFilterDef[], pickedCount: number,
 *   chips: ReturnType<typeof getGithubChips>, groups: import("../model/githubList.js").GithubGroup[], shownCount: number, total: number, hasMore: boolean,
 * }} GithubView
 */

const TAB = "github";
// gh44-omnia's own settings (its panel-data.js); read only.
const OMNIA_SETTINGS_STORE = "omnia.settings";
// The demo's PRs keep their times while it runs, or news once seen would be new again a moment later.
const DEMO_NOW = Date.now();

// ── What is on screen ──

// Who the person works with: the shown tab's agent on the stage, or its terminal, as Desk keeps them
// (io/follow.js), so a click in the panel, a menu or a dialog changes nothing. No tab: Herdr's space.
/** @returns {{ agent: string | null, space: string | null, at: import("../model/githubRepos.js").FolderAt | null }} */
const readActive = () => {
  const state = { tabs: readStore("tabs"), active: readStore("active") };
  const id = getStageMember(state) ?? getShellTerm(state);
  if (id) {
    const space = getMember({ world: readWorld(), id })?.space ?? null;
    return { agent: id, space, at: isDemo() ? null : readFolderOf({ id, space }) };
  }
  const space = isDemo() ? null : /** @type {any[]} */ (spaces() ?? []).find((s) => s.active)?.id ?? null;
  return { agent: space ? `space:${space}` : null, space, at: isDemo() ? null : readFolderOfSpace(space) };
};

const isActiveKnown = () => {
  const { at } = readRepos().active;
  return !at || getPlace(at) !== undefined;
};

/** @returns {{ repos: GithubRepo[], shown: GithubRepo | null, stored: import("../model/githubRepos.js").ShownRepo | null, agentRepo: string | null, active: ReturnType<typeof readActive> }} */
const readRepos = () => keepForRun("githubRepos", () => {
  const active = readActive();
  const repos = isDemo() ? DEMO_GITHUB_REPOS : readFolderRepos();
  const agentRepo = (isDemo() ? DEMO_SPACE_REPOS[active.space ?? ""] : active.at && getPlace(active.at)?.repo) || null;
  const stored = getShownRepo({ stored: readStore(repoStore()), agent: active.agent, agentRepo, isFollowing: readSettings().githubFollow });
  return { repos, active, agentRepo, stored, shown: toShownRepo({ repos, repo: stored?.repo ?? (isDemo() ? repos[0].repo : null) }) };
});

const readShownName = () => readRepos().shown?.repo ?? null;

const isOn = () => isPanelTabOn({ settings: readStore("settings"), tab: TAB });

/** @param {string} repo */
const readFilters = (repo) => getRepoFilters({ stored: readStore("githubFilters"), repo });
/** @param {string} repo */
const readText = (repo) => {
  const saved = toRecord(readStore("githubText"));
  return saved.repo === repo && typeof saved.text === "string" ? saved.text : "";
};
const readSavedSets = () => (isDemo() ? readStore("githubSetsDemo") ?? DEMO_SAVED_SETS : readStore("githubSets"));
/** @param {Record<string, unknown>} value */
const writeSavedSets = (value) => writeStore({ name: isDemo() ? "githubSetsDemo" : "githubSets", value });
const repoStore = () => (isDemo() ? "githubRepoDemo" : "githubRepo");
const seenStore = () => (isDemo() ? "githubSeenDemo" : "githubSeen");
const choicesStore = () => (isDemo() ? "githubSkillsDemo" : "githubSkills");
/** @param {GithubRepo | null} repo */
const readSkillList = (repo) => (isDemo() ? DEMO_SKILLS : getSkills(repo));

// ── Rows ──

/** @param {{ prs: GithubPr[], repo: GithubRepo }} params @returns {GithubRow[]} */
const toRows = ({ prs, repo }) => {
  const members = readWorld().members.map((m) => ({ ...m, worktreeOf: isDemo() ? null : getWorktreeOf(m.id) }));
  const findAgent = makePrAgentFinder({ repo: repo.repo, members });
  const teams = (isDemo() ? DEMO_TEAMS : getTeams(repo.repo)).filter((t) => t.isMine).map((t) => t.value);
  const login = isDemo() ? DEMO_LOGIN : getGithubLogin();
  const savedSkills = readStore(choicesStore());
  // Another machine's repo may have skills of its own this list lacks.
  const skills = repo.machine ? null : readSkillList(repo)?.map((s) => s.name) ?? null;
  const now = Date.now();
  const seen = getSeen({ stored: readStore(seenStore()), now });
  return prs.map((pr) => {
    const demoAgent = isDemo() ? members.find((m) => m.id === /** @type {Record<number, string>} */ (DEMO_PR_AGENTS)[pr.number]) : undefined;
    const start = getStart(pr.url);
    const agent = demoAgent ?? start?.agent ?? findAgent(pr);
    return getGithubRow({ pr, login, teams, agent, savedSkills, skills, step: start && !start.agent ? START_STEPS[start.step] : null, seen, now, getAvatar });
  });
};

// The PRs that may need me, whatever the filters; null while they are not loaded.
/** @param {GithubRepo} repo */
const readNeedsPrs = (repo) => (isDemo() ? getDemoPrs({ repo: repo.repo, now: DEMO_NOW }) : getNeedsEntry(repo.repo)?.prs ?? null);

export const readNeedsCount = () => {
  const { shown } = readRepos();
  const prs = shown && isOn() ? readNeedsPrs(shown) : null;
  return shown && prs ? toRows({ prs, repo: shown }).filter((r) => r.group === "needs").length : 0;
};

/** @param {GithubRepo | null} repo */
const readList = (repo) => {
  /** @type {{ status: GithubStatus, reason: string | null, message: string, isRefreshing: boolean, refreshError: GithubView["refreshError"], prs: GithubPr[], total: number, hasMore: boolean, isTextInQuery: boolean }} */
  const none = { status: "loading", reason: null, message: "", isRefreshing: false, refreshError: null, prs: [], total: 0, hasMore: false, isTextInQuery: false };
  if (!isOn()) return { ...none, status: /** @type {const} */ ("idle"), reason: "off" };
  if (!repo) return isActiveKnown() ? { ...none, status: /** @type {const} */ ("idle"), reason: "noRepo" } : none;
  const search = { filters: readFilters(repo.repo), text: readText(repo.repo) };
  if (isDemo()) {
    const prs = searchDemoPrs({ repo: repo.repo, ...search, now: DEMO_NOW });
    return { ...none, status: /** @type {const} */ ("ready"), prs, total: prs.length, isTextInQuery: true };
  }
  const { entry, isTextInQuery, isLoading } = getListEntry({ repo: repo.repo, ...search });
  const needs = getNeedsEntry(repo.repo);
  const error = entry?.error ?? null;
  if (error && !entry?.prs) {
    const isDisconnected = error.reason === "auth" || error.reason === "missing";
    return { ...none, ...error, status: isDisconnected ? /** @type {const} */ ("notConnected") : /** @type {const} */ ("error"), isRefreshing: isLoading };
  }
  // The first list waits for the second query, or a comment to answer would show a moment late.
  if (!entry?.prs || !needs || (!needs.prs && !needs.error)) return none;
  return {
    ...none, status: /** @type {const} */ ("ready"), isRefreshing: isLoading, refreshError: error ?? needs.error,
    prs: withDetails({ prs: entry.prs, detailed: needs.prs ?? [] }), total: entry.total, hasMore: entry.hasMore, isTextInQuery,
  };
};

/** @param {string} repo @returns {Record<"teams" | "labels" | "people", import("../model/githubFilters.js").OptionsStatus>} */
const readOptionStatuses = (repo) => {
  /** @param {"teams" | "labels" | "people"} field */
  const get = (field) => (isDemo() ? "ready" : getOptionsStatus({ repo, field }));
  return { teams: get("teams"), labels: get("labels"), people: get("people") };
};

/** @param {string} repo */
const readSets = (repo) => getGithubSets({ saved: readSavedSets(), repo, filters: readFilters(repo), text: readText(repo) });

// Whose sections' order shows: the saved set in use, still after its filters were changed; NO_SET without one.
/** @param {string} repo */
const readOrderView = (repo) => {
  const { sets, active } = readSets(repo);
  const kept = readStore("githubOrderSet");
  return active?.id ?? (kept?.repo === repo ? sets.find((s) => s.id === kept.id)?.id : null) ?? NO_SET;
};

/** @returns {GithubView} */
export const readGithub = () => keepForRun("github", () => {
  const { repos, shown, agentRepo } = readRepos();
  const name = shown?.repo ?? "";
  const filters = readFilters(name);
  const text = readText(name);
  const { prs, isTextInQuery, ...list } = readList(shown);
  const narrowed = isNarrowed({ filters, text });
  const shownPrs = getShownPrs({ prs, filters, text, isTextInQuery });
  const { sets, active } = readSets(name);
  const meta = isDemo() ? { users: [], labels: [] } : getRepoMeta(name);
  // The options come from every PR known here, so picking one author leaves the others to pick.
  const known = shown ? [...(list.status === "loading" ? getLastPrs(name) : prs), ...(readNeedsPrs(shown) ?? [])] : [];
  const filterDefs = getGithubFilterDefs({ prs: known, filters, ...meta, teams: isDemo() ? DEMO_TEAMS : getTeams(name), statuses: readOptionStatuses(name), getAvatar });
  const isEmpty = list.status === "ready" && prs.length === 0 && !narrowed && filters.scope === "all";
  return {
    ...list, status: isEmpty ? "empty" : list.status, isUserRefresh: !isDemo() && isUserRefreshing(name),
    repo: shown ? { repo: name, name: shown.name, url: `${GITHUB_URL}/${name}`, pullsUrl: `${GITHUB_URL}/${name}/pulls` } : null,
    repos: getRepoOptions({ repos, shown, agentRepo }),
    text, isPasted: isGithubQuery(text), markedWords: getMarkedWords(text), isNarrowed: narrowed,
    scope: filters.scope, scopeLabel: GITHUB_SCOPES.find((s) => s.value === filters.scope)?.label ?? "", scopes: GITHUB_SCOPES,
    sets: sets.map((s) => ({ id: s.id, name: s.name, isActive: s.id === active?.id })), activeSet: active ? { id: active.id, name: active.name } : null,
    canSaveSet: canSaveSet({ filters, text }), filters, filterDefs, pickedCount: countAllPicked(filters), chips: getGithubChips({ defs: filterDefs, filters }),
    groups: shown ? getGithubGroups({ rows: toRows({ prs: shownPrs, repo: shown }), sort: filters.sort, fold: toRecord(readStore("githubFold")), isNarrowed: narrowed, order: getGroupOrder({ stored: readStore("githubOrder"), repo: name, view: readOrderView(name) }) }) : [],
    shownCount: shownPrs.length,
  };
});

// The repo a PR is in, shown or not: another one may show by now under an open dialog.
/** @param {string} id a PR's: its url */
const findRepoOf = (id) => {
  const { shown, repos } = readRepos();
  const name = getPullRequestRepo(id)?.toLowerCase();
  return [...(shown ? [shown] : []), ...repos].find((r) => r.repo.toLowerCase() === name) ?? null;
};

// A PR's row by its id: folded, filtered out, or while another search or repo loads. null once a whole
// list of its repo came without it, or when no list has it.
/** @param {string} id */
const findRow = (id) => {
  const repo = findRepoOf(id);
  if (!repo) return null;
  const toFound = (/** @type {GithubPr} */ pr) => ({ row: toRows({ prs: [pr], repo })[0], repo });
  const list = repo.repo === readShownName() ? readList(repo) : null;
  const pr = [...(list?.prs ?? []), ...(readNeedsPrs(repo) ?? [])].find((p) => p.id === id);
  if (pr) return toFound(pr);
  const filters = readFilters(repo.repo);
  const isWhole = list?.status === "ready" && !list.hasMore && filters.scope === "all" && !isNarrowed({ filters, text: readText(repo.repo) });
  if (isWhole) return null;
  const known = isDemo() ? getDemoPrs({ repo: repo.repo, now: DEMO_NOW }).find((p) => p.id === id) : getKnownPr({ repo: repo.repo, id });
  return known ? toFound(known) : null;
};

/** @param {{ typeId: GithubTypeId, repo: GithubRepo | null }} params */
const readChoice = ({ typeId, repo }) => {
  const choice = getTypeChoice({ saved: readStore(choicesStore()), typeId });
  return { choice, options: getChoiceOptions({ skills: isDemo() ? DEMO_SKILLS : getKnownSkills(repo), choice, isComplete: readSkillList(repo) !== null }) };
};

/** @param {string} id */
export const readGithubDetails = (id) => {
  const found = findRow(id);
  if (!found) return null;
  const { row, repo } = found;
  const now = Date.now();
  const worktree = row.pr.isFork ? null : repo.spaces.find((s) => s.isLinked && s.branch === row.pr.branch)?.folder ?? null;
  return {
    row, repo: repo.name, typeLabel: row.typeLabel, status: getStatusDetails({ pr: row.pr, now }), agent: getAgentDetails({ agent: row.agent, worktree, now }),
    ...readChoice({ typeId: row.typeId, repo }),
  };
};

// Why readGithubDetails has nothing: its list still loads, failed to, or came without the PR.
/** @param {string} id @returns {{ status: "ready" | "loading" | "error" | "gone", message: string }} */
export const readGithubDetailsStatus = (id) => {
  if (findRow(id)) return { status: "ready", message: "" };
  if (isDemo() || !isOn()) return { status: "gone", message: "" };
  const { shown, repos } = readRepos();
  const repo = findRepoOf(id);
  if (!repo) return { status: arePlacesKnown() && (shown || repos.length > 0) ? "gone" : "loading", message: "" };
  if (repo.repo !== shown?.repo) return { status: "loading", message: "" };
  const { status, message } = readList(repo);
  if (status === "error" || status === "notConnected") return { status: "error", message };
  return { status: status === "loading" ? "loading" : "gone", message: "" };
};

// The dialog loads the lists itself when no copy does: the tab row may run a build from before they were shared.
/** @param {{ cx: any }} params */
export const ensureGithubWatch = ({ cx }) => {
  if (!isDemo() && !isGithubLooked()) startGithubWatch({ cx });
};

export const readGithubTypes = () => {
  const { shown } = readRepos();
  return GITHUB_TYPES.map((type) => ({ id: type.id, label: type.label, icon: type.icon, tone: type.tone, ...readChoice({ typeId: type.id, repo: shown }) }));
};

// ── Acts ──

/** @param {{ repo: string, id: string } | null} value */
const writeOrderSet = (value) => writeStore({ name: "githubOrderSet", value });
// Changes the filters or the text. A saved set they then match is in use, else the one before still is; with
// nothing left of them, none is.
/** @param {{ repo: string, change: () => void }} params */
const changeSearch = ({ repo, change }) => {
  const before = readOrderView(repo);
  change();
  const id = readSets(repo).active?.id ?? (canSaveSet({ filters: readFilters(repo), text: readText(repo) }) ? before : NO_SET);
  writeOrderSet(id === NO_SET ? null : { repo, id });
};

/** @param {(filters: import("../model/githubFilters.js").GithubFilters) => import("../model/githubFilters.js").GithubFilters} change */
const changeFilters = (change) => {
  const repo = readShownName();
  if (!repo) return;
  changeSearch({ repo, change: () => writeStore({ name: "githubFilters", value: { ...toRecord(readStore("githubFilters")), [repo]: change(readFilters(repo)) } }) });
  lookNow();
};

// The refresh button and Try again.
export const refreshGithub = () => {
  const repo = readShownName();
  if (repo && !isDemo()) forgetFresh({ repo });
};

// Which list a filter's options come from.
const OPTIONS_OF = /** @type {const} */ ({ authors: "people", assignees: "people", labels: "labels", teams: "teams" });
// Reads a filter's options again, now (its def's optionsStatus is "error").
/** @param {import("../model/githubFilters.js").GithubField} field */
export const retryGithubOptions = (field) => {
  const repo = readShownName();
  if (repo && !isDemo() && field in OPTIONS_OF) retryOptions({ repo, field: OPTIONS_OF[/** @type {keyof typeof OPTIONS_OF} */ (field)] });
};

// The people an open author or assignee list draws, in its order, those with the typed text only; [] as it
// closes. Their pictures load a few at a time. Cheap: call it as the list draws.
/** @param {string[]} logins */
export const requestGithubAvatars = (logins) => { if (!isDemo()) setShownPeople(logins); };

// Another repo ends the saved set's order; back in the first, the set counts again only while its filters are on.
/** @param {string} repo the shown one */
const endOrderSet = (repo) => { if ((readStore("githubOrderSet")?.repo ?? repo) !== repo) writeOrderSet(null); };

// Shows another repo until another agent is active, or for good when the tab does not follow it; the active agent's own is no pick.
/** @param {string} repo */
export const pickGithubRepo = (repo) => {
  const { active, agentRepo } = readRepos();
  writeStore({ name: repoStore(), value: { repo, agent: active.agent, isPick: repo !== agentRepo } });
  endOrderSet(repo);
  lookNow();
};

/** @param {{ repo: string, text: string }} params */
const writeText = ({ repo, text }) => writeStore({ name: "githubText", value: { repo, text } });

// As typed: GitHub is asked once it pauses.
/** @param {string} text */
export const setGithubText = (text) => {
  const repo = readShownName();
  if (!repo) return;
  markTyped();
  changeSearch({ repo, change: () => writeText({ repo, text }) });
};

// Another scope. Leaving a saved set drops all of it, its text too.
/** @param {string} scope */
export const pickGithubScope = (scope) => {
  const repo = readShownName();
  if (!repo) return;
  const hasActiveSet = readSets(repo).active !== null;
  if (hasActiveSet) writeText({ repo, text: "" });
  changeFilters((filters) => pickScope({ filters, scope, hasActiveSet }));
  if (hasActiveSet) writeOrderSet(null);
};
/** @param {{ field: import("../model/githubFilters.js").GithubField, value: string }} params */
export const pickGithubFilter = ({ field, value }) => changeFilters((filters) => pickFilter({ filters, field, value }));
/** @param {import("../model/githubFilters.js").GithubField} field */
export const clearGithubFilter = (field) => changeFilters((filters) => clearFilter({ filters, field }));
// Every filter and the typed text, the scope kept.
export const clearGithubFilters = () => {
  setGithubText("");
  changeFilters(clearFilters);
  writeOrderSet(null);
};

// The scope, the filters and the search's text under a name, for the shown repo; the same name (any case) is replaced. false: no name given, or no room for one more, which a toast says.
/** @param {string} name */
export const saveGithubSet = (name) => {
  const repo = readShownName();
  if (!repo || !name.trim()) return false;
  if (hasNoRoom({ saved: readSavedSets(), repo, name })) {
    showToast({ text: `Not saved: a repo keeps ${MAX_SETS_PER_TAB} saved filters. Remove one first` });
    return false;
  }
  const id = `${Date.now()}`;
  const from = readOrderView(repo);
  writeSavedSets(saveFilterSet({ saved: readSavedSets(), tab: toSetsKey(repo), name, filters: toSetFilters({ filters: readFilters(repo), text: readText(repo) }), id }));
  const isNew = readSets(repo).sets.some((s) => s.id === id);
  writeStore({ name: "githubOrder", value: copyOrder({ stored: readStore("githubOrder"), repo, view: id, from, isNew }) });
  writeOrderSet({ repo, id: readSets(repo).active?.id ?? id });
  return true;
};
// All of the set: one without a text empties the search.
/** @param {string} id */
export const useGithubSet = (id) => {
  const repo = readShownName();
  const set = repo ? readSets(repo).sets.find((s) => s.id === id) : null;
  if (!repo || !set) return;
  writeText({ repo, text: set.text });
  changeFilters(() => set.filters);
};
/** @param {string} id */
export const removeGithubSet = (id) => {
  const repo = readShownName();
  if (!repo) return;
  writeSavedSets(removeFilterSet({ saved: readSavedSets(), tab: toSetsKey(repo), id }));
  writeStore({ name: "githubOrder", value: dropOrder({ stored: readStore("githubOrder"), repo, view: id }) });
};

// Why a set keeps its old name; null once renamed.
/** @param {{ id: string, name: string }} params @returns {"empty" | "taken" | "missing" | null} */
export const renameGithubSet = ({ id, name }) => {
  const repo = readShownName();
  if (!repo) return "missing";
  const result = renameFilterSet({ saved: readSavedSets(), tab: toSetsKey(repo), id, name });
  if (result.status === "error") return result.reason;
  writeSavedSets(result.saved);
  return null;
};
// The set takes the scope, filters and text on screen; its name stays.
/** @param {string} id */
export const updateGithubSet = (id) => {
  const repo = readShownName();
  const set = repo ? readSets(repo).sets.find((s) => s.id === id) : null;
  if (set) saveGithubSet(set.name);
};

/** @param {import("../model/githubList.js").GithubGroupId} id */
export const toggleGithubGroup = (id) => {
  const fold = toRecord(readStore("githubFold"));
  writeStore({ name: "githubFold", value: { ...fold, [id]: fold[id] !== true } });
};

// Kept for the shown repo and the saved filter in use, changed since or not, or the list without one.
/** @param {{ id: import("../model/githubList.js").GithubGroupId, over: import("../model/githubList.js").GithubGroupId, edge: "before" | "after" }} params */
export const moveGithubSection = ({ id, over, edge }) => {
  const { repo, groups } = readGithub();
  if (!repo) return;
  writeStore({ name: "githubOrder", value: moveGroup({ stored: readStore("githubOrder"), repo: repo.repo, view: readOrderView(repo.repo), shown: groups.map((g) => g.id), id, over, edge }) });
};

/** @param {{ typeId: GithubTypeId, choice: string }} params choice: a skill's name, or "open". */
export const setGithubChoice = ({ typeId, choice }) => writeStore({ name: choicesStore(), value: setTypeChoice({ saved: readStore(choicesStore()), typeId, choice }) });

// Lists the skills again when they are old; the details dialog and Settings call it as they open.
export const requestGithubSkills = () => requestSkills({ repo: readRepos().shown });
// The pickers' skills: loading, ready, or error (never read yet; tried again soon by itself).
/** @returns {import("../model/githubFilters.js").OptionsStatus} */
export const readGithubSkillsStatus = () => (isDemo() ? "ready" : getSkillsStatus(readRepos().shown));
export const retryGithubSkills = () => { if (!isDemo()) retrySkills({ repo: readRepos().shown }); };

// The PR's news is seen: it goes back to its group. What someone does next is new again.
/** @param {string} id */
export const markGithubSeen = (id) => {
  const news = findRow(id)?.row.news;
  if (news?.isNew) writeStore({ name: seenStore(), value: markSeen({ stored: readStore(seenStore()), url: id, at: news.at, now: Date.now() }) });
};

/** @param {{ url: string, cx: any }} params */
export const openGithubUrl = ({ url, cx }) => {
  // A PR's id is its url; a comment's link has more after it.
  markGithubSeen(url.replace(/#.*$/, ""));
  // The demo's PRs are invented: their pages do not exist.
  if (isDemo()) showToast({ text: `Demo: opens ${url.replace(`${GITHUB_URL}/`, "")} on GitHub` });
  else cx.open_url(url);
};

const readReviewSkills = () => getReviewSkills(shared(OMNIA_SETTINGS_STORE));
/** @param {{ row: GithubRow, skill: string }} params */
const startSkill = ({ row, skill }) => {
  const { repos, active } = readRepos();
  startPrAgent({ pr: row.pr, skill, isReview: isReviewRun({ typeId: row.typeId, skill, reviewSkills: readReviewSkills() }), repos, activeSpace: active.space });
};
/** @param {import("../model/githubList.js").GithubAgent | null} agent */
const goToAgent = (agent) => {
  if (agent && putOnStage({ id: agent.id }).status === "unknown") showToast({ text: `${agent.name} is gone` });
};

// A row's button, and the details dialog's: go to the agent, run the type's skill, or open the page.
/** @param {{ id: string, cx: any }} params */
export const runGithubAction = ({ id, cx }) => {
  const found = findRow(id);
  if (!found) return;
  const { action, agent } = found.row;
  if (action.kind !== "starting") markGithubSeen(id);
  switch (action.kind) {
    case "agent":
      goToAgent(agent);
      return;
    case "open":
      openGithubUrl({ url: action.url, cx });
      return;
    case "run":
      if (action.skill) startSkill({ row: found.row, skill: action.skill });
      return;
    case "starting":
      return;
    default: {
      /** @type {never} */
      const unknownKind = action.kind;
      throw new Error(`unknown PR action: ${unknownKind}`);
    }
  }
};

// A row's ▾ menu, built when it is open. null: the PR is gone.
/** @param {string} id @returns {{ sections: import("../model/githubMenu.js").GithubMenuSection[] } | null} */
export const readGithubMenu = (id) => {
  const found = findRow(id);
  if (!found) return null;
  const { row, repo } = found;
  return { sections: getGithubMenu({
    row, choice: getTypeChoice({ saved: readStore(choicesStore()), typeId: row.typeId }), skills: repo.machine ? null : readSkillList(repo), isStarting: isStarting(row.pr.url),
  }) };
};

// New work on the PR's repo with the PR in its prompt; nothing starts until it is submitted.
/** @param {string} id */
export const openGithubNewWork = (id) => {
  const found = findRow(id);
  if (!found) return;
  markGithubSeen(id);
  openPrNewWork({ pr: found.row.pr, repo: found.repo });
};

// A picked item of it. A skill starts by the rules of the row's button.
/** @param {{ id: string, item: string, cx: any }} params */
export const runGithubMenuItem = ({ id, item, cx }) => {
  const row = findRow(id)?.row;
  if (!row) return;
  const { pr } = row;
  const skill = getMenuSkill(item);
  if (skill) {
    if (isStarting(pr.url)) return;
    markGithubSeen(id);
    startSkill({ row, skill });
    return;
  }
  /** @param {string} text */
  const copy = (text) => {
    cx.write_to_clipboard(text);
    showToast({ text: `Copied ${text}` });
  };
  switch (/** @type {import("../model/githubMenu.js").GithubMenuActId} */ (item)) {
    case "newWork":
      openGithubNewWork(id);
      return;
    case "open":
      openGithubUrl({ url: pr.url, cx });
      return;
    case "copyId":
      copy(`#${pr.number}`);
      return;
    case "copyLink":
      copy(pr.url);
      return;
    case "copyBranch":
      copy(pr.branch);
      return;
    case "details":
      openGithubDetails({ pr });
      return;
    default:
      throw new Error(`unknown PR menu item: ${item}`);
  }
};

// ── The watch ──

/** @param {number} count */
const writeCount = (count) => {
  const counts = toRecord(readStore("panelCounts"));
  if ((counts[TAB] ?? 0) !== count) writeStore({ name: "panelCounts", value: { ...counts, [TAB]: count } });
};

// gh44-omnia's sets, moved to the repos known once git has answered for every open one: those open, and
// those with filters kept. A set of an org none of them is in waits for its first repo.
const moveOldSets = () => {
  if (isDemo() || !isOn()) return;
  const waiting = readStore("githubSetsWaiting");
  if (waiting?.length === 0 || !arePlacesKnown()) return;
  const repos = [...new Set([...readRepos().repos.map((r) => r.repo), ...Object.keys(toRecord(readStore("githubFilters")))])];
  if (repos.length === 0) return;
  const moved = moveSets({ old: shared(SAVED_FILTERS_STORE), stored: readStore("githubSets"), waiting, repos });
  if (waiting && moved.waiting.length === waiting.length) return;
  writeStore({ name: "githubSets", value: moved.sets });
  writeStore({ name: "githubSetsWaiting", value: moved.waiting });
};

// Run once by the tab row: loads what is on screen, writes the icon's count, and keeps the shown repo
// for an agent without one, which also ends a pick once another agent is active.
/** @param {{ cx: any }} params */
export const startGithubWatch = ({ cx }) => startGithubLoads({
  cx,
  readWanted: () => {
    const { shown, active, repos } = readRepos();
    const repo = shown?.repo ?? "";
    const others = repos.filter((r) => r !== shown).map((r) => ({ repo: r.repo, filters: readFilters(r.repo) }));
    return { isOn: isOn(), isOpen: readOpenPanelTab()?.id === TAB, active: active.at, repo: shown, search: { filters: readFilters(repo), text: readText(repo) }, others };
  },
  onLook: () => {
    dropLostStarts();
    const { stored, shown } = readRepos();
    if (stored) writeStore({ name: repoStore(), value: stored });
    if (shown) endOrderSet(shown.repo);
    moveOldSets();
    if (!isDemo() && isOn() && readStore("githubSeen").since === null) writeStore({ name: "githubSeen", value: getSeen({ stored: null, now: Date.now() }) });
    writeCount(readNeedsCount());
  },
});

// The tab row's command: does what clicks here and in the dialogs asked for, as its own tasks.
/** @param {{ cx: any }} params */
export const runGithubWork = ({ cx }) => {
  // A dialog that kept the loads may have closed.
  if (!isDemo() && !isGithubLooked()) startGithubWatch({ cx });
  runQueuedPrStarts({ cx });
  runGithubLoads({ cx });
};
