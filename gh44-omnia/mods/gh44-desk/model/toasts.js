// Pure, so tests/ can load it.
// Desk's toasts are Herdr notifications, drawn by gh44-toasts as in the gh44-omnia layout: cards in
// the top right corner, newest on top. This turns Desk's one-line texts into a card's title, body and
// level, and keeps the Undo of each card in omnia.desk.toasts: an Undo is a plain action
// ({ kind, ... }) that io/undo.js runs, since shared() holds JSON only.

// As gh44-agents' UNDO_TOAST_MS; a card without Undo keeps gh44-toasts' own times.
export const UNDO_MS = 8_000;
const UNDO_COMMAND = "gh44-desk.undo:";
const UNDO_LABEL = "Undo";
const UNDO_SHORTCUT = "⌘Z";
const FAILED = "Could not ";

/**
 * @typedef {{ kind: string, [key: string]: unknown }} UndoAction
 * @typedef {{ id: string, undo: UndoAction, until: number }} PendingUndo
 * @typedef {{ title: string, body: string, level: "info" | "success" | "warning", timeout?: number,
 *   action?: { name: string, args: Record<string, unknown> } }} Note
 */

// A card's title is one line of about 40 characters: a failure's reason, a text's second sentence and
// what it says in brackets at its end go to the body.
/** @param {string} text @returns {{ title: string, body: string }} */
export const splitToast = (text) => {
  const reasonAt = text.startsWith(FAILED) ? text.indexOf(": ") : -1;
  if (reasonAt > 0) return { title: text.slice(0, reasonAt), body: text.slice(reasonAt + 2) };
  const sentenceAt = text.indexOf(". ");
  if (sentenceAt > 0) return { title: text.slice(0, sentenceAt), body: text.slice(sentenceAt + 2) };
  const bracket = /^(.+) \(([^()]+)\)\.?$/.exec(text);
  if (bracket) return { title: bracket[1], body: bracket[2] };
  return { title: text.replace(/\.$/, ""), body: "" };
};

/** @param {string} id */
const getUndoCommand = (id) => `${UNDO_COMMAND}${id}`;

// What notify() gets for a toast: its Undo as a button that sends gh44-desk.undo:<id>.
/** @param {{ id: string, text: string, hasUndo: boolean }} params @returns {Note} */
export const getNote = ({ id, text, hasUndo }) => {
  const card = splitToast(text);
  if (hasUndo) return { ...card, level: "success", timeout: UNDO_MS, action: { name: getUndoCommand(id), args: { label: UNDO_LABEL, shortcut: UNDO_SHORTCUT } } };
  return { ...card, level: text.startsWith(FAILED) ? "warning" : "info" };
};

// Adds a card's Undo, last; the ones whose time is up go.
/** @param {{ pending: PendingUndo[] | null | undefined, id: string, undo: UndoAction, now: number }} params @returns {PendingUndo[]} */
export const pushUndo = ({ pending, id, undo, now }) => [...(pending ?? []).filter((p) => p.until > now), { id, undo, until: now + UNDO_MS }];

/** @param {{ pending: PendingUndo[] | null | undefined, id: string }} params @returns {PendingUndo[]} */
export const dropUndo = ({ pending, id }) => (pending ?? []).filter((p) => p.id !== id);

// The Undo to run: a card's own button by its id, or for ⌘Z (id null) the newest whose card still
// shows (cards: what gh44-toasts holds; one closed with × is out of it). null when there is none.
/** @param {{ pending: PendingUndo[] | null | undefined, cards: unknown, id: string | null, now: number }} params @returns {PendingUndo | null} */
export const findUndo = ({ pending, cards, id, now }) => {
  if (id !== null) return (pending ?? []).find((p) => p.id === id) ?? null;
  const shown = new Set((Array.isArray(cards) ? cards : []).map((n) => n?.action?.name));
  return (pending ?? []).findLast((p) => p.until > now && shown.has(getUndoCommand(p.id))) ?? null;
};

// gh44-toasts' cards without the one this Undo belongs to.
/** @param {{ cards: any[], id: string }} params */
export const dropCard = ({ cards, id }) => cards.filter((n) => n?.action?.name !== getUndoCommand(id));

// "Closed the tab. <name> keeps running in the sidebar." (desk.js closeTab)
/** @param {string} name */
export const getClosedTabText = (name) => `Closed the tab. ${name} keeps running in the sidebar.`;
