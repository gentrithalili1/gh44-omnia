// The member a pane of the stage's tab block holds (round 6): a terminal pane's agent, or the member
// a slot stands for (gh44-omnia's omnia-pane, model/paneHead.js). In demo mode the render probes
// stand for the demo team (model/paneHead.js getDemoPaneMember), mapped by their terminal names.
// Under `herdr-app check` a child of the comp, so check runs a full head. Thin.
import { checking, terminals, panes } from "herdr";
import { getPaneMember, getDemoPaneMember, getPaneAddress, getSlotMember, getMemberPane } from "../model/paneHead.js";
import { getActiveTab } from "../model/tabs.js";
import { getSlotPaneId } from "../model/cleanPane.js";
import { getMember } from "../model/world.js";
import { isDemo } from "./live.js";
import { readTabs } from "./tabs.js";

/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// The demo member a probe terminal stands for, in the shown team. The lead probe has no name; a
// slot's probe Herdr has not listed yet stands for no one, not the lead.
/** @param {{ world: DeskWorld, address: string | null, isSlot: boolean }} params @returns {DeskMember | null} */
const readDemoMember = ({ world, address, isSlot }) => {
  const tab = getActiveTab(readTabs({ world }));
  if (tab?.kind !== "team" || !tab.root) return null;
  const name = /** @type {any[]} */ (terminals() ?? []).find((t) => t.address === address)?.name ?? null;
  if (name === null && isSlot) return null;
  return getDemoPaneMember({ members: world.members, root: tab.root, terminalName: name });
};

/** @param {{ world: DeskWorld, pane: import("../model/paneHead.js").HeadPane }} params @returns {DeskMember | null} */
export const readPaneMember = ({ world, pane }) => {
  if (checking()) return world.members.find((m) => m.lead !== null) ?? null;
  if (!isDemo()) return getPaneMember({ members: world.members, pane });
  return readDemoMember({ world, address: getPaneAddress(pane), isSlot: getSlotMember(pane) !== null });
};

// The member an address names: the live member, or in demo mode the one a probe stands for (a
// slot's clean view gets a probe's address).
/** @param {{ world: DeskWorld, address: string }} params @returns {DeskMember | null} */
export const readAddressMember = ({ world, address }) => getMember({ world, id: address })
  ?? (isDemo() ? readDemoMember({ world, address, isSlot: true }) : null);

// The pane a member shows in now: its own while Herdr still has it, else its slot (Clean, or no pane
// in this tab), else null. The agent list's pane outlives a pane Clean took away ("no such pane").
/** @param {{ member: { id: string, pane: string | null } }} params @returns {string | null} */
export const readMemberPane = ({ member }) => getMemberPane({ panes: /** @type {any[]} */ (panes() ?? []), member });

// Does the member show through its slot (Clean, its terminal with no pane)? agent.focus would give
// its terminal a pane again, beside the slot: the agent twice (round 8 item 3).
/** @param {{ member: { id: string } }} params @returns {boolean} */
export const isMemberInSlot = ({ member }) => (panes() ?? []).some((p) => p.pane === getSlotPaneId(member.id));
