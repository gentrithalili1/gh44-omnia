// Raising Desk's toasts (model/toasts.js): Herdr notifications that gh44-toasts draws, as in the
// gh44-omnia layout. io/undo.js runs a card's Undo (its button, ⌘Z). Thin.
import { notify, shared, setShared } from "herdr";
import { getNote, pushUndo, dropUndo, findUndo, dropCard } from "../model/toasts.js";
import { SHARED_KEYS } from "../lib/agents/stores.js";
import { readStore, writeStore } from "./shared.js";

let seq = 0;

/** @param {{ text: string, undo?: import("../model/toasts.js").UndoAction | null }} params */
export const showToast = ({ text, undo = null }) => {
  const now = Date.now();
  seq += 1;
  const id = `${now}-${seq}`;
  if (undo) writeStore({ name: "toasts", value: pushUndo({ pending: readStore("toasts"), id, undo, now }) });
  notify(getNote({ id, text, hasUndo: undo !== null }));
};

// Takes the Undo to run out of the store and its card off the screen: the card's own (id), or for ⌘Z
// (id null) the newest that still shows. null when there is none.
/** @param {string | null} id @returns {import("../model/toasts.js").UndoAction | null} */
export const takeUndo = (id) => {
  const cards = shared(SHARED_KEYS.toasts);
  const pending = readStore("toasts");
  const found = findUndo({ pending, cards, id, now: Date.now() });
  if (!found) return null;
  writeStore({ name: "toasts", value: dropUndo({ pending, id: found.id }) });
  if (Array.isArray(cards)) setShared(SHARED_KEYS.toasts, dropCard({ cards, id: found.id }));
  return found.undo;
};
