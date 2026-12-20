// The sidebar tree's shared state (slice 2.6, 04 ★4 ★5): the multi-select, whether the tree has
// the keyboard, and requests other parts make of it (take the keyboard, show a row). Thin: the
// rules are model/treeNav.js. The selection is shared, so the tab row's esc can clear it too.
import { readStore, writeStore } from "./shared.js";
import { readWorld } from "./live.js";
import { showToast } from "./toasts.js";
import { readSelection as cleanSelection, getSectionMove, getSelMove, getPinAll, NO_SELECTION } from "../model/treeNav.js";
import { queueRowAction } from "./rowActions.js";

/** @typedef {import("../model/treeNav.js").TreeSelection} TreeSelection */

/** @returns {TreeSelection} */
export const readSelection = () => cleanSelection({ sel: readStore("sel"), memberIds: readWorld().members.map((m) => m.id) });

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

// ⌥↑ ⌥↓ on a row (desk.js moveBetweenSections). Until custom views (2.8) it only explains; 2.8
// moves the team of `id` one section in `dir` (-1 up, 1 down).
/** @param {{ id: string, dir: number }} _move */
export const moveTeamSection = (_move) => {
  const move = getSectionMove({ side: String(readStore("side")), lens: String(readStore("lens")) });
  switch (move.kind) {
    case "none":
      return;
    case "toast":
      showToast({ text: move.text });
      return;
    case "move":
      // 2.8 moves the team a section here.
      return;
    default:
      throw new Error(`unknown section move ${JSON.stringify(move)}`);
  }
};

// The selection bar's buttons (desk.js selAction).
/** @param {"move" | "pin" | "close" | "clear"} act */
export const runSelAction = (act) => {
  const { ids } = readSelection();
  switch (act) {
    case "clear":
      clearSelection();
      return;
    case "pin":
      if (ids.length) queueRowAction({ kind: "pin", ids, isOn: getPinAll({ ids, members: readWorld().members }) });
      return;
    case "close":
      clearSelection();
      if (ids.length) queueRowAction({ kind: "close", ids });
      return;
    case "move": {
      const move = getSelMove({});
      if (move.kind === "toast") showToast({ text: move.text });
      return;
    }
    default:
      throw new Error(`unknown selection action ${act}`);
  }
};
