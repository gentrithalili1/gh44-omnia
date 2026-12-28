// Pure, so tests/ can load it.
// The GitHub panel tab's saved sets live by repo, { ["owner/name"]: sets }, in Desk's own store. Before,
// all repos shared gh44-omnia's list: its sets move over once, and that list is only read.
import { MAX_SET_NAME, MAX_SETS_PER_TAB, getFilterSets } from "../lib/omnia/saved-filters.js";
import { toRecord } from "../lib/omnia/guards.js";

/** @typedef {import("../lib/omnia/saved-filters.js").FilterSet} FilterSet */
/** @typedef {Record<string, FilterSet[]>} RepoSets */

// The lib's functions take a tab's key; here each repo is one.
/** @param {string} repo */
export const toSetsKey = (repo) => /** @type {any} */ (repo);

/** @param {string} name "org/team" or "owner/repo" */
const getOwner = (name) => name.split("/")[0].toLowerCase();

// The repos a set goes to: a set with teams those of the teams' orgs, any other set all.
/** @param {{ set: FilterSet, repos: string[] }} params */
const getSetRepos = ({ set, repos }) => {
  const orgs = (Array.isArray(set.filters.teams) ? set.filters.teams : []).map((t) => getOwner(String(t)));
  return orgs.length === 0 ? repos : repos.filter((repo) => orgs.includes(getOwner(repo)));
};

// "Cart", or "Cart 2" where the repo has a Cart already.
/** @param {{ name: string, sets: FilterSet[] }} params */
const getFreeName = ({ name, sets }) => {
  const taken = new Set(sets.map((s) => s.name.toLowerCase()));
  for (let n = 1; ; n += 1) {
    const end = n === 1 ? "" : ` ${n}`;
    const free = `${name.slice(0, MAX_SET_NAME - end.length)}${end}`;
    if (!taken.has(free.toLowerCase())) return free;
  }
};

// Whether a repo has no room for a set of this name: the lib's save would drop its oldest. A name it has
// already is replaced, so that one always fits.
/** @param {{ saved: unknown, repo: string, name: string }} params */
export const hasNoRoom = ({ saved, repo, name }) => {
  const sets = getFilterSets({ saved, tab: toSetsKey(repo) });
  const title = name.trim().slice(0, MAX_SET_NAME).toLowerCase();
  return sets.length >= MAX_SETS_PER_TAB && !sets.some((s) => s.name.toLowerCase() === title);
};

// The sets after a move, and those still waiting for a repo they fit. waiting null: nothing moved yet,
// so the old list is read. Every set ends up in a repo or keeps waiting; none is dropped,
// so a repo can get more than the limit: they stay, and a new one waits for room (hasNoRoom).
/** @param {{ old: unknown, stored: unknown, waiting: FilterSet[] | null, repos: string[] }} params repos: all known now. @returns {{ sets: RepoSets, waiting: FilterSet[] }} */
export const moveSets = ({ old, stored, waiting, repos }) => {
  const sets = /** @type {RepoSets} */ ({ ...toRecord(stored) });
  const left = (waiting ?? getFilterSets({ saved: old, tab: "github" })).filter((set) => {
    const targets = getSetRepos({ set, repos });
    for (const repo of targets) {
      const own = getFilterSets({ saved: sets, tab: toSetsKey(repo) });
      if (!own.some((s) => s.id === set.id)) sets[repo] = [...own, { ...set, name: getFreeName({ name: set.name, sets: own }) }];
    }
    return targets.length === 0;
  });
  return { sets, waiting: left };
};
