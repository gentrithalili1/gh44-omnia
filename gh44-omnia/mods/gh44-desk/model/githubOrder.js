// Pure, so tests/ can load it.
// The order of the GitHub panel tab's sections (githubList.js GITHUB_GROUPS), kept per repo and per
// view: { ["owner/name"]: { [view]: section ids } }. A view is a saved filter's id, or NO_SET for the
// list without one. An order names every section, so one that is empty now keeps its place.
import { toRecord } from "../lib/omnia/guards.js";
import { GITHUB_GROUPS } from "./githubList.js";

/** @typedef {import("./githubList.js").GithubGroupId} GithubGroupId */
/** @typedef {{ stored: unknown, repo: string, view: string }} OrderAt */

export const NO_SET = "";
const DEFAULT_ORDER = GITHUB_GROUPS.map((g) => g.id);

// Every section once. One the stored order does not know comes after the one it follows by default.
/** @param {OrderAt} params @returns {GithubGroupId[]} */
export const getGroupOrder = ({ stored, repo, view }) => {
  const saved = toRecord(toRecord(stored)[repo])[view];
  const order = DEFAULT_ORDER.filter((id) => Array.isArray(saved) && saved.includes(id)).sort((a, b) => saved.indexOf(a) - saved.indexOf(b));
  DEFAULT_ORDER.forEach((id, i) => {
    if (!order.includes(id)) order.splice(i === 0 ? 0 : order.indexOf(DEFAULT_ORDER[i - 1]) + 1, 0, id);
  });
  return order;
};

// The store with a view's order; null, or the default one, is not kept.
/** @param {OrderAt & { order: GithubGroupId[] | null }} params @returns {Record<string, unknown>} */
const withOrder = ({ stored, repo, view, order }) => {
  const { [repo]: own, ...others } = toRecord(stored);
  const { [view]: _old, ...views } = toRecord(own);
  const next = order && order.join() !== DEFAULT_ORDER.join() ? { ...views, [view]: order } : views;
  return Object.keys(next).length > 0 ? { ...others, [repo]: next } : others;
};

// A section moved right before or after another one. shown: the sections on screen, in order. At the
// top or the end of those it goes past the empty ones too, so what is dragged on top stays on top.
/** @param {OrderAt & { shown: GithubGroupId[], id: GithubGroupId, over: GithubGroupId, edge: "before" | "after" }} params */
export const moveGroup = ({ stored, repo, view, shown, id, over, edge }) => {
  if (id === over) return toRecord(stored);
  const order = getGroupOrder({ stored, repo, view }).filter((g) => g !== id);
  const others = shown.filter((g) => g !== id);
  const at = edge === "before"
    ? over === others[0] ? 0 : order.indexOf(over)
    : over === others[others.length - 1] ? order.length : order.indexOf(over) + 1;
  return withOrder({ stored, repo, view, order: [...order.slice(0, at), id, ...order.slice(at)] });
};

/** @param {OrderAt} params */
export const dropOrder = (params) => withOrder({ ...params, order: null });

// A new saved filter starts with the order on screen as it is saved; one saved again keeps its own.
/** @param {OrderAt & { from: string, isNew: boolean }} params from: the view on screen. */
export const copyOrder = ({ stored, repo, view, from, isNew }) => (isNew ? withOrder({ stored, repo, view, order: getGroupOrder({ stored, repo, view: from }) }) : toRecord(stored));
