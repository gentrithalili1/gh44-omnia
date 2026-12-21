// Undo actions from toasts (model/toasts.js UndoAction): shared() holds JSON, so an Undo is a kind
// plus its data, run here. Later slices append their kinds (rename, close, move, ...).
import { restoreTab } from "../model/tabs.js";
import { getUndoToast } from "../model/toasts.js";
import { readStore, writeStore } from "./shared.js";
import { stageTab } from "./tabs.js";
import { dismissToast } from "./toasts.js";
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

// Run a toast's Undo and take the toast away (its Undo button, ⌘Z).
/** @param {import("../model/toasts.js").Toast} toast */
export const undoToast = (toast) => {
  dismissToast(toast.id);
  if (toast.undo) runUndo(toast.undo);
};

// ⌘Z: the Undo of the toast still showing; nothing when none shows.
export const undoShownToast = () => {
  const toast = getUndoToast({ toasts: readStore("toasts"), now: Date.now() });
  if (toast) undoToast(toast);
  return toast !== null;
};
