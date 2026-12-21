// Pure, so tests/ can load it.
// Search in the sidebar (F38, F39; desk.js treeSearch, unknownToken): plain text finds agents (name,
// note, space, label) and terminals (name, command, port); filter tokens narrow agents only, and
// terminals then drop out; `is:closed` (Recently closed) adds the closed agents, each close with its
// closed team. model/sidebar.js turns the result into rows, so the keyboard tree and
// ⌥↑ ⌥↓ walk exactly what shows.
import { matches, readRules, getUnknownToken, CLOSED_STATUS } from "./rules.js";

/** @typedef {import("./rules.js").Rule} Rule */
/** @typedef {{ query: string, tokens: Rule[] }} SearchState */

/** @type {SearchState} */
export const NO_SEARCH = { query: "", tokens: [] };

// Copy from comps/b/desk.js, verbatim.
export const SEARCH_COPY = {
  placeholder: "Search",
  fieldLabel: "Search agents, spaces and terminals. Filters: is:, space:, lead:, on:",
  filterLabel: "Filter agents",
  filterTip: "Filter  is:needs  space:theme  lead:\"…\"  on:mini",
  agents: "Agents",
  terminals: "Terminals",
  /** @param {number} n */
  matchCount: (n) => (n === 1 ? "1 agent matches" : `${n} agents match`),
  saveAsView: "Save as view",
  saveTip: "A view with these rules: teams join and leave it as they match",
  noMatch: "No agent matches right now. Saved as a view, it fills in when one does.",
  noMatchMerged: "No agent matches right now.",
  noClosed: "No agent closed recently.",
  nothing: "Nothing matches ",
  /** @param {string} query */
  start: (query) => `Start “${query}” as new work`,
  takes: " takes ",
  finish: ". Finish with a space.",
  /** @param {{ text: string, isNot: boolean }} params */
  chipTip: ({ text, isNot }) => `${text}. Click to ${isNot ? "include" : "exclude"}`,
  /** @param {string} token */
  removeChip: (token) => `Remove filter ${token}`,
};

// The stored search (omnia.desk.search) as a clean value.
/** @param {unknown} raw @returns {SearchState} */
export const readSearch = (raw) => {
  const s = /** @type {{ query?: unknown, tokens?: unknown } | null} */ (raw && typeof raw === "object" ? raw : null);
  return { query: typeof s?.query === "string" ? s.query.trim() : "", tokens: readRules(s?.tokens) };
};

// Whether the tokens hold the Recently closed filter (`is:closed`).
/** @param {Rule[]} tokens */
export const hasClosedFilter = (tokens) => tokens.some((t) => t.field === "status" && t.op === "is" && t.value === CLOSED_STATUS);

/** @param {SearchState | null | undefined} search */
export const isSearching = (search) => Boolean(search && (search.query || search.tokens.length > 0));

/**
 * A run of a hint's text: plain, strong (the query) or code (a token key or value).
 * @typedef {{ text: string, kind: "plain" | "strong" | "code" }} TextRun
 */

// A hint's runs as words for a wrapping row: each word keeps its kind and whether a space follows it.
/** @typedef {{ text: string, kind: TextRun["kind"], isSpaced: boolean }} TextWord */
/** @param {TextRun[]} runs @returns {TextWord[]} */
export const getTextWords = (runs) => {
  /** @type {TextWord[]} */
  const words = [];
  for (const run of runs) {
    for (const piece of run.text.split(/( +)/)) {
      if (!piece) continue;
      if (/^ +$/.test(piece)) {
        const last = words[words.length - 1];
        if (last) last.isSpaced = true;
        continue;
      }
      words.push({ text: piece, kind: run.kind, isSpaced: false });
    }
  }
  return words;
};

/**
 * What the search shows (desk.js treeSearch).
 * isFiltered: tokens narrow agents; head: "n agents match" and whether Save as view is offered
 * (Sections only, slice 2.10); empty: the no-match line; unknown: what an unfinished token's key
 * takes; start: the "Start '…' as new work" text (plain text only); closed: the closed rows under
 * `is:closed`, a close kept whole with its team when any of its agents matches.
 * @typedef {{ isFiltered: boolean, agents: import("./world.js").DeskMember[], terminals: import("./sidebar.js").DeskTerminal[],
 *   closed: import("./sidebar.js").ClosedRow[],
 *   head: { text: string, hasSave: boolean } | null, empty: TextRun[] | null, unknown: TextRun[] | null, start: { text: string, query: string } | null }} SearchResults
 */

// An unknown token's hint as runs: "`is:` takes `needs` `blocked` …. Finish with a space."
/** @param {{ key: string, values: string[] } | null} unknown @returns {TextRun[] | null} */
const unknownRuns = (unknown) => {
  if (!unknown) return null;
  /** @type {TextRun[]} */
  const runs = [{ text: `${unknown.key}:`, kind: "code" }, { text: SEARCH_COPY.takes, kind: "plain" }];
  unknown.values.forEach((v, i) => {
    if (i > 0) runs.push({ text: " ", kind: "plain" });
    runs.push({ text: v, kind: "code" });
  });
  runs.push({ text: SEARCH_COPY.finish, kind: "plain" });
  return runs;
};

/**
 * @param {{ world: import("./world.js").DeskWorld, terminals?: import("./sidebar.js").DeskTerminal[], ports?: Record<string, number[]>,
 *   closed?: import("./sidebar.js").ClosedRow[], unseen?: ReadonlySet<string> | null, search: SearchState, isMerged?: boolean }} params
 * @returns {SearchResults}
 */
export const getSearchResults = ({ world, terminals = [], ports = {}, closed = [], unseen = null, search, isMerged = false }) => {
  const { query, tokens } = search;
  const ql = query.toLowerCase();
  const hit = (/** @type {unknown} */ s) => String(s ?? "").toLowerCase().includes(ql);
  const spaceName = (/** @type {string | null} */ id) => (id ? world.spaces.find((s) => s.id === id)?.name ?? "" : "");
  const agents = world.members.filter((m) => (tokens.length === 0 || matches({ member: m, rules: tokens, world, unseen }))
    && (!query || hit(m.name) || hit(m.msg) || hit(spaceName(m.space)) || hit(m.label)));
  const unknown = unknownRuns(getUnknownToken({ query, world }));
  if (tokens.length > 0) {
    const isClosed = hasClosedFilter(tokens);
    // A closed agent as the rules see it: state closed, under the close it belongs to.
    const isHit = (/** @type {import("./sidebar.js").ClosedRow} */ c) => matches({ member: { id: c.id, name: c.name, space: c.space, state: CLOSED_STATUS, root: c.top ?? c.id }, rules: tokens, world })
      && (!query || hit(c.name) || hit(spaceName(c.space)));
    const tops = new Set(isClosed ? closed.filter(isHit).map((c) => c.top ?? c.id) : []);
    const shut = closed.filter((c) => tops.has(c.top ?? c.id));
    const count = agents.length + shut.length;
    // V2: what you filtered becomes a view in one click; views belong to Sections, so Merged
    // filters without offering to save. Closed agents are not a view's.
    const noMatch = isClosed ? SEARCH_COPY.noClosed : isMerged ? SEARCH_COPY.noMatchMerged : SEARCH_COPY.noMatch;
    return {
      isFiltered: true, agents, terminals: [], closed: shut,
      head: { text: SEARCH_COPY.matchCount(count), hasSave: !isMerged && !isClosed },
      empty: count === 0 ? [{ text: noMatch, kind: "plain" }] : null,
      unknown, start: null,
    };
  }
  // Filters narrow agents only; terminals show for plain text.
  const terms = terminals.filter((t) => hit(t.name) || hit(t.cmd) || (ports[t.id] ?? []).some((p) => hit(p)));
  const isNone = agents.length === 0 && terms.length === 0;
  return {
    isFiltered: false, agents, terminals: terms, closed: [], head: null,
    empty: isNone ? [{ text: SEARCH_COPY.nothing, kind: "plain" }, { text: query, kind: "strong" }, { text: ".", kind: "plain" }] : null,
    unknown: isNone ? unknown : null,
    start: { text: SEARCH_COPY.start(query), query },
  };
};
