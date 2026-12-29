// Pure, so tests/ can load it.
// The Tab order of the GitHub panel tab: every control as it reads, then a list's heads and, per open
// group, its rows as one stop (↑ ↓ and j k go between them).
import { GITHUB_GROUPS } from "./githubList.js";
import { getGithubMessage, getGithubNotes } from "./githubPanel.js";

/** @typedef {import("./githubPanel.js").GithubStop} GithubStop */
/** @typedef {import("../io/github.js").GithubView} GithubView */

const FIELDS = ["authors", "labels", "teams", "reviews", "assignees", "checks", "sort"];
export const SEARCH_STOP = "search";
// The × in the search field, there while it has text.
export const SEARCH_CLEAR_STOP = "search-clear";
/** @param {string} field */
export const chipStop = (field) => `chip:${field}`;
/** @param {string} field */
export const clearStop = (field) => `clear:${field}`;
/** @param {string} group */
const headStop = (group) => `head:${group}`;
/** @param {string} group */
export const rowsStop = (group) => `rows:${group}`;

// Every stop with a focus handle of its own; the search field has the input's.
export const HANDLE_STOPS = [
  "repo", "refresh", "open", "close", "scope", SEARCH_CLEAR_STOP, "filters", "note", "message",
  ...FIELDS.flatMap((f) => [chipStop(f), clearStop(f)]), ...GITHUB_GROUPS.flatMap((g) => [headStop(g.id), rowsStop(g.id)]),
];

// The Tab stop a head or row of the list belongs to.
/** @param {GithubStop} stop */
export const getStopName = (stop) => (stop.kind === "group" ? headStop(stop.group.id) : rowsStop(stop.row.group));

// The filter of a chip's stop or its ×'s; null for any other.
/** @param {string | null} name */
export const getChipField = (name) => FIELDS.find((f) => name === chipStop(f) || name === clearStop(f)) ?? null;

// The stops on screen, in reading order.
/** @param {{ view: GithubView, stops: GithubStop[], hasBar: boolean }} params @returns {string[]} */
export const getFocusOrder = ({ view, stops, hasBar }) => {
  const isLoading = view.status === "loading";
  const message = isLoading ? null : getGithubMessage(view);
  return [
    ...(view.repos.length > 0 ? ["repo"] : []), ...(view.repo ? ["refresh", "open"] : []), "close",
    ...(hasBar ? ["scope", SEARCH_STOP, ...(view.text === "" ? [] : [SEARCH_CLEAR_STOP]), "filters", ...view.chips.flatMap((c) => [chipStop(c.field), clearStop(c.field)])] : []),
    ...(getGithubNotes(view).some((n) => n.action !== null) ? ["note"] : []),
    ...(message?.action ? ["message"] : []),
    ...(isLoading || message ? [] : [...new Set(stops.map(getStopName))]),
  ];
};

// The head or row that holds a stop: of a group's rows the one last used, else its first. Null for a control.
/** @param {{ stops: GithubStop[], name: string | null, at: string | null }} params @returns {GithubStop | null} */
export const getStopAt = ({ stops, name, at }) => {
  const own = stops.filter((s) => getStopName(s) === name);
  return own.find((s) => s.key === at) ?? own[0] ?? null;
};

// Per Tab stop of the list, the key of the head or row that holds it (getStopAt), in one pass: a draw asks for them all.
/** @param {{ stops: GithubStop[], at: string | null }} params @returns {Map<string, string>} */
export const getStopHolders = ({ stops, at }) => {
  /** @type {Map<string, string>} */
  const holders = new Map();
  for (const stop of stops) {
    const name = getStopName(stop);
    if (stop.key === at || !holders.has(name)) holders.set(name, stop.key);
  }
  return holders;
};

// Where Tab goes: a stop, or null past either end. From a stop that is not there, the first or the last.
/** @param {{ order: string[], from: string | null, step: 1 | -1 }} params @returns {string | null} */
export const stepFocus = ({ order, from, step }) => {
  const at = from === null ? -1 : order.indexOf(from);
  return order[at < 0 ? (step > 0 ? 0 : order.length - 1) : at + step] ?? null;
};
