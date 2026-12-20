// The last lines of the members on tiles (05 §3.3): one batched `terminal.read` (`hc connect`) of
// the visible members that are new, working or changed state, at once and then every 2s while a
// tile shows. The texts live on the tiles part's view. Never in demo mode (demo addresses are the
// comp's ids, they can match real terminals) and never under `herdr-app check`. Thin.
import { checking } from "herdr";
import { getTailReads, TILE_LINES } from "../model/tiles.js";
import { readMany } from "./hc.js";
import { isDemo } from "./live.js";

export const TAIL_READ_MS = 2_000;

/** @typedef {{ tails: Record<string, string>, tailStates: Record<string, string>, isReadingTails?: boolean }} TailView */

// Read what changed for these members; calls cx.notify() when a text changed.
/** @param {{ view: TailView, cx: any, members: { id: string, state: string }[] }} params */
export const readTails = async ({ view, cx, members }) => {
  if (checking() || isDemo() || view.isReadingTails || members.length === 0) return;
  const ids = getTailReads({ members, lastStates: view.tailStates });
  if (ids.length === 0) return;
  view.isReadingTails = true;
  try {
    const texts = await readMany({ terminals: ids, lines: TILE_LINES });
    let isChanged = false;
    for (const m of members) {
      if (!ids.includes(m.id)) continue;
      view.tailStates[m.id] = m.state;
      const text = texts[m.id] ?? "";
      if (view.tails[m.id] === text) continue;
      view.tails[m.id] = text;
      isChanged = true;
    }
    if (isChanged) cx.notify();
  } catch (error) {
    console.log(`gh44-desk: tile lines not read this round: ${error}`);
  } finally {
    view.isReadingTails = false;
  }
};
