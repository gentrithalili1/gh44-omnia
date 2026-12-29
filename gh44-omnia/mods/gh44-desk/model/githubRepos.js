// Pure, so tests/ can load it.
// Which repo the GitHub panel tab shows (the active agent's), the repos its picker lists, and where a
// PR's agent starts.
import { toRecord } from "../lib/omnia/guards.js";

// A folder git was asked about: its GitHub name ("owner/name"), git folder and whether it is a
// linked worktree. repo null: no repo, or none on GitHub.
/** @typedef {{ repo: string | null, common: string | null, isLinked: boolean }} RepoPlace */
/** @typedef {{ id: string, folder: string, machine: string | null, branch: string | null }} RepoSpaceInput */
/** @typedef {RepoSpaceInput & { isLinked: boolean }} RepoSpace */
// at: a folder of it to ask git through. spaces: the open ones in it, none when only an agent works there.
/** @typedef {{ folder: string, machine: string | null }} FolderAt */
/** @typedef {{ repo: string, name: string, main: string | null, machine: string | null, at: FolderAt | null, spaces: RepoSpace[] }} GithubRepo */
// The shown repo as stored: agent is the active one, or the active space ("space:<id>") with no tab open, when it was decided, isPick: picked by hand.
/** @typedef {{ repo: string, agent: string | null, isPick: boolean }} ShownRepo */

/** @param {{ folder: string, machine: string | null }} params */
export const getPlaceKey = ({ folder, machine }) => JSON.stringify([machine, folder]);

const GIT_FOLDER = /\/\.git\/?$/;

/** @param {string} repo */
const getRepoLabel = (repo) => repo.split("/").pop() ?? repo;

// The GitHub repos of the open spaces, then of the other folders agents work in, each once.
/** @param {{ spaces: RepoSpaceInput[], folders?: FolderAt[], places: Record<string, RepoPlace> }} params @returns {GithubRepo[]} */
export const getGithubRepos = ({ spaces, folders = [], places }) => {
  /** @type {Map<string, GithubRepo>} */
  const repos = new Map();
  /** @param {FolderAt} at */
  const add = ({ folder, machine }) => {
    const place = places[getPlaceKey({ folder, machine })];
    if (!place?.repo) return null;
    const main = place.common && GIT_FOLDER.test(place.common) ? place.common.replace(GIT_FOLDER, "") : null;
    const entry = repos.get(place.repo) ?? { repo: place.repo, name: getRepoLabel(place.repo), main, machine, at: { folder, machine }, spaces: [] };
    repos.set(place.repo, entry);
    return { entry, isLinked: place.isLinked };
  };
  for (const space of spaces) {
    const found = add(space);
    found?.entry.spaces.push({ ...space, isLinked: found.isLinked });
  }
  folders.forEach(add);
  return [...repos.values()];
};

// A repo by name; GitHub ignores case, and a remote's URL may differ in it from a PR's.
/** @param {{ repos: GithubRepo[], repo: string | null }} params */
export const findRepo = ({ repos, repo }) => repos.find((r) => r.repo.toLowerCase() === repo?.toLowerCase()) ?? null;

// Which repo the panel shows: the active agent's. One picked by hand holds until another agent is
// active; an agent with no GitHub repo (or not asked yet) leaves the last one. Not following (Settings ›
// GitHub), it stays until another is picked. null: none so far.
/** @param {{ stored: unknown, agent: string | null, agentRepo: string | null, isFollowing: boolean }} params @returns {ShownRepo | null} */
export const getShownRepo = ({ stored, agent, agentRepo, isFollowing }) => {
  const { repo, agent: before = null, isPick = false } = toRecord(stored);
  const last = typeof repo === "string" && repo ? repo : null;
  if (last && !isFollowing) return { repo: last, agent: typeof before === "string" ? before : null, isPick: isPick === true };
  if (last && isPick === true && before === agent) return { repo: last, agent, isPick: true };
  const shown = agentRepo ?? last;
  return shown ? { repo: shown, agent, isPick: false } : null;
};

// The shown repo itself; one no open folder has now still lists its PRs.
/** @param {{ repos: GithubRepo[], repo: string | null }} params @returns {GithubRepo | null} */
export const toShownRepo = ({ repos, repo }) => (repo ? findRepo({ repos, repo }) ?? { repo, name: getRepoLabel(repo), main: null, machine: null, at: null, spaces: [] } : null);

// The picker's options, the active agent's repo first and marked. A name two owners share shows whole.
/** @param {{ repos: GithubRepo[], shown: GithubRepo | null, agentRepo: string | null }} params @returns {{ value: string, label: string, isActive: boolean, isShown: boolean }[]} */
export const getRepoOptions = ({ repos, shown, agentRepo }) => {
  const all = shown && !repos.includes(shown) ? [...repos, shown] : repos;
  return all.map((r) => ({
    value: r.repo,
    label: all.some((o) => o !== r && o.name === r.name) ? r.repo : r.name,
    isActive: r.repo === agentRepo,
    isShown: r === shown,
  })).sort((a, b) => Number(b.isActive) - Number(a.isActive));
};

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

// The folder git is asked through: the space on the PR's branch, else one on this computer.
/** @param {{ repo: GithubRepo, branch: string | null }} params @returns {FolderAt | null} */
export const getGitFolder = ({ repo, branch }) => {
  const space = (branch ? repo.spaces.find((s) => s.branch === branch) : null) ?? repo.spaces.find((s) => !s.machine) ?? repo.spaces[0];
  return space ? { folder: space.folder, machine: space.machine } : repo.at;
};

/** @param {{ folder: string, path: string }} params */
const isInside = ({ folder, path }) => folder === path || folder.startsWith(`${path}/`);

// The open space working in a checkout. A worktree may sit inside another checkout: a folder belongs
// to the deepest one around it.
/** @param {{ checkouts: { path: string }[], path: string, machine: string | null, spaces: RepoSpace[] }} params @returns {string | null} */
export const getCheckoutSpace = ({ checkouts, path, machine, spaces }) => {
  /** @param {string} folder */
  const getHome = (folder) => checkouts.filter((c) => isInside({ folder, path: c.path })).sort((a, b) => b.path.length - a.path.length)[0]?.path;
  return spaces.find((s) => s.machine === machine && getHome(s.folder) === path)?.id ?? null;
};

// The checkout that has the PR's branch, and the open space working in it; null: no checkout has it.
/**
 * @param {{ checkouts: { path: string, branch: string | null }[], branch: string, main: string, machine: string | null, spaces: RepoSpace[] }} params
 * @returns {{ folder: string, isMain: boolean, space: string | null } | null}
 */
export const getBranchCheckout = ({ checkouts, branch, main, machine, spaces }) => {
  const own = checkouts.find((c) => c.branch === branch);
  return own ? { folder: own.path, isMain: own.path === main, space: getCheckoutSpace({ checkouts, path: own.path, machine, spaces }) } : null;
};

/** @typedef {"open" | "existing" | "made" | "main" | "review"} StartPlaceKind */
/** @typedef {"fetching" | "worktree" | "starting"} StartStep */
/** @type {Record<StartStep, string>} */
export const START_STEPS = { fetching: "Fetching…", worktree: "Making a worktree…", starting: "Starting…" };

// Why a checkout's files were left as they are. branch: "" on no branch. refused: git would have replaced a file.
/** @typedef {{ kind: "branch", branch: string } | { kind: "changes" | "split" | "busy" | "refused" | "unknown" }} FilesProblem */

/** @param {FilesProblem} problem */
const getFilesReason = (problem) => {
  switch (problem.kind) {
    case "branch": return problem.branch ? `it is on ${problem.branch}` : "it is on no branch";
    case "changes": return "it has your changes";
    case "split": return "its branch has split from origin";
    case "busy": return "another git was at work there";
    case "refused": return "git would have replaced a file of yours";
    case "unknown": return "origin's default branch could not be read";
    default: {
      /** @type {never} */
      const unknownProblem = problem;
      throw new Error(`unknown files problem: ${JSON.stringify(unknownProblem)}`);
    }
  }
};

// The same for the checkout with the PR's branch.
/** @param {FilesProblem} problem */
const getBehindReason = (problem) => {
  if (problem.kind === "split") return "its commits do not fit GitHub's, after a force-push there or commits of your own here";
  return problem.kind === "unknown" ? "git failed there" : getFilesReason(problem);
};

// Why no worktree is made on a branch here that GitHub's does not follow on from, and what to do.
/** @param {{ branch: string, isReplaced: boolean }} params isReplaced: every commit here was on GitHub before */
export const getSplitText = ({ branch, isReplaced }) => (isReplaced
  ? `${branch} was force-pushed on GitHub, and the branch here still has the old commits. Delete the branch here, then start again`
  : `${branch} here has commits that GitHub's does not, and GitHub's has others. Rename the branch here to keep them, or delete it, then start again`);

// The toast once the agent is on its way.
// fetchProblem: why the latest could not be read.
/** @param {{ kind: StartPlaceKind, skill: string, number: number, branch: string, unpushed: number, fetchProblem?: string | null, filesProblem?: FilesProblem | null }} params */
export const getStartedText = ({ kind, skill, number, branch, unpushed, fetchProblem = null, filesProblem = null }) => {
  const head = `Running /${skill} on #${number}`;
  const tail = unpushed > 0 ? `. ${branch} has ${unpushed} ${unpushed === 1 ? "commit" : "commits"} GitHub does not have` : "";
  const old = fetchProblem ? `. The code may be old, git fetch failed: ${fetchProblem}` : "";
  const behind = old || (filesProblem ? `. It is behind GitHub: ${getBehindReason(filesProblem)}` : "");
  switch (kind) {
    case "open": return `${head} in its open worktree${tail}${behind}`;
    case "existing": return `${head} in its worktree, opened in the background${tail}${behind}`;
    case "made": return `${head} in a new worktree, opened in the background${tail}`;
    case "main": return `${head} in the main checkout, which has ${branch} checked out already${tail}${behind}`;
    case "review": return `Reviewing #${number} in a background tab`;
    default: {
      /** @type {never} */
      const unknownKind = kind;
      throw new Error(`unknown start place: ${unknownKind}`);
    }
  }
};

// The toast when the main checkout is not on the latest behind a running review; null when it is.
/** @param {{ number: number, fetchProblem: string | null, filesProblem: FilesProblem | null }} params */
export const getReviewProblemText = ({ number, fetchProblem, filesProblem }) => {
  if (fetchProblem) return `The review of #${number} goes on. The main checkout may be old, git fetch failed: ${fetchProblem}`;
  return filesProblem ? `The review of #${number} goes on. The main checkout's files were not updated: ${getFilesReason(filesProblem)}` : null;
};
