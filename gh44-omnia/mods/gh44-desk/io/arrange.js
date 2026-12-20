// The lead on top and its children in one row under it (round 6, item 1; model/arrange.js): run by
// the conductor on each tab row render, it runs gh44-omnia's `omnia-row --joined --row-gap <px>
// --slots` for the shown team's lead when its children, their places in the lead's tab or Pane gaps
// changed since the last ask: a slot for each child without a pane there (its clean view; Terminal
// gives it the pane), the lead joined to the row so the heads' links reach it, and the children
// apart by Pane gaps (the islands' gap when it is off), never touching (round 7 item 10). omnia-row
// writes the tab only when its layout differs, retries when Herdr writes in between, and keeps a
// height the person dragged the lead to. One run at a time; a change during a run asks again
// after it. Off the UI thread. Live only (demo addresses are the comp's ids). Thin.
import { checking, panes, layoutOptions, layout, settings } from "herdr";
import { getArrangeAsk, getTabBlockId } from "../model/arrange.js";
import { getRegionBoxes } from "../model/deskLayout.js";
import { isDemo } from "./live.js";
import { runOmnia } from "./omnia.js";

// omnia-row lays out a tab in a few hc calls; its own waits only run with a child's address.
const ARRANGE_TIMEOUT_MS = 15_000;

/** @type {string | null} */
let lastKey = null;
// Runs for one key whose layout something else then replaced: a few, so a layout omnia-row cannot
// make does not run it on every render.
const MAX_HEALS = 2;
let heals = 0;

// The size of the tab the team shows in (Herdr's tab block in Desk's layout), in layout units, or
// null when there is no window to read it from: the rows wrap and shorten to fit it.
/** @returns {import("../model/arrange.js").TabSize | null} */
const readTabSize = () => {
  if (typeof window === "undefined") return null;
  const tree = layout();
  const id = getTabBlockId(tree);
  if (!id) return null;
  const zoom = Number(settings()?.zoom ?? 1) || 1;
  const { width, height } = window.viewport_size();
  const box = getRegionBoxes({ layout: tree, width: Number(width) / zoom, height: Number(height) / zoom })[id];
  return box && box.width > 0 && box.height > 0 ? { width: box.width, height: box.height } : null;
};
let isRunning = false;

/** @param {{ view: any, wish: import("./canvas.js").CanvasWish }} params */
export const followArrange = ({ view, wish }) => {
  if (checking() || isDemo() || !view.asyncCx || isRunning) return;
  const { tab, team } = wish;
  if (!tab || tab.kind !== "team") return;
  const ask = getArrangeAsk({ root: tab.root, team, panes: /** @type {import("../model/arrange.js").ArrangePane[]} */ (panes() ?? []), paneGaps: layoutOptions()?.pane_gaps ?? null, tabSize: readTabSize() });
  if (!ask) return;
  if (ask.key === lastKey) {
    if (ask.isLaidOut || heals >= MAX_HEALS) return;
    heals += 1;
  } else {
    heals = 0;
  }
  lastKey = ask.key;
  isRunning = true;
  view.asyncCx.spawn(async () => {
    try {
      const outcome = await runOmnia({ tool: "omnia-row", args: ask.args, timeoutMs: ARRANGE_TIMEOUT_MS });
      if (outcome.status === "failed") console.log(`gh44-desk: omnia-row ${ask.lead} failed: ${outcome.reason}`);
    } catch (error) {
      console.log(`gh44-desk: omnia-row ${ask.lead} did not run: ${error}`);
    } finally {
      isRunning = false;
    }
  });
};
