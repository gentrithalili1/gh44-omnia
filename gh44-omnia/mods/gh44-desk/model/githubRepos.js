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

// Where a PR's agent starts: a tab in the space open on the PR's branch, in that folder; else in the
// repo's main checkout, in the space of that checkout, the active one or any other of the repo.
/**
 * @param {{ repo: GithubRepo, branch: string, activeSpace: string | null }} params
 * @returns {{ space: string, folder: string, machine: string | null, isOwnWorktree: boolean } | null}
 */
export const getRunPlace = ({ repo, branch, activeSpace }) => {
  const own = branch ? repo.spaces.find((s) => s.branch === branch) : undefined;
  if (own) return { space: own.id, folder: own.folder, machine: own.machine, isOwnWorktree: own.isLinked };
  const space = repo.spaces.find((s) => !s.isLinked) ?? repo.spaces.find((s) => s.id === activeSpace) ?? repo.spaces[0];
  if (!space) return null;
  // The main checkout's path holds on its own machine only.
  const folder = space.machine === repo.machine && repo.main ? repo.main : space.folder;
  return { space: space.id, folder, machine: space.machine, isOwnWorktree: false };
};
