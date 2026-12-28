// What the GitHub panel tab knows from gh and git, loaded by one owner: the tab row's copy
// (startGithubWatch), always shown. Module scope is shared by every copy, so the data lives here, and
// a bump of omnia.desk.githubRev draws the copies again. A look every second, without I/O, decides
// what is missing or old: the PRs that may need you while the GitHub switch is on, the shown list
// only while its tab is open. Nothing runs in demo mode or under `herdr-app check`. Thin.
import { exec, spaces, panes, terminals, checking } from "herdr";
import { loadOrgTeams, loadRepoLabels, loadRepoName, loadRepoUsers, toPullRequestPage } from "../lib/omnia/github.js";
import { toMessage } from "../lib/omnia/guards.js";
import { where } from "../lib/spaces/spaceGit.js";
import { LIST_SKILLS, readSkills } from "../lib/agents/skills.js";
import { getGithubListQuery, isGithubQuery } from "../model/githubFilters.js";
import { GITHUB_LIST_MAX, GITHUB_PAGE_SIZE, getGithubFailure, getNeedsMaxAge, getNeedsPageSize, getNeedsQuery, getRetryMs, getSearchDocument, withNodes } from "../model/githubQuery.js";
import { getGithubRepos, getPlaceKey } from "../model/githubRepos.js";
import { readRepoPlace } from "./git.js";
import { keepForRun } from "./runCache.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo, readWorld } from "./live.js";

/** @typedef {import("../model/githubTypes.js").GithubPr} GithubPr */
/** @typedef {import("../model/githubRepos.js").GithubRepo} GithubRepo */
/** @typedef {{ reason: import("../model/githubQuery.js").GithubFailure, message: string }} GithubError */
// cost: the rate-limit points the last load took. prs null: never loaded. A failed refresh keeps the last ones beside its error.
/** @typedef {{ prs: GithubPr[] | null, total: number, hasMore: boolean, error: GithubError | null, failures: number, at: number, cost: number }} GithubEntry */
/** @typedef {{ filters: import("../model/githubFilters.js").GithubFilters, text: string }} GithubSearch */

const TICK_MS = 1_000;
// How old a list gets: with the tab open as in gh44-omnia, and the count alone while it is closed.
const REFRESH_MS = 120_000;
const REFRESH_CLOSED_MS = 300_000;
// Opening the tab or switching repo loads again what is older than this.
const REOPEN_MS = 30_000;
// Typing asks GitHub once it pauses this long.
const TYPING_MS = 700;
// A folder without a GitHub repo is asked about again this late.
const NO_REPO_RETRY_MS = 60_000;
const SKILLS_REFRESH_MS = 300_000;
const GH_TIMEOUT_MS = 60_000;
const SKILLS_TIMEOUT_MS = 10_000;
const CACHE_LIMIT = 30;

/** @type {Map<string, GithubEntry>} */
const cache = new Map();
/** @type {Set<string>} */
const inflight = new Set();
/** @type {Record<string, import("../model/githubRepos.js").RepoPlace & { at: number }>} */
const places = {};
/** @type {Map<string, { users: { login: string, name: string }[], labels: string[] }>} */
const repoMeta = new Map();
/** @type {Map<string, { value: string, label: string, isMine: boolean }[]>} */
const orgTeams = new Map();
// skills null: read, and it failed.
/** @type {Map<string, { skills: { name: string, description: string }[] | null, at: number }>} */
const skillLists = new Map();
/** @type {string | null} */
let login = null;
/** @type {{ repo: string, entry: GithubEntry } | null} */
let lastList = null;
let typedAt = 0;
/** @type {any} */
let owner = null;

export const bumpGithub = () => writeStore({ name: "githubRev", value: Number(readStore("githubRev") ?? 0) + 1 });

// The owner's context, so work a closing dialog starts outlives it; the caller's own before the owner runs.
/** @param {any} cx */
export const getGithubCx = (cx) => owner ?? cx;

/** @param {string} repo */
const getNeedsKey = (repo) => `needs|${repo}`;
/** @param {string} repo @param {string} query */
const getListKey = (repo, query) => `list|${repo}|${query}`;

// ── What is known, for reading ──

export const getGithubLogin = () => login;
/** @param {string} repo */
export const getTeams = (repo) => orgTeams.get(repo.split("/")[0]) ?? [];
/** @param {string} repo */
export const getRepoMeta = (repo) => repoMeta.get(repo) ?? { users: [], labels: [] };
/** @param {string} repo @returns {GithubEntry | null} */
export const getNeedsEntry = (repo) => cache.get(getNeedsKey(repo)) ?? null;
/** @param {GithubRepo | null} repo null: not listed yet. */
export const getSkills = (repo) => skillLists.get(getSkillsFolder(repo))?.skills ?? null;

// The skills of ~/.claude and of a repo's local checkout.
/** @param {GithubRepo | null} repo */
const getSkillsFolder = (repo) => (repo?.main && !repo.machine ? repo.main : "");

// The open spaces, each with the folder it works in.
/** @returns {import("../model/githubRepos.js").RepoSpaceInput[]} */
const readSpaceFolders = () => {
  const shown = panes() ?? [];
  return /** @type {any[]} */ (spaces() ?? []).flatMap((s) => {
    const [machine, folder] = JSON.parse(where(s, shown));
    return folder ? [{ id: String(s.id), folder, machine, branch: s.branch ?? null }] : [];
  });
};

// The folder an agent or terminal works in, its space's when it names none of its own.
/** @param {{ id: string, space: string | null }} params @returns {import("../model/githubRepos.js").FolderAt | null} */
export const readFolderOf = ({ id, space }) => {
  const pane = /** @type {any[]} */ (panes() ?? []).find((p) => p.terminal === id);
  const home = /** @type {any[]} */ (spaces() ?? []).find((s) => (pane ? (s.tabs ?? []).some((/** @type {any} */ t) => t.id === pane.tab) : s.id === space));
  const folder = pane?.cwd || /** @type {any[]} */ (terminals() ?? []).find((t) => t.address === id)?.cwd;
  return folder ? { folder, machine: home?.machine ?? null } : readFolderOfSpace(home?.id ?? space);
};

/** @param {string | null} id @returns {import("../model/githubRepos.js").FolderAt | null} */
export const readFolderOfSpace = (id) => {
  const space = readSpaceFolders().find((s) => s.id === id);
  return space ? { folder: space.folder, machine: space.machine } : null;
};

// Every agent's folder, by agent: asked about ahead, so another agent's repo shows at once.
const readAgentFolders = () => keepForRun("githubAgentFolders", () => new Map(readWorld().members.map((m) => [m.id, readFolderOf(m)])));

export const readFolderRepos = () => getGithubRepos({ spaces: readSpaceFolders(), folders: [...readAgentFolders().values()].filter((f) => f !== null), places });

// The GitHub repo an agent's folder is a linked worktree of; null in a main checkout, or outside one.
/** @param {string} id @returns {string | null} */
export const getWorktreeOf = (id) => {
  const at = readAgentFolders().get(id);
  const place = at ? getPlace(at) : null;
  return place?.isLinked ? place.repo : null;
};

// What git said about a folder; undefined: not asked yet.
/** @param {import("../model/githubRepos.js").FolderAt} at @returns {import("../model/githubRepos.js").RepoPlace | undefined} */
export const getPlace = (at) => places[getPlaceKey(at)];

// The entry the search asks for, and whether its query holds the typed words. Every match of the
// filters loaded: the words match here, so typing asks GitHub nothing.
/** @param {{ repo: string } & GithubSearch} params */
const getWanted = ({ repo, filters, text }) => {
  const baseKey = getListKey(repo, getGithubListQuery({ repo, filters, text: "", isComplete: true }));
  const base = cache.get(baseKey);
  const isTextInQuery = text.trim() !== "" && (isGithubQuery(text) || base?.hasMore === true);
  const query = getGithubListQuery({ repo, filters, text, isComplete: !isTextInQuery });
  return { key: isTextInQuery ? getListKey(repo, query) : baseKey, query, isTextInQuery };
};

// The list to show: the wanted one, else the repo's last while the wanted one loads.
/** @param {{ repo: string } & GithubSearch} params @returns {{ entry: GithubEntry | null, isTextInQuery: boolean, isLoading: boolean }} */
export const getListEntry = (params) => {
  const { key, isTextInQuery } = getWanted(params);
  const entry = cache.get(key) ?? null;
  const isLoading = inflight.has(key) || inflight.has(getNeedsKey(params.repo));
  if (entry?.prs || entry?.error) return { entry, isTextInQuery, isLoading };
  return { entry: lastList?.repo === params.repo ? lastList.entry : null, isTextInQuery: false, isLoading: true };
};

// ── Loading ──

/** @param {string} key @param {GithubEntry} entry */
const keep = (key, entry) => {
  cache.delete(key);
  cache.set(key, entry);
  for (const old of cache.keys()) {
    if (cache.size <= CACHE_LIMIT) return;
    if (!old.startsWith("needs|")) cache.delete(old);
  }
};

// Every PR of a query, a page at a time, up to GITHUB_LIST_MAX.
/** @param {{ query: string, hasComments: boolean, pageSize: number }} params @returns {Promise<{ status: "success", prs: GithubPr[], total: number, hasMore: boolean, cost: number } | { status: "error", error: GithubError }>} */
const loadPrs = async ({ query, hasComments, pageSize }) => {
  let cost = 0;
  /** @type {GithubPr[]} */
  const prs = [];
  /** @type {string | null} */
  let after = null;
  for (;;) {
    const args = ["api", "graphql", "-f", `query=${getSearchDocument({ hasComments })}`, "-f", `q=${query}`, "-F", `first=${after ? GITHUB_PAGE_SIZE : pageSize}`, ...(after ? ["-f", `after=${after}`] : [])];
    try {
      const r = await exec("gh", args, { timeout: GH_TIMEOUT_MS });
      if (r.code !== 0) return { status: "error", error: getGithubFailure({ text: r.stderr || r.stdout }) };
      const { data } = JSON.parse(r.stdout);
      login = data.viewer?.login ?? login;
      cost += data.rateLimit?.cost ?? 0;
      const page = toPullRequestPage(data);
      const seen = new Set(prs.map((pr) => pr.id));
      prs.push(...withNodes({ prs: page.items, nodes: data.search.nodes, login }).filter((pr) => !seen.has(pr.id)));
      if (!page.hasMore || prs.length >= GITHUB_LIST_MAX) return { status: "success", prs, total: page.total, hasMore: page.hasMore, cost };
      after = page.cursor;
    } catch (error) {
      return { status: "error", error: getGithubFailure({ text: toMessage(error), isThrown: true }) };
    }
  }
};

/** @param {{ entry: GithubEntry | undefined, maxAge: number }} params */
const isFresh = ({ entry, maxAge }) => {
  if (!entry) return false;
  const lasts = entry.error ? getRetryMs({ reason: entry.error.reason, failures: entry.failures }) : maxAge;
  return Date.now() - entry.at < lasts;
};

// Loads a query unless it is fresh or already loading. A failed refresh keeps the last PRs.
/** @param {{ cx: any, key: string, query: string, hasComments: boolean, maxAge: number }} params */
const ensurePrs = ({ cx, key, query, hasComments, maxAge }) => {
  if (inflight.has(key) || isFresh({ entry: cache.get(key), maxAge })) return;
  inflight.add(key);
  bumpGithub();
  cx.spawn(async () => {
    try {
      const result = await loadPrs({ query, hasComments, pageSize: hasComments ? getNeedsPageSize(cache.get(key)?.prs ? cache.get(key)?.total ?? null : null) : GITHUB_PAGE_SIZE });
      const old = cache.get(key);
      keep(key, result.status === "success"
        ? { prs: result.prs, total: result.total, hasMore: result.hasMore, error: null, failures: 0, at: Date.now(), cost: result.cost }
        : { prs: old?.prs ?? null, total: old?.total ?? 0, hasMore: old?.hasMore ?? false, error: result.error, failures: (old?.failures ?? 0) + 1, at: Date.now(), cost: old?.cost ?? 0 });
    } finally {
      inflight.delete(key);
      bumpGithub();
    }
  });
};

// Runs a one-off read once at a time; its result is drawn when it lands.
/** @param {{ cx: any, key: string, load: () => Promise<void> }} params */
const ensureOnce = ({ cx, key, load }) => {
  if (inflight.has(key)) return;
  inflight.add(key);
  cx.spawn(async () => {
    try {
      await load();
    } catch (error) {
      console.log(`gh44-desk: github ${key} not read: ${error}`);
    } finally {
      inflight.delete(key);
      bumpGithub();
    }
  });
};

// Which GitHub repo each space's, each agent's and the active folder is in, asked once per folder.
/** @param {{ cx: any, active: import("../model/githubRepos.js").FolderAt | null }} params */
const ensurePlaces = ({ cx, active }) => {
  for (const at of [active, ...readSpaceFolders(), ...readAgentFolders().values()]) {
    if (!at) continue;
    const { folder, machine } = at;
    const key = getPlaceKey({ folder, machine });
    const known = places[key];
    if (known && (known.repo || Date.now() - known.at < NO_REPO_RETRY_MS)) continue;
    ensureOnce({
      cx, key: `place|${key}`,
      load: async () => {
        /** @type {import("../model/githubRepos.js").RepoPlace} */
        let place = { repo: null, common: null, isLinked: false };
        try {
          const git = await readRepoPlace({ cwd: folder, on: machine });
          const common = git.repo ? JSON.parse(git.repo)[1] : null;
          // Another folder of the same repo names it without a call.
          const known = Object.entries(places).find(([other, p]) => p.repo && p.common === common && JSON.parse(other)[0] === machine)?.[1].repo;
          place = { repo: common ? known ?? (await loadRepoName({ folder, machine: machine ?? undefined }) || null) : null, common, isLinked: git.isLinked };
        } finally {
          places[key] = { ...place, at: Date.now() };
        }
      },
    });
  }
};

/** @param {{ cx: any, repo: GithubRepo | null }} params */
const ensureSkills = ({ cx, repo }) => {
  const folder = getSkillsFolder(repo);
  if (Date.now() - (skillLists.get(folder)?.at ?? 0) < SKILLS_REFRESH_MS) return;
  ensureOnce({
    cx, key: `skills|${folder}`,
    load: async () => {
      // A failed read keeps the last list and waits as long as a good one.
      let skills = skillLists.get(folder)?.skills ?? null;
      try {
        const r = await exec("sh", ["-c", LIST_SKILLS, folder], { timeout: SKILLS_TIMEOUT_MS });
        if (r.code === 0) skills = readSkills(r.stdout);
      } finally {
        skillLists.set(folder, { skills, at: Date.now() });
      }
    },
  });
};

// The people and labels the filters offer, once per repo.
/** @param {{ cx: any, repo: string }} params */
const ensureRepoMeta = ({ cx, repo }) => {
  const at = readFolderRepos().find((r) => r.repo === repo)?.at;
  if (!repoMeta.has(repo) && at) {
    ensureOnce({
      cx, key: `meta|${repo}`,
      load: async () => {
        const [labels, users] = await Promise.all([loadRepoLabels({ folder: at.folder, machine: at.machine ?? undefined }), loadRepoUsers({ repo, machine: undefined })]);
        repoMeta.set(repo, { labels, users });
      },
    });
  }
};

// The org's teams, mine marked: whose requests are for me, and "For your team".
/** @param {{ cx: any, repo: string }} params */
const ensureTeams = ({ cx, repo }) => {
  const org = repo.split("/")[0];
  const me = login;
  if (me && !orgTeams.has(org)) ensureOnce({ cx, key: `teams|${org}`, load: async () => { orgTeams.set(org, await loadOrgTeams({ org, login: me })); } });
};

// ── Asked for by a click ──

// Everything the shown repo has is loaded again at the next look, now.
/** @param {{ repo: string }} params */
export const forgetFresh = ({ repo }) => {
  for (const [key, entry] of cache) if (key.startsWith(`list|${repo}|`) || key === getNeedsKey(repo)) cache.set(key, { ...entry, error: null, at: 0 });
  repoMeta.delete(repo);
  orgTeams.delete(repo.split("/")[0]);
  skillLists.clear();
  lookNow();
};

export const markTyped = () => { typedAt = Date.now(); };

/** @type {((cx: any) => void) | null} */
let look = null;
export const lookNow = () => { if (owner && look && !isDemo()) look(owner); };

// The skills for Settings, whose dialog may open with the panel closed.
/** @param {{ repo: GithubRepo | null }} params */
export const requestSkills = ({ repo }) => { if (owner && !isDemo()) ensureSkills({ cx: owner, repo }); };

// ── The owner ──

/**
 * @typedef {{ isOn: boolean, isOpen: boolean, active: import("../model/githubRepos.js").FolderAt | null, repo: GithubRepo | null, search: GithubSearch }} GithubWanted
 */
// readWanted: what is on screen now. onLook: after each look, for the count and the shown repo.
/** @param {{ cx: any, readWanted: () => GithubWanted, onLook: () => void }} params */
export const startGithubLoads = ({ cx, readWanted, onLook }) => {
  if (checking()) return;
  let shownBefore = "";
  look = (cx) => {
    const { isOn, isOpen, active, repo, search } = readWanted();
    if (!isOn) return;
    ensurePlaces({ cx, active });
    if (!repo) return;
    const name = repo.repo;
    const shown = isOpen ? name : "";
    const isNewlyShown = shown !== "" && shown !== shownBefore;
    shownBefore = shown;
    const maxAge = isNewlyShown ? REOPEN_MS : isOpen ? REFRESH_MS : REFRESH_CLOSED_MS;
    ensurePrs({ cx, key: getNeedsKey(name), query: getNeedsQuery(name), hasComments: true, maxAge: getNeedsMaxAge({ cost: cache.get(getNeedsKey(name))?.cost ?? 0, maxAge }) });
    ensureTeams({ cx, repo: name });
    ensureSkills({ cx, repo });
    if (!isOpen) return;
    const wanted = getWanted({ repo: name, ...search });
    const entry = cache.get(wanted.key);
    if (entry?.prs) lastList = { repo: name, entry };
    if (!wanted.isTextInQuery || Date.now() - typedAt > TYPING_MS) ensurePrs({ cx, key: wanted.key, query: wanted.query, hasComments: false, maxAge });
    ensureRepoMeta({ cx, repo: name });
  };
  // The last owner's loads ended with its copy, and may not have said so.
  inflight.clear();
  owner = cx;
  cx.spawn(async (/** @type {any} */ cx) => {
    for (;;) {
      try {
        if (!isDemo()) look?.(cx);
        onLook();
      } catch (error) {
        console.log(`gh44-desk: github look skipped: ${error}`);
      }
      await cx.sleep(TICK_MS);
    }
  });
};
