// Back and forward through the agents this window showed (round 8, model/history.js): ⌘[ ⌘] and the
// head's back. The tab row (always shown) runs them, so the step outlives the pane that asked.
// The target goes on the stage without a new entry, in the view it had (its mode is its own) and full
// screen exactly as it was; agents that are gone are skipped. Thin: the lists come from model/history.js, the move from io/stage.js.
import { run, checking, panes } from "herdr";
import { readHistory, getHistoryStep } from "../model/history.js";
import { getMember } from "../model/world.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo, readWorld } from "./live.js";
import { putOnStage, readStageVisit } from "./stage.js";
import { readMemberPane } from "./paneMember.js";

// How often and how long to look for the target's pane to zoom (another tab lists it a frame later).
const ZOOM_STEP_MS = 16;
const ZOOM_TRIES = 60;

/** @typedef {import("../model/history.js").HistoryDir} HistoryDir */

// The target's pane full screen as it was: zoomed when it was, else no pane of its tab zoomed (the
// sub agent full screen gives way). pane.zoom toggles, so only a pane in the other state.
/** @param {{ id: string, isZoomed: boolean, cx: any }} params */
const restoreZoom = ({ id, isZoomed, cx }) => {
  let tries = 0;
  const look = () => {
    const member = getMember({ world: readWorld(), id });
    const paneId = member ? readMemberPane({ member }) : null;
    const all = /** @type {any[]} */ (panes() ?? []);
    const pane = paneId ? all.find((p) => p.pane === paneId) ?? null : null;
    if (!pane) {
      if (++tries < ZOOM_TRIES) cx.timer.after(ZOOM_STEP_MS, look);
      return;
    }
    const zoomed = all.find((p) => p.tab === pane.tab && p.zoomed === true) ?? null;
    if (isZoomed && zoomed?.pane !== pane.pane) run("pane.zoom", { pane: pane.pane });
    else if (!isZoomed && zoomed) run("pane.zoom", { pane: zoomed.pane });
  };
  look();
};

/** @param {{ dir: HistoryDir, cx: any }} params @returns {{ status: "moved", id: string } | { status: "none" }} */
export const stepHistory = ({ dir, cx }) => {
  const world = readWorld();
  const step = getHistoryStep({
    history: readHistory(readStore("history")),
    dir,
    current: readStageVisit({ world }),
    isKnown: (id) => getMember({ world, id }) !== null,
  });
  if (!step) return { status: "none" };
  writeStore({ name: "history", value: step.history });
  putOnStage({ id: step.target.id, shouldRecord: false });
  if (!isDemo() && !checking()) restoreZoom({ id: step.target.id, isZoomed: step.target.isZoomed, cx });
  return { status: "moved", id: step.target.id };
};
