// Focus zooms the stage member's pane (round 6; model/stage.js getZoomStep). Stage shows the team's
// own panes and never zooms. The one place Desk zooms for a layout (Clean zooms its clean pane,
// io/cleanPane.js): run by the conductor on each tab row render,
// it asks only when the member, the layout or the panes of its tab change, so a zoom the person
// ends by hand stays ended until then. Leaving Focus ends the zoom Desk made there, never the
// person's own (a pane head's zoom, ⌘⇧↵). putOnStage asks again (askZoomAgain). Only one asker,
// because pane.zoom on a zoomed pane unzooms it. Live only. Thin.
import { run, checking, panes } from "herdr";
import { getStageFocus } from "../model/deskLayout.js";
import { getZoomStep, getStageZoomKey } from "../model/stage.js";
import { isDemo } from "./live.js";

// Module scope is shared by every copy of the mod, so putOnStage (any part) reaches the conductor's.
/** @type {string | null} */
let lastKey = null;
// The tab whose zoom Desk made for Focus, until it ends it.
/** @type {string | null} */
let deskZoom = null;

// Is this tab's zoom Focus's? Then the conductor zooms it again itself (io/cleanPane.js leaves it).
/** @param {string} tab */
export const isDeskZoomTab = (tab) => deskZoom === tab;

// The next render asks again, even with nothing changed (a member put on the stage once more).
export const askZoomAgain = () => {
  lastKey = null;
};

/** @param {{ view: any, wish: import("./canvas.js").CanvasWish }} params */
export const followZoom = ({ view, wish }) => {
  if (checking() || isDemo() || !view.asyncCx) return;
  const { tab, team } = wish;
  if (!tab || tab.kind !== "team") return;
  const pane = team.find((m) => m.id === getStageFocus({ tab, team }))?.pane ?? null;
  if (!pane) return;
  const layout = tab.layout ?? null;
  const key = getStageZoomKey({ pane, layout, panes: /** @type {import("../model/stage.js").StagePane[]} */ (panes() ?? []) });
  if (lastKey === key) return;
  lastKey = key;
  // Checked when it runs: a zoom that landed meanwhile would be toggled off.
  view.asyncCx.timer.after(0, () => {
    const now = /** @type {import("../model/stage.js").StagePane[]} */ (panes() ?? []);
    const step = getZoomStep({ pane, layout, panes: now, deskZoom });
    if (!step) return;
    deskZoom = step.kind === "zoom" ? now.find((p) => p.pane === pane)?.tab ?? null : null;
    run("pane.zoom", { pane: step.pane });
  });
};
