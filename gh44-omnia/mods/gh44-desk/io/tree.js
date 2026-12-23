// The sidebar tree's shared state (slice 2.6, 04 ★4 ★5): the multi-select, whether the tree has
// the keyboard, and requests other parts make of it (take the keyboard, show a row). Thin: the
// rules are model/treeNav.js. The selection is shared, so the tab row's esc can clear it too.
import { readStore, writeStore } from "./shared.js";
import { readWorld, readInput } from "./live.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { showToast } from "./toasts.js";
import { readSelection as cleanSelection, getSectionMove, getSelMove, getPinAll, NO_SELECTION } from "../model/treeNav.js";
import { queueRowAction, openRowMenu } from "./rowActions.js";
import { readViewIds, stepTeamSection } from "./views.js";

/** @typedef {import("../model/treeNav.js").TreeSelection} TreeSelection */

/** @returns {TreeSelection} */
export const readSelection = () => cleanSelection({ sel: readStore("sel"), liveIds: [...readWorld().members, ...getDeskTerminals(readInput())].map((x) => x.id) });

// How many of the selected rows are terminals.
/** @param {string[]} ids */
export const countSelectedTerminals = (ids) => getDeskTerminals(readInput()).filter((t) => ids.includes(t.id)).length;

// A press outside the selected rows clears the selection. With a menu open it only closes the
// menu, which may act on the selection (the bar's Move).
export const clearSelectionOnPress = () => {
  if (readStore("menuOverlay") || readSelection().ids.length === 0) return;
  clearSelection();
};

/** @param {TreeSelection} sel */
export const writeSelection = (sel) => writeStore({ name: "sel", value: sel });

// esc (desk.js clearSel): true when there was a selection to clear.
export const clearSelection = () => {
  const had = readSelection().ids.length > 0;
  writeStore({ name: "sel", value: NO_SELECTION });
  return had;
};

// Whether the tree has the keyboard, and the agent of its keyboard row (⌥↑ ⌥↓ move that team).
/** @param {{ id: string | null } | null} value */
export const writeTreeFocus = (value) => writeStore({ name: "treeFocus", value });

/** @returns {{ id: string | null } | null} */
export const readTreeFocus = () => {
  const v = /** @type {any} */ (readStore("treeFocus"));
  return v && typeof v === "object" ? { id: typeof v.id === "string" ? v.id : null } : null;
};

// Ask the sidebar to take the keyboard, on a row key or where it was; isMenu then opens that row's
// menu as ⇧F10 does (render checks).
/** @param {{ key?: string | null, isMenu?: boolean }} [params] */
export const askTreeFocus = ({ key = null, isMenu = false } = {}) => writeStore({ name: "treeAsk", value: { key, at: Date.now(), isMenu } });

// Ask the sidebar to scroll an agent's row into view (desk.js stepRow scrollIntoView).
/** @param {string} id */
export const revealRow = (id) => writeStore({ name: "treeReveal", value: { id, at: Date.now() } });

// ⌥↑ ⌥↓ on a row (desk.js moveBetweenSections): in a custom view the team of `id` moves one section
// in `dir` (-1 up, 1 down; io/views.js); elsewhere a toast explains, Merged does nothing.
/** @param {{ id: string, dir: number }} move */
export const moveTeamSection = ({ id, dir }) => {
  const move = getSectionMove({ side: String(readStore("side")), lens: String(readStore("lens")), viewIds: readViewIds() });
  switch (move.kind) {
    case "none":
      return;
    case "toast":
      showToast({ text: move.text });
      return;
    case "move":
      void stepTeamSection({ id, dir: dir > 0 ? 1 : -1 });
      return;
    default:
      throw new Error(`unknown section move ${JSON.stringify(move)}`);
  }
};

// The selection bar's buttons (desk.js selAction). spot: under Move, where its menu opens.
/** @param {"move" | "pin" | "close" | "clear"} act @param {{ spot?: import("../model/menus.js").MenuSpot | null }} [params] */
export const runSelAction = (act, { spot = null } = {}) => {
  const { ids } = readSelection();
  switch (act) {
    case "clear":
      clearSelection();
      return;
    case "pin":
      if (ids.length) queueRowAction({ kind: "pin", ids, isOn: getPinAll({ ids, members: readWorld().members }) });
      return;
    // Round 8 item 6: it asks first; once closed, the selection drops the ids (readSelection).
    case "close":
      if (ids.length) queueRowAction({ kind: "close", ids });
      return;
    case "move": {
      const move = getSelMove({ viewIds: readViewIds() });
      if (move.kind === "toast") showToast({ text: move.text });
      else openRowMenu({ menuKey: "selmove:", spot });
      return;
    }
    default:
      throw new Error(`unknown selection action ${act}`);
  }
};
