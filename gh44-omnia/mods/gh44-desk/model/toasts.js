// Pure, so tests/ can load it.
// Desk's toast (05 Q27, desk.js toast): one at a time, bottom left over the status bar, 5.2s with
// Undo and 2.6s without. Toasts live in omnia.desk.toasts so any part can raise one and the toast
// part draws it; an Undo is a plain action ({ kind, ... }) that io/undo.js runs, since shared()
// holds JSON only.

export const TOAST_MS = { undo: 5200, plain: 2600 };

/**
 * @typedef {{ kind: string, [key: string]: unknown }} UndoAction
 * @typedef {{ id: string, text: string, undo: UndoAction | null, at: number }} Toast
 */

/** @param {Toast} toast */
export const getToastMs = (toast) => (toast.undo ? TOAST_MS.undo : TOAST_MS.plain);

// A new toast replaces the one showing (the comp has one toast element).
/** @param {{ id: string, text: string, undo?: UndoAction | null, now: number }} params @returns {Toast[]} */
export const pushToast = ({ id, text, undo = null, now }) => [{ id, text, undo, at: now }];

// The toast to show now, or null once its time is up.
/** @param {{ toasts: Toast[] | null | undefined, now: number }} params @returns {Toast | null} */
export const getShownToast = ({ toasts, now }) => {
  const last = (toasts ?? []).at(-1) ?? null;
  if (!last || typeof last.at !== "number") return null;
  return now - last.at < getToastMs(last) ? last : null;
};

// How long the shown toast stays, from now.
/** @param {{ toast: Toast, now: number }} params */
export const getToastLeftMs = ({ toast, now }) => Math.max(0, toast.at + getToastMs(toast) - now);

/** @param {{ toasts: Toast[] | null | undefined, id: string }} params @returns {Toast[]} */
export const dropToast = ({ toasts, id }) => (toasts ?? []).filter((t) => t.id !== id);

// ⌘Z: the Undo of the toast still showing, as today's ⌘Z undoes the newest close whose toast
// shows (gh44-agents closedList.js). Nothing once the toast is gone.
/** @param {{ toasts: Toast[] | null | undefined, now: number }} params @returns {Toast | null} */
export const getUndoToast = ({ toasts, now }) => {
  const shown = getShownToast({ toasts, now });
  return shown?.undo ? shown : null;
};

// "Closed the tab. <name> keeps running in the sidebar." (desk.js closeTab)
/** @param {string} name */
export const getClosedTabText = (name) => `Closed the tab. ${name} keeps running in the sidebar.`;
