// Putting an agent on the stage (05 slice 1.2, Q4, spike C4): open or show its team's tab with it
// as the stage member (omnia.desk.tabs, .active), then show it with agent.focus: the stage's tab
// block follows the window's selected tab (round 4), a paneless agent's block the focused agent.
// A paned agent also takes the keyboard through its pane. Stage shows its team's panes, each with
// its own head (round 6).
// In demo mode nothing reaches Herdr: demo addresses are the comp's ids, not real terminals.
import { run, checking, panes } from "herdr";
import { openTeam, getStageMember } from "../model/tabs.js";
import { readHistory, withVisit } from "../model/history.js";
import { getMember } from "../model/world.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo, readWorld } from "./live.js";
import { syncCanvas } from "./canvas.js";
import { markSeenNow } from "./seen.js";
import { readMemberPane, isMemberInSlot } from "./paneMember.js";

/** @typedef {{ status: "shown", root: string } | { status: "unknown" }} StageOutcome */

// The agent on the stage now, as a history entry: is its pane full screen?
/** @param {{ world: import("../model/world.js").DeskWorld }} params @returns {import("../model/history.js").Visit | null} */
export const readStageVisit = ({ world }) => {
  const member = getMember({ world, id: getStageMember({ tabs: readStore("tabs"), active: readStore("active") }) });
  if (!member) return null;
  const pane = isDemo() ? null : readMemberPane({ member });
  const isZoomed = pane !== null && (panes() ?? []).some((p) => p.pane === pane && p.zoomed === true);
  return { id: member.id, isZoomed };
};

// shouldRecord: a jump goes in the window's history (round 8, model/history.js); back and forward
// (io/history.js) move without it.
/** @param {{ id: string, shouldRecord?: boolean }} params @returns {StageOutcome} */
export const putOnStage = ({ id, shouldRecord = true }) => {
  const world = readWorld();
  const member = getMember({ world, id });
  if (!member) return { status: "unknown" };
  if (shouldRecord) {
    const history = readHistory(readStore("history"));
    const next = withVisit({ history, from: readStageVisit({ world }), to: member.id });
    if (next !== history) writeStore({ name: "history", value: next });
  }
  const next = openTeam({ tabs: readStore("tabs"), active: readStore("active"), root: member.root, focus: member.id });
  writeStore({ name: "tabs", value: next.tabs });
  writeStore({ name: "active", value: next.active });
  // Opening an agent clears its not-seen dot (slice 2.2).
  markSeenNow({ ids: [member.id] });
  // The stage island first: agent.focus does not stick while it is hidden (io/canvas.js).
  syncCanvas({ hasTab: true });
  if (!isDemo() && !checking()) {
    // Shown through its slot (Clean), the slot takes the keyboard instead (agent.focus would give its
    // terminal a pane beside it).
    if (!isMemberInSlot({ member })) run("agent.focus", { terminal: member.id });
    const pane = readMemberPane({ member });
    if (pane) run("pane.focus", { pane });
  }
  return { status: "shown", root: member.root };
};
