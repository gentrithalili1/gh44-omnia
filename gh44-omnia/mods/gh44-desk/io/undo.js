// Undo actions from toasts (model/toasts.js UndoAction): shared() holds JSON, so an Undo is a kind
// plus its data, run here. Later slices append their kinds (rename, close, move, ...).
import { restoreTab } from "../model/tabs.js";
import { readStore, writeStore } from "./shared.js";
import { stageTab } from "./tabs.js";
import { takeUndo } from "./toasts.js";
import { queueRowAction } from "./rowActions.js";
import { runViewUndo } from "./views.js";
import { runDropUndo } from "./drop.js";

/** @param {import("../model/toasts.js").UndoAction} action */
const runUndo = (action) => {
  switch (action.kind) {
    case "restoreTab": {
      const tab = /** @type {import("../model/tabs.js").DeskTab} */ (action.tab);
      const next = restoreTab({ tabs: readStore("tabs"), active: readStore("active"), tab, index: Number(action.index ?? 0) });
      writeStore({ name: "tabs", value: next.tabs });
      writeStore({ name: "active", value: next.active });
      stageTab(tab);
      return;
    }
    // Slice 2.5: a row action's Undo is another row action (rename back, resume, reopen), run by the tab row.
    case "rowAct":
      queueRowAction(/** @type {any} */ (action.action));
      return;
    // Slice 2.8: custom views put back what a delete, a rule change or a move changed (io/views.js).
    case "view":
      runViewUndo(action.op);
      return;
    // Slice 2.9: a drag's move goes back (labels, tabs, notes; io/drop.js).
    case "drop":
      runDropUndo(action.op);
      return;
    default:
      throw new Error(`gh44-desk: no undo for "${action.kind}"`);
  }
};

// Runs a toast's Undo and takes its card away: the card's button sends its id, ⌘Z none (the newest
// card that still shows; nothing when none does).
/** @param {string | null} id */
export const undoToast = (id) => {
  const undo = takeUndo(id);
  if (undo) runUndo(undo);
};
