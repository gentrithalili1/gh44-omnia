// Pure, so tests/ can load it.
// The last lists of a repo as the GitHub panel tab keeps them on disk, one file per repo
// (io/githubLoad.js), so a restart shows them at once while they load again.
import { toRecord } from "../lib/omnia/guards.js";

/** @typedef {{ prs: import("./githubTypes.js").GithubPr[], total: number, hasMore: boolean, at: number, cost: number }} StoredEntry */
/** @typedef {{ teams: { value: string, label: string, isMine: boolean }[], at: number }} OrgTeams */
// list: the one of the repo's saved filters, with the key it is cached under.
/** @typedef {{ login: string | null, teams: OrgTeams | null, needs: StoredEntry | null, list: { key: string, entry: StoredEntry } | null }} StoredRepo */

// Changes with a PR's shape (githubTypes.js GithubPr), so an older file is not read.
const VERSION = 1;
// Herdr reads files up to 1 MiB.
const TEXT_LIMIT = 900_000;

/** @param {string} repo "owner/name" */
export const getStoredName = (repo) => `${repo.replace(/[^\w.-]+/g, "__").toLowerCase()}.json`;

/** @param {StoredEntry | null} entry */
const toStoredEntry = (entry) => entry && { prs: entry.prs, total: entry.total, hasMore: entry.hasMore, at: entry.at, cost: entry.cost };

// null: too long to be read again.
/** @param {{ repo: string } & StoredRepo} params */
export const toStoredText = ({ repo, login, teams, needs, list }) => {
  const text = JSON.stringify({ version: VERSION, repo, login, teams, needs: toStoredEntry(needs), list: list && { key: list.key, entry: toStoredEntry(list.entry) } });
  return text.length > TEXT_LIMIT ? null : text;
};

/** @param {unknown} value @returns {StoredEntry | null} */
const readEntry = (value) => {
  const { prs, total, hasMore, at, cost } = toRecord(value);
  if (!Array.isArray(prs) || typeof at !== "number") return null;
  return { prs, total: typeof total === "number" ? total : prs.length, hasMore: hasMore === true, at, cost: typeof cost === "number" ? cost : 0 };
};

// null: no file, a broken one, or one of another version or repo.
/** @param {{ repo: string, text: string | null }} params @returns {StoredRepo | null} */
export const readStoredText = ({ repo, text }) => {
  if (!text) return null;
  /** @type {Record<string, any>} */
  let saved;
  try {
    saved = toRecord(JSON.parse(text));
  } catch {
    // A broken file is as good as none: the lists load again and replace it.
    return null;
  }
  if (saved.version !== VERSION || saved.repo !== repo) return null;
  const { key, entry } = toRecord(saved.list);
  const list = readEntry(entry);
  const { teams, at } = toRecord(saved.teams);
  return {
    login: typeof saved.login === "string" ? saved.login : null,
    teams: Array.isArray(teams) && typeof at === "number" ? { teams, at } : null,
    needs: readEntry(saved.needs), list: typeof key === "string" && list ? { key, entry: list } : null,
  };
};
