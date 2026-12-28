// Pure, so tests/ can load it.
// The last lists of a repo as the GitHub panel tab keeps them on disk, one file per repo
// (io/githubLoad.js), so a restart shows them at once while they load again.
import { toRecord } from "../lib/omnia/guards.js";

/** @typedef {{ prs: import("./githubTypes.js").GithubPr[], total: number, hasMore: boolean, at: number, cost: number }} StoredEntry */
// The filters' lists; people: who can be assigned.
export const OPTION_FIELDS = /** @type {const} */ (["teams", "labels", "people"]);
/** @typedef {{ items: any[], at: number }} StoredOptions */
/** @typedef {Partial<Record<(typeof OPTION_FIELDS)[number], StoredOptions | null>>} StoredOptionLists */
// list: the one of the repo's saved filters, with the key it is cached under.
/** @typedef {{ login: string | null, options: StoredOptionLists, needs: StoredEntry | null, list: { key: string, entry: StoredEntry } | null }} StoredRepo */

// Changes with the file's shape or a PR's (githubTypes.js GithubPr), so an older file is not read.
const VERSION = 2;
// Herdr reads files up to 1 MiB.
const BYTE_LIMIT = 900_000;
// A repo not open for this long loses its file.
export const STORED_DAYS = 30;

// The text's size in UTF-8: a letter past ASCII takes 2 or 3 bytes, an emoji's two halves 2 each.
/** @param {string} text */
const isTooBig = (text) => {
  if (text.length > BYTE_LIMIT || text.length * 3 <= BYTE_LIMIT) return text.length > BYTE_LIMIT;
  return text.length + (text.match(/[\u0080-\u07ff\ud800-\udfff]/g)?.length ?? 0) + 2 * (text.match(/[\u0800-\ud7ff\ue000-\uffff]/g)?.length ?? 0) > BYTE_LIMIT;
};

/** @param {string} repo "owner/name" */
export const getStoredName = (repo) => `${repo.replace(/[^\w.-]+/g, "__").toLowerCase()}.json`;

/** @param {StoredEntry | null} entry */
const toStoredEntry = (entry) => entry && { prs: entry.prs, total: entry.total, hasMore: entry.hasMore, at: entry.at, cost: entry.cost };

// null: too long to be read again.
/** @param {{ repo: string } & StoredRepo} params */
export const toStoredText = ({ repo, login, options, needs, list }) => {
  const text = JSON.stringify({ version: VERSION, repo, login, options, needs: toStoredEntry(needs), list: list && { key: list.key, entry: toStoredEntry(list.entry) } });
  return isTooBig(text) ? null : text;
};

/** @param {unknown} value @returns {StoredEntry | null} */
const readEntry = (value) => {
  const { prs, total, hasMore, at, cost } = toRecord(value);
  if (!Array.isArray(prs) || typeof at !== "number") return null;
  return { prs, total: typeof total === "number" ? total : prs.length, hasMore: hasMore === true, at, cost: typeof cost === "number" ? cost : 0 };
};

/** @param {unknown} value @returns {StoredOptions | null} */
const readOptions = (value) => {
  const { items, at } = toRecord(value);
  return Array.isArray(items) && typeof at === "number" ? { items, at } : null;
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
  const options = toRecord(saved.options);
  return {
    login: typeof saved.login === "string" ? saved.login : null,
    options: Object.fromEntries(OPTION_FIELDS.map((field) => [field, readOptions(options[field])])),
    needs: readEntry(saved.needs), list: typeof key === "string" && list ? { key, entry: list } : null,
  };
};

// ── The skills ──

// The user's own skills and each repo's checkout's, in one file. No repo's file has a name without "__".
export const SKILLS_FILE = "skills.json";
const SKILLS_VERSION = 1;
// Checkouts kept, the latest read.
const SKILL_FOLDERS_MAX = 20;

// lists: by the checkout's folder, "" for the user's own alone.
/** @param {Record<string, StoredOptions>} lists @returns {string} */
export const toStoredSkills = (lists) => {
  const latest = Object.entries(lists).sort(([, a], [, b]) => b.at - a.at).slice(0, SKILL_FOLDERS_MAX);
  const toText = () => JSON.stringify({ version: SKILLS_VERSION, lists: Object.fromEntries(latest) });
  while (latest.length > 0 && isTooBig(toText())) latest.pop();
  return toText();
};

// Whether a file in the folder is one written here, of any version: only those are ever deleted.
/** @param {{ name: string, text: string | null }} params */
export const isStoredFile = ({ name, text }) => {
  try {
    const { version, repo, lists } = toRecord(JSON.parse(text ?? "null"));
    if (typeof version !== "number") return false;
    return name === SKILLS_FILE ? lists !== undefined : typeof repo === "string" && getStoredName(repo) === name;
  } catch {
    return false;
  }
};

/** @param {string | null} text @returns {Record<string, StoredOptions>} */
export const readStoredSkills = (text) => {
  try {
    const saved = toRecord(JSON.parse(text ?? "null"));
    if (saved.version !== SKILLS_VERSION) return {};
    return Object.fromEntries(Object.entries(toRecord(saved.lists)).flatMap(([folder, value]) => {
      const list = readOptions(value);
      return list ? [[folder, list]] : [];
    }));
  } catch {
    return {};
  }
};
