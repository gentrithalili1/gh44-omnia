// A main checkout with no space of its own, opened as one (its row's Rename…, io/rowActions.js). Thin.
import { run } from "herdr";
import { readInput } from "./live.js";
import { readOpenSpace } from "./openSpaces.js";

// Herdr lists a new space a moment after space.new.
const LISTED_WAIT = { everyMs: 100, tries: 20 };

// Opens a main checkout's folder as a space in the place of `before`; its id, or null when Herdr
// does not list it in time.
/** @param {{ folder: string, machine: string, before: string, cx: any }} params @returns {Promise<string | null>} */
export const openMainSpace = async ({ folder, machine, before, cx }) => {
  const own = readOpenSpace({ folder, machine });
  if (own) return own.id;
  run("space.new", { folder, machine, focus: false });
  for (let i = 0; i < LISTED_WAIT.tries; i += 1) {
    await cx.sleep(LISTED_WAIT.everyMs);
    const added = readOpenSpace({ folder, machine });
    if (!added) continue;
    const at = readInput().spaces.findIndex((/** @type {any} */ s) => s.id === before);
    // Herdr counts places from 1.
    if (at >= 0) run("space.move", { id: added.id, index: at + 1 });
    return added.id;
  }
  return null;
};
