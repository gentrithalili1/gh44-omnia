// The stage shows one agent (round 5, items 2 and 3): a lead's Herdr tab holds its children's
// panes, which the cards beside the stage show, so on Stage and Focus the stage member's pane is
// zoomed (model/stage.js shouldZoomStagePane). The one place that zooms: run by the conductor on each
// tab row render (a store write or a new terminal re-renders it), it asks only when the member, the
// layout or the tab's panes change: a child's pane joining the tab ends Herdr's zoom, as a split
// does, and a zoom the person ends by hand stays ended until then. putOnStage asks again
// (askZoomAgain). Only one asker, because pane.zoom on a zoomed pane unzooms it. A split the person
// made keeps the stock arrangement. Live only. Thin.
import { run, checking, panes } from "herdr";
import { getStageFocus } from "../model/deskLayout.js";
import { shouldZoomStagePane, getStageZoomKey } from "../model/stage.js";
import { isDemo } from "./live.js";

// Module scope is shared by every copy of the mod, so putOnStage (any part) reaches the conductor's.
/** @type {string | null} */
let lastKey = null;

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
  const all = /** @type {import("../model/stage.js").StagePane[]} */ (panes() ?? []);
  const layout = tab.layout ?? null;
  const key = getStageZoomKey({ pane, layout, panes: all });
  if (lastKey === key) return;
  lastKey = key;
  const teamPanes = team.map((m) => m.pane).filter((p) => typeof p === "string");
  if (!shouldZoomStagePane({ pane, layout, panes: all, teamPanes })) return;
  // Checked again when it runs: a zoom that landed meanwhile would be toggled off.
  view.asyncCx.timer.after(0, () => {
    const now = /** @type {import("../model/stage.js").StagePane[]} */ (panes() ?? []);
    if (shouldZoomStagePane({ pane, layout, panes: now, teamPanes })) run("pane.zoom", { pane });
  });
};
