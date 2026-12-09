// The On-call list's bulk selection: which rows are picked, the anchor a shift+click ranges from,
// the bar over the picks and the undo after Mark as seen. Pure: the view holds the state.

import { needsAttention, seenKey } from "./decisions.js";

/** @typedef {import("./decisions.js").Decision} Decision */

// ids: the picked rows' ids, in the order they were picked. anchor: the last row clicked without shift.
/** @typedef {{ ids: string[], anchor: string | null }} Selection */
/** @typedef {{ shift: boolean, control: boolean, alt: boolean, platform: boolean }} ClickModifiers */

// A click on a row: "open" keeps today's behaviour (pick the row, open its details);
// "select" changes the selection instead.
/**
 * @param {{ selection: Selection, shown: string[], id: string, modifiers: ClickModifiers, isOnBox: boolean }} params
 * @returns {{ kind: "open" | "select", selection: Selection }}
 */
export const getRowClick = ({ selection, shown, id, modifiers, isOnBox }) => {
  const { anchor } = selection;
  if (modifiers.shift && anchor !== null && shown.includes(anchor)) {
    return { kind: "select", selection: { ids: selectRange({ ids: selection.ids, shown, from: anchor, to: id }), anchor } };
  }
  const isToggle = modifiers.shift || modifiers.platform || modifiers.control || isOnBox || selection.ids.length > 0;
  if (isToggle) return { kind: "select", selection: { ids: toggleSelected({ ids: selection.ids, id }), anchor: id } };
  return { kind: "open", selection: { ...selection, anchor: id } };
};

/** @param {{ ids: string[], id: string }} params */
const toggleSelected = ({ ids, id }) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);

// The rows from the anchor to the clicked one take the anchor's state: added when the anchor is
// picked or nothing is (a plain click before), else removed.
/** @param {{ ids: string[], shown: string[], from: string, to: string }} params */
const selectRange = ({ ids, shown, from, to }) => {
  const [start, end] = [shown.indexOf(from), shown.indexOf(to)].sort((a, b) => a - b);
  const range = shown.slice(start, end + 1);
  const isAdding = ids.length === 0 || ids.includes(from);
  return isAdding ? [...ids, ...range.filter((i) => !ids.includes(i))] : ids.filter((i) => !range.includes(i));
};

// Each render: a row that left the shown list (filtered out, marked out of Needs you, another view)
// leaves the selection.
/** @param {{ selection: Selection, shown: string[] }} params @returns {Selection} */
export const pruneSelection = ({ selection, shown }) => ({
  ids: selection.ids.filter((i) => shown.includes(i)),
  anchor: selection.anchor !== null && shown.includes(selection.anchor) ? selection.anchor : null,
});

// Every shown row added to the picks.
/** @param {{ selection: Selection, shown: string[] }} params @returns {Selection} */
export const selectAll = ({ selection, shown }) => ({ ...selection, ids: [...selection.ids, ...shown.filter((i) => !selection.ids.includes(i))] });

// The bar over the picks: how many, whether they are every shown row, and what Mark as seen
// takes: only the picks in Needs you, so its undo never unmarks a row seen before.
/** @param {{ selected: Decision[], shownCount: number, seen: string[] }} params */
export const getSelectionBar = ({ selected, shownCount, seen }) => {
  const count = selected.length;
  const toMark = selected.filter((d) => needsAttention(d) && !seen.includes(seenKey(d)));
  const isMarkDisabled = toMark.length === 0;
  return {
    count, shownCount, isAll: count === shownCount, toMark,
    markLabel: isMarkDisabled || toMark.length === count ? "Mark as seen" : `Mark ${toMark.length} as seen`,
    markTip: isMarkDisabled ? "Nothing in the selection is in Needs you" : "Out of Needs you, kept in All",
    isMarkDisabled,
  };
};

// The list's selection keys, by their chord (gpui spells the platform key cmd on every OS).
// cmd+Z is not one: the Omnia layout binds it to gh44-omnia.undo (getUndoTarget).
/** @typedef {"clear" | "selectAll"} SelectionKey */
/** @type {Record<string, SelectionKey>} */
const SELECTION_KEYS = { escape: "clear", "cmd-a": "selectAll" };

/** @param {string} keystroke @returns {SelectionKey | null} */
export const getSelectionKey = (keystroke) => SELECTION_KEYS[keystroke] ?? null;

// How long the undo toast stays after Mark as seen.
export const UNDO_MS = 6_000;

// The last Mark as seen: the rows it marked (only those, so undo unmarks nothing else) and when.
/** @typedef {{ decisions: Decision[], at: number }} Undo */

/** @param {{ undo: Undo | null, now: number }} params */
export const isUndoShown = ({ undo, now }) => undo !== null && now - undo.at < UNDO_MS;

// What ⌘Z (gh44-omnia.undo) undoes: the On-call Mark as seen while its toast shows, else the
// agents list's last close, as before.
export const UNDO_CLOSE_COMMAND = "gh44-agents.undo-close";
/** @param {{ undo: Undo | null, now: number }} params @returns {"oncall" | "close"} */
export const getUndoTarget = ({ undo, now }) => (isUndoShown({ undo, now }) ? "oncall" : "close");

/** @param {number} count */
export const getUndoText = (count) => `Marked ${count} issue${count === 1 ? "" : "s"} as seen`;
