// The member a pane of the stage's tab block holds (round 6): its terminal's agent. In demo mode the
// render probes stand for the demo team (model/paneHead.js getDemoPaneMember), mapped by their
// terminal names. Under `herdr-app check` a child of the comp, so check runs a full head. Thin.
import { checking, terminals, panes } from "herdr";
import { getPaneMember, getDemoPaneMember, getMemberPane } from "../model/paneHead.js";
import { getActiveTab } from "../model/tabs.js";
import { isDemo } from "./live.js";
import { readTabs } from "./tabs.js";

/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// The demo member a probe terminal stands for, in the shown team. The lead probe has no name.
/** @param {{ world: DeskWorld, address: string | null }} params @returns {DeskMember | null} */
const readDemoMember = ({ world, address }) => {
  const tab = getActiveTab(readTabs({ world }));
  if (tab?.kind !== "team" || !tab.root) return null;
  const name = /** @type {any[]} */ (terminals() ?? []).find((t) => t.address === address)?.name ?? null;
  return getDemoPaneMember({ members: world.members, root: tab.root, terminalName: name });
};

/** @param {{ world: DeskWorld, pane: import("../model/paneHead.js").HeadPane }} params @returns {DeskMember | null} */
export const readPaneMember = ({ world, pane }) => {
  if (checking()) return world.members.find((m) => m.lead !== null) ?? null;
  if (!isDemo()) return getPaneMember({ members: world.members, pane });
  return readDemoMember({ world, address: pane.terminal });
};

// The pane a member shows in now while Herdr still has it, else null.
/** @param {{ member: { id: string, pane: string | null } }} params @returns {string | null} */
export const readMemberPane = ({ member }) => getMemberPane({ panes: /** @type {any[]} */ (panes() ?? []), member });
