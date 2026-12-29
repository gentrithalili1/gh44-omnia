// What the GitHub panel tab knows from gh and git, loaded by one owner: the tab row's copy
// (startGithubWatch), always shown. The data is shared by every copy and build (io/buildShared.js), and
// a bump of omnia.desk.githubRev draws the copies again. A look every second, without I/O, decides
// what is missing or old, while the GitHub switch is on: the PRs that may need you, the shown list, and
// then, one after another, the lists of every other open repo, so a first switch shows its list at
// once. The last lists are also on disk (model/githubStored.js), for a restart. Nothing runs in demo mode or under `herdr-app check`. Thin.
import { exec, run, spaces, panes, terminals, checking, appHome, readTextFile, writeTextFile } from "herdr";
import { loadRepoName, toPullRequestPage } from "../lib/omnia/github.js";
import { toMessage } from "../lib/omnia/guards.js";
import { where } from "../lib/spaces/spaceGit.js";
import { LIST_SKILLS, readSkills } from "../lib/agents/skills.js";
import { getGithubListQuery, isGithubQuery } from "../model/githubFilters.js";
import { GITHUB_LIST_MAX, GITHUB_PAGE_SIZE, getGithubFailure, getNeedsMaxAge, getNeedsPageSize, getNeedsQuery, getOthersMaxAge, getRetryMs, getSearchDocument, withDetails, withNodes } from "../model/githubQuery.js";
import { OPTION_FIELDS, SKILLS_FILE, STORED_DAYS, getStoredName, isStoredFile, readStoredSkills, readStoredText, toStoredSkills, toStoredText } from "../model/githubStored.js";
import { getPrNews } from "../model/githubNews.js";
import { getGithubRepos, getPlaceKey } from "../model/githubRepos.js";
import { keepShared } from "./buildShared.js";
import { readRepoPlace } from "./git.js";
import { getMissingPeople, getShownPeople, loadAvatars } from "./githubAvatars.js";
import { loadLabels, loadPeople, loadTeams } from "./githubOptions.js";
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
// Without a tick this long nothing loads any more.
const BEAT_LOST_MS = 5_000;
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
// A load cut off with its view counts as running no longer than this.
const LOAD_LOST_MS = 180_000;
const SKILLS_TIMEOUT_MS = 10_000;
// Lists of a search or of filters no longer on that are kept.
const CACHE_LIMIT = 30;
const CLEAN_EVERY_MS = 86_400_000;
// Teams, labels and people change rarely.
const OPTIONS_REFRESH_MS = 6 * 3_600_000;
// Whose news it is does not hang on what was seen.
const ANY_SEEN = { since: "", prs: {} };
const STORED_DIR = "data/gh44-desk/github";

/**
 * What was loaded, by whom and what runs, for every build of Desk (io/buildShared.js).
 * inflight: what loads now, since when (isLoadingKey); askedFor: of those, the ones a refresh the person asked for waits on.
 * optionLists: the filters' lists, by getOptionsKey, and the skills, by getSkillsKey. items null: never read; failures: failed reads since the last good one.
 * savedKeys: the key of each repo's list with its saved filters and no typed text, the one its file keeps.
 * storedRead: repos whose file was read; storedTexts: what each file holds; unsaved: the ones with something newer to write.
 * refreshAsked, skillsAsked: asked for by a click, until the tab row does it (runGithubLoads).
 * isStoring: off with the GitHub switch, and then the files go. beatAt: the owner's last tick.
 * @typedef {{ cache: Map<string, GithubEntry>, inflight: Map<string, number>, askedFor: Set<string>, places: Record<string, import("../model/githubRepos.js").RepoPlace & { at: number }>,
 *   optionLists: Map<string, { items: any[] | null, at: number, failures: number }>, savedKeys: Map<string, string>, storedRead: Set<string>, storedTexts: Map<string, string | null>, unsaved: Set<string>,
 *   login: string | null, lastList: { repo: string, entry: GithubEntry } | null, typedAt: number, isStoredDirReady: boolean, isStoring: boolean, isStoredCleared: boolean, cleanedAt: number,
 *   isSkillsFileRead: boolean, isSkillsUnsaved: boolean, skillsText: string | null, owner: any, look: ((cx: any) => void) | null, beatAt: number,
 *   refreshAsked: string | null, skillsAsked: { repo: GithubRepo | null } | null }} GithubMemory
 */
// Another number once GithubPr, GithubEntry or a field changes its shape: the new build then loads its own.
const mem = keepShared("githubLoad2", () => /** @type {GithubMemory} */ ({
  cache: new Map(), inflight: new Map(), askedFor: new Set(), places: {}, optionLists: new Map(), savedKeys: new Map(), storedRead: new Set(), storedTexts: new Map(), unsaved: new Set(),
  login: null, lastList: null, typedAt: 0, isStoredDirReady: false, isStoring: false, isStoredCleared: false, cleanedAt: 0,
  isSkillsFileRead: false, isSkillsUnsaved: false, skillsText: null, owner: null, look: null, beatAt: 0, refreshAsked: null, skillsAsked: null,
}));
const { cache, inflight, askedFor, places, optionLists, savedKeys, storedRead, storedTexts, unsaved } = mem;

export const bumpGithub = () => writeStore({ name: "githubRev", value: Number(readStore("githubRev") ?? 0) + 1 });

// Herdr ends a task with the view whose call started it, whatever cx it was started on. So a click starts
// nothing itself: it says what it wants in shared memory, and this command has the tab row do it.
export const askGithubWork = () => { run("gh44-desk.githubWork"); };

/** @param {string} key */
const isLoadingKey = (key) => Date.now() - (inflight.get(key) ?? 0) < LOAD_LOST_MS;
// Marks a load as running; gives what ends it, which leaves a later load of the same alone.
/** @param {string} key */
const beginLoad = (key) => {
  const at = Date.now();
  inflight.set(key, at);
  return () => {
    if (inflight.get(key) !== at) return;
    inflight.delete(key);
    askedFor.delete(key);
  };
};

/** @param {string} repo */
const getNeedsKey = (repo) => `needs|${repo}`;
/** @param {string} repo @param {string} query */
const getListKey = (repo, query) => `list|${repo}|${query}`;

// ── What is known, for reading ──

export const getGithubLogin = () => mem.login;
/** @typedef {"teams" | "labels" | "people"} OptionsField */
const TEAMS_KEY = "teams|";
// Teams are the org's, so its repos share them.
/** @param {{ repo: string, field: OptionsField }} params */
const getOptionsKey = ({ repo, field }) => `${field}|${field === "teams" ? repo.split("/")[0] : repo}`;
/** @param {string} repo @returns {import("./githubOptions.js").TeamOption[]} */
export const getTeams = (repo) => optionLists.get(getOptionsKey({ repo, field: "teams" }))?.items ?? [];
/** @param {string} repo @returns {{ users: import("./githubOptions.js").PersonOption[], labels: string[] }} */
export const getRepoMeta = (repo) => ({
  users: optionLists.get(getOptionsKey({ repo, field: "people" }))?.items ?? [], labels: optionLists.get(getOptionsKey({ repo, field: "labels" }))?.items ?? [],
});
// ready: read, now or before a failure, so an empty list is really empty. error: never read yet, and tried again soon.
/** @param {{ repo: string, field: OptionsField }} params @returns {import("../model/githubFilters.js").OptionsStatus} */
export const getOptionsStatus = ({ repo, field }) => {
  const list = optionLists.get(getOptionsKey({ repo, field }));
  if (list?.items) return "ready";
  return list ? "error" : "loading";
};
/** @param {string} repo @returns {GithubEntry | null} */
export const getNeedsEntry = (repo) => cache.get(getNeedsKey(repo)) ?? null;

/** @typedef {import("../lib/agents/skills.js").Skill} Skill */
/** @param {string} folder "": the user's own skills alone. */
const getSkillsKey = (folder) => `skills|${folder}`;
/** @param {string} folder @returns {Skill[] | null} */
const getSkillsOf = (folder) => optionLists.get(getSkillsKey(folder))?.items ?? null;
// The user's own skills and the repo's; null: not listed yet.
/** @param {GithubRepo | null} repo @returns {Skill[] | null} */
export const getSkills = (repo) => getSkillsOf(getSkillsFolder(repo));
// The same for a picker: the user's own alone while the repo's are not listed.
/** @param {GithubRepo | null} repo @returns {Skill[] | null} */
export const getKnownSkills = (repo) => getSkills(repo) ?? getSkillsOf("");
/** @param {GithubRepo | null} repo @returns {import("../model/githubFilters.js").OptionsStatus} */
export const getSkillsStatus = (repo) => {
  if (getKnownSkills(repo)) return "ready";
  return [getSkillsFolder(repo), ""].some((folder) => optionLists.has(getSkillsKey(folder))) ? "error" : "loading";
};

// A repo's local checkout, whose skills count beside those of ~/.claude.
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

// Whether git has answered for every open space's and agent's folder.
export const arePlacesKnown = () => {
  const folders = [...readSpaceFolders(), ...readAgentFolders().values()].filter((at) => at !== null);
  return folders.length > 0 && folders.every((at) => getPlace(at) !== undefined);
};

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

// The list to show; entry null: GitHub has not answered this search yet.
/** @param {{ repo: string } & GithubSearch} params @returns {{ entry: GithubEntry | null, isTextInQuery: boolean, isLoading: boolean }} */
export const getListEntry = (params) => {
  const { key, isTextInQuery } = getWanted(params);
  return { entry: cache.get(key) ?? null, isTextInQuery, isLoading: isLoadingKey(key) || isLoadingKey(getNeedsKey(params.repo)) };
};

// A PR from the newest list of its repo that has it, whatever its search: one on screen a moment ago stays known.
/** @param {{ repo: string, id: string }} params @returns {GithubPr | null} */
export const getKnownPr = ({ repo, id }) => {
  const lists = [...cache].filter(([key]) => key === getNeedsKey(repo) || key.startsWith(getListKey(repo, ""))).map(([, entry]) => entry).sort((a, b) => b.at - a.at);
  for (const { prs } of lists) {
    const pr = prs?.find((p) => p.id === id);
    if (pr) return pr;
  }
  return null;
};

// The repo's last list, whatever its search: the filters keep its people and labels while another loads.
/** @param {string} repo @returns {GithubPr[]} */
export const getLastPrs = (repo) => (mem.lastList?.repo === repo ? mem.lastList.entry.prs ?? [] : []);

// Whether a refresh the person asked for still runs in the repo; one Desk starts by itself never counts.
/** @param {string} repo */
export const isUserRefreshing = (repo) => mem.refreshAsked === repo || [...askedFor].some((key) => isLoadingKey(key) && (key === getNeedsKey(repo) || key.startsWith(getListKey(repo, ""))));

// ── Loading ──

// Every repo's own two lists stay whatever the limit: one that went would load again at once and push out the next.
/** @param {string} key @param {GithubEntry} entry */
const keep = (key, entry) => {
  cache.delete(key);
  cache.set(key, entry);
  const own = new Set(savedKeys.values());
  const spare = [...cache.keys()].filter((k) => !k.startsWith("needs|") && !own.has(k));
  for (const old of spare.slice(0, Math.max(0, spare.length - CACHE_LIMIT))) cache.delete(old);
};

// Whose gh it is, from every answer. Another account sees other PRs, teams and news: the last one's go.
/** @param {string | undefined} viewer */
const noteLogin = (viewer) => {
  if (!viewer || viewer === mem.login) return;
  if (mem.login !== null) {
    cache.clear();
    mem.lastList = null;
    for (const key of [...optionLists.keys()]) if (key.startsWith(TEAMS_KEY)) optionLists.delete(key);
  }
  mem.login = viewer;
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
      noteLogin(data.viewer?.login);
      cost += data.rateLimit?.cost ?? 0;
      const page = toPullRequestPage(data);
      const seen = new Set(prs.map((pr) => pr.id));
      prs.push(...withNodes({ prs: page.items, nodes: data.search.nodes, login: mem.login }).filter((pr) => !seen.has(pr.id)));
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

// Loads a query unless it is fresh or already loading; true: it started. A failed refresh keeps the last PRs.
/** @param {{ cx: any, repo: string, key: string, query: string, hasComments: boolean, maxAge: number }} params */
const ensurePrs = ({ cx, repo, key, query, hasComments, maxAge }) => {
  if (isLoadingKey(key) || isFresh({ entry: cache.get(key), maxAge })) return false;
  const end = beginLoad(key);
  bumpGithub();
  cx.spawn(async () => {
    try {
      const result = await loadPrs({ query, hasComments, pageSize: hasComments ? getNeedsPageSize(cache.get(key)?.prs ? cache.get(key)?.total ?? null : null) : GITHUB_PAGE_SIZE });
      const old = cache.get(key);
      keep(key, result.status === "success"
        ? { prs: result.prs, total: result.total, hasMore: result.hasMore, error: null, failures: 0, at: Date.now(), cost: result.cost }
        : { prs: old?.prs ?? null, total: old?.total ?? 0, hasMore: old?.hasMore ?? false, error: result.error, failures: (old?.failures ?? 0) + 1, at: Date.now(), cost: old?.cost ?? 0 });
      if (result.status === "success" && (hasComments || key === savedKeys.get(repo))) save({ cx, repo });
    } finally {
      end();
      bumpGithub();
      // The next one without waiting for the tick; a failed one waits its time.
      look(cx);
    }
  });
  return true;
};

// Runs a one-off piece of work once at a time; its result is drawn when it lands. isQuiet: nothing to draw.
/** @param {{ cx: any, key: string, load: () => Promise<void>, isQuiet?: boolean }} params */
const ensureOnce = ({ cx, key, load, isQuiet = false }) => {
  if (isLoadingKey(key)) return;
  const end = beginLoad(key);
  cx.spawn(async () => {
    try {
      await load();
    } catch (error) {
      console.log(`gh44-desk: github ${key} failed: ${error}`);
    } finally {
      end();
      if (!isQuiet) bumpGithub();
    }
  });
};

// ── On disk ──

/** @param {string} repo */
const getStoredPath = (repo) => `${appHome()}/${STORED_DIR}/${getStoredName(repo)}`;
const getSkillsPath = () => `${appHome()}/${STORED_DIR}/${SKILLS_FILE}`;

// A repo's last lists from before the restart, read once and before anything of it loads. They keep
// their age, so an old one loads again behind what shows. true: read.
/** @param {{ cx: any, repo: string }} params */
const ensureStored = ({ cx, repo }) => {
  if (storedRead.has(repo)) return true;
  ensureOnce({
    cx, key: `stored|${repo}`,
    load: async () => {
      try {
        const text = await readTextFile(getStoredPath(repo));
        storedTexts.set(repo, text);
        const stored = readStoredText({ repo, text });
        if (!stored) return;
        mem.login ??= stored.login;
        const isMine = stored.login === mem.login;
        for (const field of OPTION_FIELDS) {
          if (field === "teams" && !isMine) continue;
          const key = getOptionsKey({ repo, field });
          const list = stored.options[field];
          if (list && !optionLists.get(key)?.items) optionLists.set(key, { ...list, failures: 0 });
        }
        for (const [key, entry] of /** @type {const} */ ([[getNeedsKey(repo), stored.needs], [stored.list?.key, stored.list?.entry]])) {
          if (isMine && key && entry && !cache.has(key)) keep(key, { ...entry, error: null, failures: 0 });
        }
      } finally {
        storedRead.add(repo);
        look(cx);
      }
    },
  });
  return false;
};

/** @param {{ repo: string, field: OptionsField }} params */
const toKeptOptions = ({ repo, field }) => {
  const list = optionLists.get(getOptionsKey({ repo, field }));
  return list?.items ? { items: list.items, at: list.at } : null;
};

// Only the person's own account may read it: it holds private repos' PR titles.
const makeStoredDir = async () => {
  if (mem.isStoredDirReady) return;
  const dir = `${appHome()}/${STORED_DIR}`;
  await exec("mkdir", ["-p", dir]);
  await exec("chmod", ["700", dir]);
  mem.isStoredDirReady = true;
};

/** @param {{ path: string, text: string, before: string | null }} params */
const replaceText = async ({ path, text, before }) => {
  try {
    await writeTextFile(path, text, before);
  } catch {
    // Another writer: write over what is there.
    await writeTextFile(path, text, await readTextFile(path));
  }
  return text;
};

/** @param {string} repo */
const writeStored = async (repo) => {
  const key = savedKeys.get(repo);
  /** @param {GithubEntry | undefined} entry */
  const toKept = (entry) => (entry?.prs ? { prs: entry.prs, total: entry.total, hasMore: entry.hasMore, at: entry.at, cost: entry.cost } : null);
  const list = toKept(key ? cache.get(key) : undefined);
  const text = toStoredText({ repo, login: mem.login, options: Object.fromEntries(OPTION_FIELDS.map((field) => [field, toKeptOptions({ repo, field })])), needs: toKept(cache.get(getNeedsKey(repo))), list: key && list ? { key, entry: list } : null });
  if (text === null) return;
  await makeStoredDir();
  storedTexts.set(repo, await replaceText({ path: getStoredPath(repo), text, before: storedTexts.get(repo) ?? null }));
};

// One write of a repo's file at a time; what loads meanwhile is written after it.
/** @param {{ cx: any, repo: string }} params */
const save = ({ cx, repo }) => {
  if (!mem.isStoring) return;
  unsaved.add(repo);
  ensureOnce({ cx, key: `save|${repo}`, isQuiet: true, load: async () => { while (unsaved.delete(repo)) if (mem.isStoring) await writeStored(repo); } });
};

// Deletes the files written here: all, or those of repos not open for STORED_DAYS.
/** @param {{ isAll: boolean }} params */
const removeStored = async ({ isAll }) => {
  const dir = `${appHome()}/${STORED_DIR}`;
  const r = await exec("find", [dir, "-maxdepth", "1", "-type", "f", "-name", "*.json", ...(isAll ? [] : ["-mtime", `+${STORED_DAYS}`])]);
  for (const path of r.code === 0 ? r.stdout.split("\n").filter(Boolean) : []) {
    const text = await readTextFile(path).catch(() => null);
    if (isStoredFile({ name: path.slice(dir.length + 1), text })) await exec("rm", ["-f", path]);
  }
};
// Once a day while the switch is on, and once when it goes off, after the last write.
/** @param {{ cx: any, isOn: boolean }} params */
const ensureStoredCleaned = ({ cx, isOn }) => {
  mem.isStoring = isOn;
  if (isOn) {
    mem.isStoredCleared = false;
    if (Date.now() - mem.cleanedAt < CLEAN_EVERY_MS) return;
    mem.cleanedAt = Date.now();
    ensureOnce({ cx, key: "clean", isQuiet: true, load: () => removeStored({ isAll: false }) });
    return;
  }
  if (mem.isStoredCleared || [...inflight.keys()].some((key) => isLoadingKey(key) && (key === "clean" || key.startsWith("save|")))) return;
  mem.isStoredCleared = true;
  ensureOnce({ cx, key: "clean", isQuiet: true, load: () => removeStored({ isAll: true }) });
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
          look(cx);
        }
      },
    });
  }
};

// The last skills from before the restart, once.
/** @param {any} cx */
const ensureStoredSkills = (cx) => {
  if (mem.isSkillsFileRead) return true;
  ensureOnce({
    cx, key: "stored|skills",
    load: async () => {
      try {
        mem.skillsText = await readTextFile(getSkillsPath());
        for (const [folder, list] of Object.entries(readStoredSkills(mem.skillsText))) {
          const key = getSkillsKey(folder);
          if (!optionLists.get(key)?.items) optionLists.set(key, { ...list, failures: 0 });
        }
      } finally {
        mem.isSkillsFileRead = true;
        look(cx);
      }
    },
  });
  return false;
};

const writeSkills = async () => {
  /** @type {Record<string, { items: Skill[], at: number }>} */
  const lists = {};
  for (const [key, { items, at }] of optionLists) if (items && key.startsWith(getSkillsKey(""))) lists[key.slice(getSkillsKey("").length)] = { items, at };
  await makeStoredDir();
  mem.skillsText = await replaceText({ path: getSkillsPath(), text: toStoredSkills(lists), before: mem.skillsText });
};

/** @param {any} cx */
const saveSkills = (cx) => {
  if (!mem.isStoring) return;
  mem.isSkillsUnsaved = true;
  ensureOnce({
    cx, key: "save|skills", isQuiet: true,
    load: async () => {
      while (mem.isSkillsUnsaved) {
        mem.isSkillsUnsaved = false;
        await writeSkills();
      }
    },
  });
};

// The user's own skills whatever repo shows, or none, and those with the repo's.
/** @param {{ cx: any, repo: GithubRepo | null }} params */
const ensureSkills = ({ cx, repo }) => {
  if (!ensureStoredSkills(cx)) return;
  for (const folder of new Set(["", getSkillsFolder(repo)])) {
    ensureOptions({
      cx, key: getSkillsKey(folder), maxAge: SKILLS_REFRESH_MS,
      load: async () => {
        const r = await exec("sh", ["-c", LIST_SKILLS, folder], { timeout: SKILLS_TIMEOUT_MS });
        if (r.code !== 0) throw new Error(r.stderr.trim() || `sh ended with ${r.code}`);
        return readSkills(r.stdout);
      },
      onLoad: () => saveSkills(cx),
    });
  }
};

// One of the filters' lists, or the skills, again when it is old. A failed read keeps the last one and
// is tried again soon, later after each failure.
/** @param {{ cx: any, key: string, load: () => Promise<any[]>, onLoad: () => void, maxAge?: number }} params */
const ensureOptions = ({ cx, key, load, onLoad, maxAge = OPTIONS_REFRESH_MS }) => {
  const known = optionLists.get(key);
  const lasts = known && known.failures > 0 ? getRetryMs({ reason: "failed", failures: known.failures }) : maxAge;
  if (known && Date.now() - known.at < lasts) return;
  ensureOnce({
    cx, key,
    load: async () => {
      try {
        optionLists.set(key, { items: await load(), at: Date.now(), failures: 0 });
        onLoad();
      } catch (error) {
        // The list as it is now: another login drops the teams.
        optionLists.set(key, { items: optionLists.get(key)?.items ?? null, at: Date.now(), failures: (known?.failures ?? 0) + 1 });
        throw error;
      }
    },
  });
};

/** @param {{ cx: any, repo: string }} params */
const ensureRepoOptions = ({ cx, repo }) => {
  const onLoad = () => save({ cx, repo });
  ensureOptions({ cx, key: getOptionsKey({ repo, field: "labels" }), load: () => loadLabels(repo), onLoad });
  ensureOptions({ cx, key: getOptionsKey({ repo, field: "people" }), load: () => loadPeople(repo), onLoad });
};

// The org's teams, mine marked: whose requests are for me, and "For your team".
/** @param {{ cx: any, repo: string }} params */
const ensureTeams = ({ cx, repo }) => {
  const me = mem.login;
  if (me) ensureOptions({ cx, key: getOptionsKey({ repo, field: "teams" }), load: async () => {
    const teams = await loadTeams({ org: repo.split("/")[0], login: me });
    if (mem.login !== me) throw new Error("another gh login meanwhile");
    return teams;
  }, onLoad: () => save({ cx, repo }) });
};

// Whose pictures are on screen: the people of an open list, then the listed PRs' authors and who their news is from.
/** @param {{ cx: any, repo: string, entry: GithubEntry | undefined }} params */
const ensureAvatars = ({ cx, repo, entry }) => {
  const prs = withDetails({ prs: entry?.prs ?? [], detailed: getNeedsEntry(repo)?.prs ?? [] });
  const teams = getTeams(repo).filter((t) => t.isMine).map((t) => t.value);
  const people = getMissingPeople([
    ...getShownPeople().map((login) => ({ login, url: null })),
    ...prs.map((pr) => ({ login: pr.author, url: pr.authorAvatarUrl ?? null })),
    ...prs.map((pr) => ({ login: getPrNews({ pr, teams, seen: ANY_SEEN })?.by ?? "", url: null })),
  ]);
  if (people.length > 0) ensureOnce({ cx, key: "avatars", load: () => loadAvatars(people) });
};

// ── Asked for by a click ──

// Read again at the next look. The last good list stays until the new one is here.
/** @param {string} key */
const forgetList = (key) => {
  const items = optionLists.get(key)?.items;
  if (items) optionLists.set(key, { items, at: 0, failures: 0 });
  else optionLists.delete(key);
};
/** @param {{ repo: string, field: OptionsField }} params */
export const retryOptions = (params) => {
  forgetList(getOptionsKey(params));
  bumpGithub();
  lookNow();
};

const forgetSkills = () => { for (const key of [...optionLists.keys()]) if (key.startsWith(getSkillsKey(""))) forgetList(key); };
/** @param {{ repo: GithubRepo | null }} params */
export const retrySkills = ({ repo }) => {
  forgetSkills();
  requestSkills({ repo });
};

// Everything the shown repo has is loaded again at the next look, now.
/** @param {{ repo: string }} params */
export const forgetFresh = ({ repo }) => {
  for (const [key, entry] of cache) if (key.startsWith(`list|${repo}|`) || key === getNeedsKey(repo)) cache.set(key, { ...entry, error: null, at: 0 });
  for (const field of OPTION_FIELDS) forgetList(getOptionsKey({ repo, field }));
  forgetSkills();
  // Words just typed are asked about now too.
  mem.typedAt = 0;
  mem.refreshAsked = repo;
  bumpGithub();
  lookNow();
};

export const markTyped = () => { mem.typedAt = Date.now(); };

// For a click: the tab row looks now instead of at its next tick.
export const lookNow = () => { if (!isDemo()) askGithubWork(); };
// The look itself, in a task or command of the view that keeps the loads.
/** @param {any} cx */
const look = (cx) => {
  if (!mem.look || isDemo()) return;
  try {
    mem.look(cx);
  } catch (error) {
    // Its build is gone; the next owner looks as it starts.
    console.log(`gh44-desk: github look skipped: ${error}`);
  }
};
// A look, and what clicks asked for.
/** @param {{ cx: any }} params the tab row's */
export const runGithubLoads = ({ cx }) => {
  if (isDemo()) return;
  const { refreshAsked: repo, skillsAsked } = mem;
  mem.skillsAsked = null;
  if (skillsAsked) ensureSkills({ cx, repo: skillsAsked.repo });
  look(cx);
  mem.refreshAsked = null;
  if (repo) for (const key of inflight.keys()) if (key === getNeedsKey(repo) || key.startsWith(getListKey(repo, ""))) askedFor.add(key);
};
// Whether some copy keeps the lists loading.
export const isGithubLooked = () => Date.now() - mem.beatAt < BEAT_LOST_MS;

// The skills for Settings, whose dialog may open with the panel closed.
/** @param {{ repo: GithubRepo | null }} params */
export const requestSkills = ({ repo }) => {
  if (isDemo()) return;
  mem.skillsAsked = { repo };
  askGithubWork();
};

// ── The owner ──

// The lists nobody looks at yet, one load at a time and after what is on screen.
/** @param {{ cx: any, repos: { repo: string, filters: import("../model/githubFilters.js").GithubFilters }[] }} params */
const loadAhead = ({ cx, repos }) => {
  if ([...inflight.keys()].some((key) => isLoadingKey(key) && (key.startsWith("needs|") || key.startsWith("list|")))) return;
  const jobs = repos.map(({ repo, filters }) => ({ repo, ...getWanted({ repo, filters, text: "" }) }));
  const maxAge = getOthersMaxAge(jobs.reduce((sum, { repo, key }) => sum + (getNeedsEntry(repo)?.cost ?? 0) + (cache.get(key)?.cost ?? 0), 0));
  for (const { repo, key, query } of jobs) {
    savedKeys.set(repo, key);
    if (!ensureStored({ cx, repo })) return;
    ensureTeams({ cx, repo });
    if (ensurePrs({ cx, repo, key: getNeedsKey(repo), query: getNeedsQuery(repo), hasComments: true, maxAge })) return;
    if (ensurePrs({ cx, repo, key, query, hasComments: false, maxAge })) return;
  }
};

/**
 * @typedef {{ isOn: boolean, isOpen: boolean, active: import("../model/githubRepos.js").FolderAt | null, repo: GithubRepo | null, search: GithubSearch,
 *   others: { repo: string, filters: import("../model/githubFilters.js").GithubFilters }[] }} GithubWanted
 */
// readWanted: what is on screen now, and the other open repos with their saved filters. onLook: after each look, for the count and the shown repo.
/** @param {{ cx: any, readWanted: () => GithubWanted, onLook: () => void }} params */
export const startGithubLoads = ({ cx, readWanted, onLook }) => {
  if (checking()) return;
  let shownBefore = "";
  mem.look = (cx) => {
    const { isOn, isOpen, active, repo, search, others } = readWanted();
    ensureStoredCleaned({ cx, isOn });
    if (!isOn) return;
    ensurePlaces({ cx, active });
    ensureSkills({ cx, repo });
    if (!repo) {
      loadAhead({ cx, repos: others });
      return;
    }
    const name = repo.repo;
    savedKeys.set(name, getWanted({ repo: name, filters: search.filters, text: "" }).key);
    if (!ensureStored({ cx, repo: name })) return;
    const shown = isOpen ? name : "";
    const isNewlyShown = shown !== "" && shown !== shownBefore;
    shownBefore = shown;
    const maxAge = isNewlyShown ? REOPEN_MS : isOpen ? REFRESH_MS : REFRESH_CLOSED_MS;
    ensurePrs({ cx, repo: name, key: getNeedsKey(name), query: getNeedsQuery(name), hasComments: true, maxAge: getNeedsMaxAge({ cost: cache.get(getNeedsKey(name))?.cost ?? 0, maxAge }) });
    ensureTeams({ cx, repo: name });
    if (!isOpen) {
      loadAhead({ cx, repos: [{ repo: name, filters: search.filters }, ...others] });
      return;
    }
    const wanted = getWanted({ repo: name, ...search });
    const entry = cache.get(wanted.key);
    if (entry?.prs) mem.lastList = { repo: name, entry };
    if (!wanted.isTextInQuery || Date.now() - mem.typedAt > TYPING_MS) ensurePrs({ cx, repo: name, key: wanted.key, query: wanted.query, hasComments: false, maxAge });
    ensureRepoOptions({ cx, repo: name });
    ensureAvatars({ cx, repo: name, entry });
    loadAhead({ cx, repos: others });
  };
  // The last owner's loads ended with its copy, and may not have said so.
  inflight.clear();
  askedFor.clear();
  mem.owner = cx;
  // A copy still running beside a newer one stops: a load it starts would end with it, marked as running for good.
  cx.spawn(async (/** @type {any} */ inner) => {
    while (mem.owner === cx) {
      mem.beatAt = Date.now();
      try {
        runGithubLoads({ cx: inner });
        onLook();
      } catch (error) {
        console.log(`gh44-desk: github look skipped: ${error}`);
      }
      await inner.sleep(TICK_MS);
    }
  });
};
