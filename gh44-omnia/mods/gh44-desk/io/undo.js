// Undo actions from toasts (model/toasts.js UndoAction): shared() holds JSON, so an Undo is a kind
// plus its data, run here. Later slices append their kinds (rename, close, move, ...).
import { restoreTab } from "../model/tabs.js";
import { getUndoToast } from "../model/toasts.js";
import { readStore, writeStore } from "./shared.js";
import { stageTab } from "./tabs.js";
import { dismissToast } from "./toasts.js";
import { restoreSnapshot, restoreDemo } from "./diff.js";
import { queueRowAction } from "./rowActions.js";
import { restoreReviewComments } from "./review.js";
import { runViewUndo } from "./views.js";
import { runDropUndo } from "./drop.js";
import { restoreNwDraft, writeOpenPrompt } from "./newWork.js";

// Slice 5.5: Discard file's Undo also puts the file's review comments back (action.comments).
/** @param {any} comments */
const restoreFileComments = (comments) => {
  if (comments) restoreReviewComments(comments);
};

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
    // Slice 5.4: Stage, Unstage and Discard on a diff put their git snapshot back (io/diff.js).
    case "diffRestore":
      restoreSnapshot({ snapshot: /** @type {any} */ (action.snapshot), reopen: /** @type {any} */ (action.reopen ?? null) });
      restoreFileComments(action.comments);
      return;
    case "diffDemo":
      restoreDemo({ state: action.state ?? {}, reopen: /** @type {any} */ (action.reopen ?? null) });
      restoreFileComments(action.comments);
      return;
    // Slice 5.5: Discard comments puts the author's review comments back (io/review.js).
    case "reviewRestore":
      restoreReviewComments({ author: String(action.author ?? ""), comments: /** @type {any} */ (action.comments ?? []), isDemoMode: action.isDemoMode === true });
      return;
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
    // A deleted New work draft comes back to the rail (io/newWork.js deleteNwDraft).
    case "draftRestore":
      restoreNwDraft(/** @type {any} */ (action.draft));
      return;
    // A discarded New work prompt is back for the next open (io/newWork.js discardOpenPrompt).
    case "promptRestore":
      writeOpenPrompt(/** @type {any} */ (action.prompt));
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
