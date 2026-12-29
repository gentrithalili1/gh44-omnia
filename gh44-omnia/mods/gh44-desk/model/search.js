// Pure, so tests/ can load it.
// The sidebar's filters (F38, F39): Name contains finds agents by name and terminals by name, command
// or port; rules narrow agents only; `is:closed` (Recently closed) adds the closed agents, each close
// with its closed team. model/sidebar.js draws what is found in the view's own groups, so the
// keyboard tree and ⌥↑ ⌥↓ walk exactly what shows. The chips and the dropdown: model/sideFilters.js.
import { matches, readRules, getUnknownToken, CLOSED_STATUS } from "./rules.js";

/** @typedef {import("./rules.js").Rule} Rule */
/** @typedef {{ query: string, tokens: Rule[] }} SearchState */

/** @type {SearchState} */
export const NO_SEARCH = { query: "", tokens: [] };

export const SEARCH_COPY = {
  noMatch: "No agent matches right now. Saved as a view, it fills in when one does.",
  noMatchMerged: "No agent matches right now.",
  noClosed: "No agent closed recently.",
  nothing: "Nothing matches ",
  noAgent: "No agent matches ",
  noTerminal: "No terminal matches.",
  /** @param {string} query */
  start: (query) => `Start “${query}” as new work`,
  takes: " takes ",
  finish: ". Finish with a space.",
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
 * What the filters leave. terminals: those with the text, all of them without one; empty: the line
 * when no agent is left; unknown: what an unfinished token's key takes; start: the "Start '…' as new
 * work" text, when plain text finds nothing at all; closed: the closed rows under `is:closed`, a
 * close kept whole with its team when any of its agents matches.
 * @typedef {{ agents: import("./world.js").DeskMember[], terminals: import("./sidebar.js").DeskTerminal[], closed: import("./sidebar.js").ClosedRow[],
 *   empty: TextRun[] | null, unknown: TextRun[] | null, start: { text: string, query: string } | null }} SearchResults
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
 *   closed?: import("./sidebar.js").ClosedRow[], search: SearchState, isMerged?: boolean }} params
 * @returns {SearchResults}
 */
export const getSearchResults = ({ world, terminals = [], ports = {}, closed = [], search, isMerged = false }) => {
  const { query, tokens } = search;
  const ql = query.toLowerCase();
  const hit = (/** @type {unknown} */ s) => String(s ?? "").toLowerCase().includes(ql);
  const agents = world.members.filter((m) => (tokens.length === 0 || matches({ member: m, rules: tokens, world })) && (!query || hit(m.name) || hit(m.label)));
  const terms = query ? terminals.filter((t) => hit(t.name) || hit(t.cmd) || (ports[t.id] ?? []).some((p) => hit(p))) : terminals;
  const isClosed = hasClosedFilter(tokens);
  // A closed agent as the rules see it: state closed, under the close it belongs to.
  const isHit = (/** @type {import("./sidebar.js").ClosedRow} */ c) => matches({ member: { id: c.id, name: c.name, space: c.space, state: CLOSED_STATUS, root: c.top ?? c.id }, rules: tokens, world })
    && (!query || hit(c.name));
  const tops = new Set(isClosed ? closed.filter(isHit).map((c) => c.top ?? c.id) : []);
  const shut = closed.filter((c) => tops.has(c.top ?? c.id));
  const isNone = agents.length === 0 && shut.length === 0;
  const isNothing = isNone && tokens.length === 0 && terms.length === 0;
  /** @returns {TextRun[]} */
  const getEmpty = () => {
    if (tokens.length === 0) return [{ text: isNothing ? SEARCH_COPY.nothing : SEARCH_COPY.noAgent, kind: "plain" }, { text: query, kind: "strong" }, { text: ".", kind: "plain" }];
    return [{ text: isClosed ? SEARCH_COPY.noClosed : isMerged ? SEARCH_COPY.noMatchMerged : SEARCH_COPY.noMatch, kind: "plain" }];
  };
  return {
    agents, terminals: terms, closed: shut, empty: isNone ? getEmpty() : null,
    unknown: isNone ? unknownRuns(getUnknownToken({ query, world })) : null,
    start: isNothing ? { text: SEARCH_COPY.start(query), query } : null,
  };
};
