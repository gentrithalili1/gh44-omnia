// Pure, so tests/ can load it.
// Back and forward through the agents this window showed (round 8, spike clean-back, as Gentrit
// corrected it: a back control after a jump, no path).
// Every jump onto the stage (io/stage.js putOnStage: a name or link in Clean, a terminal link, the
// sidebar, a tab) pushes the agent shown before it, with whether its pane was full screen; ⌘[ and
// ⌘] walk the lists without pushing. Moves inside the shown team's panes are not jumps.
// Stored as omnia.desk.history: { back, fwd }, newest last, each capped at HISTORY_MAX.

export const HISTORY_MAX = 20;

/** @typedef {{ id: string, isZoomed: boolean }} Visit */
/** @typedef {{ back: Visit[], fwd: Visit[] }} History */
/** @typedef {"back" | "fwd"} HistoryDir */

/** @param {unknown} value @returns {value is Visit} */
const isVisit = (value) => typeof value === "object" && value !== null && typeof (/** @type {any} */ (value).id) === "string";

// A stored value as a History: anything else reads as empty.
/** @param {unknown} value @returns {History} */
export const readHistory = (value) => {
  const raw = /** @type {any} */ (value) ?? {};
  const list = (/** @type {unknown} */ x) => (Array.isArray(x) ? x.filter(isVisit).map((v) => ({ id: v.id, isZoomed: v.isZoomed === true })) : []);
  return { back: list(raw.back), fwd: list(raw.fwd) };
};

// A jump from `from` to `to`: from goes on the back list, forward empties. A jump to the agent
// already shown, or from none, changes nothing.
/** @param {{ history: History, from: Visit | null, to: string }} params @returns {History} */
export const withVisit = ({ history, from, to }) => {
  if (!from || from.id === to) return history;
  return { back: [...history.back, from].slice(-HISTORY_MAX), fwd: [] };
};

// The last entry of a list that is not `current` and is still an agent: the ones dropped on the
// way are gone (closed) or the agent shown now.
/** @param {{ list: Visit[], current: string | null, isKnown: (id: string) => boolean }} params */
const findLast = ({ list, current, isKnown }) => {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].id !== current && isKnown(list[i].id)) return i;
  }
  return -1;
};

// Where back or forward goes from `current`, or null when nothing is there.
/** @param {{ history: History, dir: HistoryDir, current: string | null, isKnown: (id: string) => boolean }} params @returns {Visit | null} */
export const getHistoryTarget = ({ history, dir, current, isKnown }) => {
  const list = dir === "back" ? history.back : history.fwd;
  const at = findLast({ list, current, isKnown });
  return at < 0 ? null : list[at];
};

// One step back or forward: the target, and the lists after it (the agent shown now goes on the
// other list). Null when there is nowhere to go.
/**
 * @param {{ history: History, dir: HistoryDir, current: Visit | null, isKnown: (id: string) => boolean }} params
 * @returns {{ target: Visit, history: History } | null}
 */
export const getHistoryStep = ({ history, dir, current, isKnown }) => {
  if (dir !== "back" && dir !== "fwd") throw new Error(`unknown history step: ${dir}`);
  const from = dir === "back" ? history.back : history.fwd;
  const to = dir === "back" ? history.fwd : history.back;
  const at = findLast({ list: from, current: current?.id ?? null, isKnown });
  if (at < 0) return null;
  const left = from.slice(0, at);
  const added = current && current.id !== from[at].id ? [...to, current].slice(-HISTORY_MAX) : to;
  return {
    target: from[at],
    history: dir === "back" ? { back: left, fwd: added } : { back: added, fwd: left },
  };
};

// The head's back button: shown after a jump, naming where back goes (a sub agent opened from its
// lead shows ‹ <lead>). Never on a lead going down to one of its own sub agents (Gentrit, round 8).
/** @param {{ target: Visit | null, targetLead: string | null, current: string }} params @returns {boolean} */
export const isBackShown = ({ target, targetLead, current }) => target !== null && target.id !== current && targetLead !== current;
