// Raising Desk's toast (model/toasts.js). Any part raises one; the toast part draws it, and
// io/undo.js runs its Undo (the button, ⌘Z). Thin.
import { pushToast, dropToast } from "../model/toasts.js";
import { readStore, writeStore } from "./shared.js";

let seq = 0;

/** @param {{ text: string, undo?: import("../model/toasts.js").UndoAction | null }} params */
export const showToast = ({ text, undo = null }) => {
  const now = Date.now();
  seq += 1;
  writeStore({ name: "toasts", value: pushToast({ id: `toast-${now}-${seq}`, text, undo, now }) });
};

/** @param {string} id */
export const dismissToast = (id) => writeStore({ name: "toasts", value: dropToast({ toasts: readStore("toasts"), id }) });
