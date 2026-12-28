// Pure, so tests/ can load it.
// The GitHub panel tab's search bar: scopes, filters, chips and saved sets, over gh44-omnia's own
// (lib/omnia/filters.js, saved-filters.js). Filters are kept per repo, the scope among them.
import {
  CI_OPTIONS, GITHUB_DEFAULTS, GITHUB_SCOPES, NO_ASSIGNEE, REVIEW_OPTIONS, SORT_OPTIONS, buildPullRequestQuery, getTeamOptions, getUserOptions, isGithubQuery, toOptions,
} from "../lib/omnia/filters.js";
import { findActiveSet, getFilterChips, getFilterSets } from "../lib/omnia/saved-filters.js";
import { toRecord } from "../lib/omnia/guards.js";
import { toSetsKey } from "./githubSets.js";

/** @typedef {import("./githubTypes.js").GithubPr} GithubPr */
/** @typedef {{ scope: string, authors: string[], labels: string[], teams: string[], reviews: string[], assignees: string[], checks: string[], sort: string }} GithubFilters */
/** @typedef {"authors" | "labels" | "teams" | "reviews" | "assignees" | "checks" | "sort"} GithubField */
// Whether a filter's list is here. ready: all of it, so no options means there are none. loading and
// error (tried again soon): the options are only those the shown PRs carry and the picked ones.
/** @typedef {"ready" | "loading" | "error"} OptionsStatus */
// avatarUrl: on people only, a picture's image() path, null while it is missing.
/** @typedef {{ title: string, field: GithubField, isMulti: boolean, hasAvatars: boolean, optionsStatus: OptionsStatus, options: { value: string, label: string, avatarUrl?: string | null }[] }} GithubFilterDef */

export { GITHUB_SCOPES, NO_ASSIGNEE, isGithubQuery };

// The first open shows every open PR, not gh44-omnia's review requests. Reviews and CI are lists here,
// one choice there.
/** @type {GithubFilters} */
export const DESK_GITHUB_DEFAULTS = { ...GITHUB_DEFAULTS, scope: "all", reviews: [], checks: [] };
// GitHub's search has no sort by size: the loaded PRs are sorted here.
export const SMALLEST_SORT = "small";
const GITHUB_SORT_OPTIONS = [...SORT_OPTIONS, { value: SMALLEST_SORT, label: "Smallest" }];

const LIST_FIELDS = /** @type {const} */ (["authors", "labels", "teams", "reviews", "assignees", "checks"]);
const FIELDS = /** @type {const} */ ([...LIST_FIELDS, "sort"]);
// gh44-omnia's word for no filter: none picked says that here.
const ANY = "any";
/** @param {{ value: string, label: string }[]} options */
const withoutAny = (options) => options.filter((o) => o.value !== ANY);
// The lists whose values are known: what GitHub's search calls each, and the field some older saved sets keep several in.
const FIXED_LISTS = {
  reviews: {
    options: withoutAny(REVIEW_OPTIONS), several: "reviewPicks",
    terms: /** @type {Record<string, string>} */ ({
      none: "review:none", required: "review:required", approved: "review:approved", changes: "review:changes_requested",
      byMe: "reviewed-by:@me", notByMe: "-reviewed-by:@me", awaitingMe: "user-review-requested:@me",
    }),
  },
  checks: { options: withoutAny(CI_OPTIONS), several: "checkPicks", terms: /** @type {Record<string, string>} */ ({ passing: "status:success", failing: "status:failure", pending: "status:pending" }) },
};
const FIXED_FIELDS = /** @type {const} */ (["reviews", "checks"]);

/** @param {GithubField} field */
const isListField = (field) => LIST_FIELDS.some((f) => f === field);

/** @param {unknown} value @returns {string[]} */
const toStrings = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string") : []);

// The picks of Reviews or CI, in their options' order: a list, one string (gh44-omnia, and Desk before
// it took several), or an older set's own field for several.
/** @param {{ saved: Record<string, unknown>, field: (typeof FIXED_FIELDS)[number] }} params */
const readFixedList = ({ saved, field }) => {
  const { options, several } = FIXED_LISTS[field];
  const own = saved[field];
  const picked = typeof own === "string" && own !== ANY ? [own] : [...toStrings(own), ...toStrings(saved[several])];
  return options.map((o) => o.value).filter((v) => picked.includes(v));
};

// Stored filters made whole: a missing or unknown value takes its default.
/** @param {unknown} value @returns {GithubFilters} */
export const toGithubFilters = (value) => {
  const saved = toRecord(value);
  const lists = Object.fromEntries(LIST_FIELDS.map((f) => [f, f === "reviews" || f === "checks" ? readFixedList({ saved, field: f }) : toStrings(saved[f])]));
  const sort = GITHUB_SORT_OPTIONS.some((o) => o.value === saved.sort) ? saved.sort : DESK_GITHUB_DEFAULTS.sort;
  const scope = GITHUB_SCOPES.some((s) => s.value === saved.scope) ? saved.scope : DESK_GITHUB_DEFAULTS.scope;
  return /** @type {GithubFilters} */ ({ ...DESK_GITHUB_DEFAULTS, ...lists, sort, scope });
};

/** @param {{ stored: unknown, repo: string }} params */
export const getRepoFilters = ({ stored, repo }) => toGithubFilters(toRecord(stored)[repo]);

// A click on an option: a list gains or loses it, the sort takes it.
/** @param {{ filters: GithubFilters, field: GithubField, value: string }} params @returns {GithubFilters} */
export const pickFilter = ({ filters, field, value }) => {
  if (!isListField(field)) return { ...filters, [field]: value };
  const list = /** @type {string[]} */ (filters[field]);
  return toGithubFilters({ ...filters, [field]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
};

/** @param {{ filters: GithubFilters, field: GithubField }} params @returns {GithubFilters} */
export const clearFilter = ({ filters, field }) => ({ ...filters, [field]: DESK_GITHUB_DEFAULTS[field] });

// Every filter off, the scope kept.
/** @param {GithubFilters} filters @returns {GithubFilters} */
export const clearFilters = (filters) => ({ ...DESK_GITHUB_DEFAULTS, scope: filters.scope });

// How many values a field has picked; the sort counts once when it is not the default.
/** @param {{ filters: GithubFilters, field: GithubField }} params */
export const countPicked = ({ filters, field }) => (isListField(field) ? filters[field].length : Number(filters[field] !== DESK_GITHUB_DEFAULTS[field]));
/** @param {GithubFilters} filters */
export const countAllPicked = (filters) => FIELDS.reduce((n, field) => n + countPicked({ filters, field }), 0);

/** @param {{ filters: GithubFilters, text: string }} params */
export const isNarrowed = ({ filters, text }) => text.trim() !== "" || countAllPicked(filters) > 0;

/** @param {{ options: { value: string, label: string }[], getAvatar: (login: string) => string | null }} params */
const withAvatars = ({ options, getAvatar }) => options.map(({ value, label }) => ({ value, label, avatarUrl: getAvatar(value) }));

// The Filters menu's sections, in the old order. users, labels and teams come from the repo once
// loaded; what the shown PRs carry and what is picked is always there.
/**
 * @param {{ prs: GithubPr[], filters: GithubFilters, users: { login: string, name: string }[], labels: string[],
 *   teams: { value: string, label: string, isMine: boolean }[], statuses: Record<"teams" | "labels" | "people", OptionsStatus>, getAvatar?: (login: string) => string | null }} params
 * @returns {GithubFilterDef[]}
 */
export const getGithubFilterDefs = ({ prs, filters, users, labels, teams, statuses, getAvatar = () => null }) => [
  { title: "Author", field: "authors", isMulti: true, hasAvatars: true, optionsStatus: statuses.people, options: withAvatars({ getAvatar, options: getUserOptions({ users, logins: [...prs.map((p) => p.author), ...filters.authors] }) }) },
  { title: "Label", field: "labels", isMulti: true, hasAvatars: false, optionsStatus: statuses.labels, options: toOptions([...labels, ...prs.flatMap((p) => p.labels), ...filters.labels]) },
  { title: "Team", field: "teams", isMulti: true, hasAvatars: false, optionsStatus: statuses.teams, options: getTeamOptions({ teams, picked: filters.teams }) },
  { title: "Reviews", field: "reviews", isMulti: true, hasAvatars: false, optionsStatus: "ready", options: FIXED_LISTS.reviews.options },
  {
    title: "Assignee", field: "assignees", isMulti: true, hasAvatars: true, optionsStatus: statuses.people,
    options: [
      { value: NO_ASSIGNEE, label: "Assigned to nobody" },
      ...withAvatars({ getAvatar, options: getUserOptions({ users, logins: [...prs.flatMap((p) => p.assignees), ...filters.assignees.filter((a) => a !== NO_ASSIGNEE)] }) }),
    ],
  },
  { title: "CI", field: "checks", isMulti: true, hasAvatars: false, optionsStatus: "ready", options: FIXED_LISTS.checks.options },
  { title: "Sort", field: "sort", isMulti: false, hasAvatars: false, optionsStatus: "ready", options: GITHUB_SORT_OPTIONS },
];

// The chips under the search bar: "Author: ana, bo", "Label: any of 3".
/** @param {{ defs: GithubFilterDef[], filters: GithubFilters }} params @returns {{ field: GithubField, title: string, text: string }[]} */
export const getGithubChips = ({ defs, filters }) => /** @type {any} */ (getFilterChips({ defs, filters, defaults: DESK_GITHUB_DEFAULTS }));

// What a set keeps: the scope, the filters and the search's text, as one of the filters.
/** @param {{ filters: GithubFilters, text: string }} params @returns {Record<string, unknown>} */
export const toSetFilters = ({ filters, text }) => ({ ...filters, ...(text.trim() ? { text: text.trim() } : {}) });

// Anything a set would keep: a filter, a text, or another scope than the first.
/** @param {{ filters: GithubFilters, text: string }} params */
export const canSaveSet = ({ filters, text }) => isNarrowed({ filters, text }) || filters.scope !== DESK_GITHUB_DEFAULTS.scope;

// The repo's saved sets (githubSets.js), and the one in use: its text has to match too.
/** @param {{ saved: unknown, repo: string, filters: GithubFilters, text: string }} params */
export const getGithubSets = ({ saved, repo, filters, text }) => {
  const sets = getFilterSets({ saved, tab: toSetsKey(repo) }).map((s) => ({
    id: s.id, name: s.name, filters: toGithubFilters(s.filters), text: typeof s.filters.text === "string" ? s.filters.text.trim() : "",
  }));
  const active = findActiveSet({
    sets: sets.map((s) => ({ ...s, filters: { ...s.filters, text: s.text } })), filters: { ...filters, text: text.trim() }, defaults: { ...DESK_GITHUB_DEFAULTS, text: "" },
  });
  return { sets, active: sets.find((s) => s.id === active?.id) ?? null };
};

// Another scope. Leaving a saved set drops the set's filters with it.
/** @param {{ filters: GithubFilters, scope: string, hasActiveSet: boolean }} params @returns {GithubFilters} */
export const pickScope = ({ filters, scope, hasActiveSet }) => toGithubFilters({ ...(hasActiveSet ? DESK_GITHUB_DEFAULTS : filters), scope });

/** @param {string} text */
const toWords = (text) => text.trim().toLowerCase().split(/\s+/).filter(Boolean);
const NUMBER_WORD = /^#?\d+$/;

// Typed words over a PR's title; a number, with or without #, over its number.
/** @param {{ pr: Pick<GithubPr, "title" | "number">, text: string }} params */
export const isTextMatch = ({ pr, text }) => toWords(text).every((w) => (
  NUMBER_WORD.test(w) && String(pr.number).includes(w.replace("#", "")) ? true : !w.startsWith("#") && pr.title.toLowerCase().includes(w)));

// The words to mark in the shown titles.
/** @param {string} text */
export const getMarkedWords = (text) => (isGithubQuery(text) ? [] : toWords(text).filter((w) => !w.startsWith("#")));

// What to ask GitHub for: the filters' query without the typed words when every match of the filters
// is loaded already (isComplete), as the words then match here; else with them. A pasted GitHub
// query runs as is, the scope and filters left out.
/** @param {{ repo: string, filters: GithubFilters, text: string, isComplete: boolean }} params */
export const getGithubListQuery = ({ repo, filters, text, isComplete }) => {
  const query = buildPullRequestQuery({ repo, filters: { ...filters, reviews: ANY, checks: ANY }, search: isComplete && !isGithubQuery(text) ? "" : text });
  if (isGithubQuery(text)) return query;
  // Any of the picks of one filter, and all the filters: GitHub takes several OR groups.
  const groups = FIXED_FIELDS.flatMap((field) => {
    const terms = filters[field].map((v) => FIXED_LISTS[field].terms[v]);
    return terms.length === 0 ? [] : [terms.length === 1 ? terms[0] : `(${terms.join(" OR ")})`];
  });
  return [query, ...groups].join(" ");
};

// The loaded PRs as they show: the typed words matched here when the query left them out, by size when asked.
/** @param {{ prs: GithubPr[], filters: GithubFilters, text: string, isTextInQuery: boolean }} params @returns {GithubPr[]} */
export const getShownPrs = ({ prs, filters, text, isTextInQuery }) => {
  const matched = isTextInQuery || isGithubQuery(text) ? prs : prs.filter((pr) => isTextMatch({ pr, text }));
  if (filters.sort !== SMALLEST_SORT) return matched;
  return [...matched].sort((a, b) => a.additions + a.deletions - b.additions - b.deletions);
};
