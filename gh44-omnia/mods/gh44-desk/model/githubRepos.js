// Pure, so tests/ can load it.
// Which repo the GitHub panel tab shows, the repos its picker lists (the open spaces'), and where a
// PR's agent starts.
import { toRecord } from "../lib/omnia/guards.js";

// A folder git was asked about: its GitHub name ("owner/name"), git folder and whether it is a
// linked worktree. repo null: no repo, or none on GitHub.
/** @typedef {{ repo: string | null, common: string | null, isLinked: boolean }} RepoPlace */
/** @typedef {{ id: string, folder: string, machine: string | null, branch: string | null }} RepoSpaceInput */
/** @typedef {RepoSpaceInput & { isLinked: boolean }} RepoSpace */
/** @typedef {{ repo: string, name: string, main: string | null, machine: string | null, spaces: RepoSpace[] }} GithubRepo */
/** @typedef {{ repo: string, space: string | null }} RepoPick */

/** @param {{ folder: string, machine: string | null }} params */
export const getPlaceKey = ({ folder, machine }) => JSON.stringify([machine, folder]);

const GIT_FOLDER = /\/\.git\/?$/;

// The open spaces' GitHub repos in space order, each once.
/** @param {{ spaces: RepoSpaceInput[], places: Record<string, RepoPlace> }} params @returns {GithubRepo[]} */
export const getGithubRepos = ({ spaces, places }) => {
  /** @type {Map<string, GithubRepo>} */
  const repos = new Map();
  for (const space of spaces) {
    const place = places[getPlaceKey(space)];
    if (!place?.repo) continue;
    const main = place.common && GIT_FOLDER.test(place.common) ? place.common.replace(GIT_FOLDER, "") : null;
    const entry = repos.get(place.repo) ?? { repo: place.repo, name: place.repo.split("/").pop() ?? place.repo, main, machine: space.machine, spaces: [] };
    entry.spaces.push({ ...space, isLinked: place.isLinked });
    repos.set(place.repo, entry);
  }
  return [...repos.values()];
};

// A repo by name; GitHub ignores case, and a remote's URL may differ in it from a PR's.
/** @param {{ repos: GithubRepo[], repo: string | null }} params */
export const findRepo = ({ repos, repo }) => repos.find((r) => r.repo.toLowerCase() === repo?.toLowerCase()) ?? null;

// The stored pick while the space it was made in is still the active one, else null.
/** @param {{ pick: unknown, activeSpace: string | null }} params @returns {RepoPick | null} */
export const getRepoPick = ({ pick, activeSpace }) => {
  const { repo, space = null } = toRecord(pick);
  return typeof repo === "string" && repo && space === activeSpace ? { repo, space } : null;
};

// The picked repo, else the active space's; null when neither is on GitHub.
/** @param {{ repos: GithubRepo[], pick: unknown, activeSpace: string | null }} params @returns {GithubRepo | null} */
export const getShownRepo = ({ repos, pick, activeSpace }) => {
  const picked = getRepoPick({ pick, activeSpace });
  return (picked ? findRepo({ repos, repo: picked.repo }) : null) ?? repos.find((r) => r.spaces.some((s) => s.id === activeSpace)) ?? null;
};

// The picker's options, the active space's repo first and marked. A name two owners share shows whole.
/** @param {{ repos: GithubRepo[], shown: GithubRepo | null, activeSpace: string | null }} params @returns {{ value: string, label: string, isActiveSpace: boolean, isShown: boolean }[]} */
export const getRepoOptions = ({ repos, shown, activeSpace }) => repos.map((r) => ({
  value: r.repo,
  label: repos.some((o) => o !== r && o.name === r.name) ? r.repo : r.name,
  isActiveSpace: r.spaces.some((s) => s.id === activeSpace),
  isShown: r.repo === shown?.repo,
})).sort((a, b) => Number(b.isActiveSpace) - Number(a.isActiveSpace));

// ── Where a PR's agent starts (io/githubWorktree.js) ──

// Why a PR's branch name, which comes from GitHub, can't go to git; null when it can.
/** @param {string} branch */
export const getBranchProblem = (branch) => {
  if (!branch) return "GitHub names no branch for it";
  return branch.startsWith("-") || branch === "HEAD" ? `git can't take its branch name, ${branch}` : null;
};

// "owner/name" at the end of a remote's URL, in lower case; null when it has none.
/** @param {string} url */
const getRemoteRepo = (url) => /([^/:\s]+\/[^/:\s]+?)(?:\.git)?\/*$/.exec(url)?.[1].toLowerCase() ?? null;
/** @param {{ url: string, repo: string }} params */
export const isRemoteOf = ({ url, repo }) => getRemoteRepo(url) === repo.toLowerCase();

const GITHUB_REPO = /^[\w.-]+\/[\w.-]+$/;

// A fork's URL in the form the repo's own origin has, so the same login works; null when it can't be told.
/** @param {{ originUrl: string, repo: string }} params repo: the fork, "owner/name" */
export const getForkUrl = ({ originUrl, repo }) => {
  const origin = originUrl.trim();
  if (!GITHUB_REPO.test(repo) || !getRemoteRepo(origin)) return null;
  return origin.replace(/[^/:\s]+\/[^/:\s]+?(\.git)?\/*$/, (_all, git = "") => `${repo}${git}`);
};

// The space git is asked through: the one on the PR's branch, else one on this computer.
/** @param {{ repo: GithubRepo, branch: string }} params @returns {RepoSpace | null} */
export const getGitSpace = ({ repo, branch }) => repo.spaces.find((s) => s.branch === branch) ?? repo.spaces.find((s) => !s.machine) ?? repo.spaces[0] ?? null;

/** @param {{ folder: string, path: string }} params */
const isInside = ({ folder, path }) => folder === path || folder.startsWith(`${path}/`);

// The checkout that has the PR's branch, and the open space working in it; null: no checkout has it.
/**
 * @param {{ checkouts: { path: string, branch: string | null }[], branch: string, main: string, machine: string | null, spaces: RepoSpace[] }} params
 * @returns {{ folder: string, isMain: boolean, space: string | null } | null}
 */
export const getBranchCheckout = ({ checkouts, branch, main, machine, spaces }) => {
  const own = checkouts.find((c) => c.branch === branch);
  if (!own) return null;
  // A worktree may sit inside another checkout: a folder belongs to the deepest one around it.
  /** @param {string} folder */
  const getHome = (folder) => checkouts.filter((c) => isInside({ folder, path: c.path })).sort((a, b) => b.path.length - a.path.length)[0]?.path;
  const space = spaces.find((s) => s.machine === machine && getHome(s.folder) === own.path);
  return { folder: own.path, isMain: own.path === main, space: space?.id ?? null };
};

/** @typedef {"open" | "existing" | "made" | "main"} StartPlaceKind */
// The toast once the agent is on its way.
/** @param {{ kind: StartPlaceKind, skill: string, number: number, branch: string, unpushed: number }} params */
export const getStartedText = ({ kind, skill, number, branch, unpushed }) => {
  const head = `Running /${skill} on #${number}`;
  const tail = unpushed > 0 ? `. ${branch} has ${unpushed} ${unpushed === 1 ? "commit" : "commits"} GitHub does not have` : "";
  switch (kind) {
    case "open": return `${head} in its open worktree${tail}`;
    case "existing": return `${head} in its worktree, opened in the background${tail}`;
    case "made": return `${head} in a new worktree, opened in the background${tail}`;
    case "main": return `${head} in the main checkout, which has ${branch} checked out already${tail}`;
    default: {
      /** @type {never} */
      const unknownKind = kind;
      throw new Error(`unknown start place: ${unknownKind}`);
    }
  }
};
