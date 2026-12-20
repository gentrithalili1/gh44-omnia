// Putting an agent on the stage (05 slice 1.2, Q4, spike C4): open or show its team's tab with it
// as the stage member (omnia.desk.tabs, .active), then show it with agent.focus: the stage's tab
// block follows the window's selected tab (round 4), a paneless agent's block the focused agent.
// A paned agent also takes the keyboard through its pane, and on Stage or Focus its pane is zoomed
// when its tab holds only its team's other panes (shown as cards), so the stage shows it alone
// (io/zoom.js). A split ends the zoom, as in stock Herdr.
// In demo mode nothing reaches Herdr: demo addresses are the comp's ids, not real terminals.
import { run, checking } from "herdr";
import { openTeam } from "../model/tabs.js";
import { askZoomAgain } from "./zoom.js";
import { getMember } from "../model/world.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo, readWorld } from "./live.js";
import { syncCanvas } from "./canvas.js";
import { markSeenNow } from "./seen.js";
import { applyStartMode } from "./settings.js";

/** @typedef {{ status: "shown", root: string } | { status: "unknown" }} StageOutcome */

/** @param {{ id: string }} params @returns {StageOutcome} */
export const putOnStage = ({ id }) => {
  const world = readWorld();
  const member = getMember({ world, id });
  if (!member) return { status: "unknown" };
  // A new tab opens in Settings › Layout for new tabs (slice 3.2); an open one keeps its layout.
  const layout = /** @type {{ layout?: string }} */ (readStore("settings"))?.layout;
  const next = openTeam({ tabs: readStore("tabs"), active: readStore("active"), root: member.root, focus: member.id, layout });
  writeStore({ name: "tabs", value: next.tabs });
  writeStore({ name: "active", value: next.active });
  // Opening an agent clears its not-seen dot (slice 2.2).
  markSeenNow({ ids: [member.id] });
  // The first time on the stage it opens in Settings › Start mode (slice 6.2).
  applyStartMode({ id: member.id });
  // The stage island first: agent.focus does not stick while it is hidden (io/canvas.js).
  syncCanvas({ hasTab: true });
  if (!isDemo() && !checking()) {
    run("agent.focus", { terminal: member.id });
    if (member.pane) run("pane.focus", { pane: member.pane });
    // The conductor zooms it alone on the stage when its tab holds only the team's panes (io/zoom.js).
    askZoomAgain();
  }
  return { status: "shown", root: member.root };
};
