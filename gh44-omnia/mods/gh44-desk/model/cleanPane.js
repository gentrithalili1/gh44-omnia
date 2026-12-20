// Pure, so tests/ can load it.
// Clean per pane, in place (round 7 item 11: the team stays as it is). A pane's Clean is one write
// of the tab's document, gh44-omnia's `omnia-pane clean`: the member's terminal block becomes its
// slot (block omnia-slot:<member>, a gh44-desk pane drawing its clean view) at the same place and
// size, and the terminal keeps running without a pane. Terminal is `omnia-pane term`, the slot
// back to the terminal's block. Herdr draws a document write in one step. The stock pane commands
// over9k uses drew every state between (round 8, tools/desk-shot.sh --toggle-kid): Clean split
// the pane (the row reflowed), then terminal.park in the background (it reflowed back); Terminal's
// terminal.keep put the terminal beside the clean pane or at the tab's end, then a swap and a close.
// Full screen is Herdr's zoom on whichever pane shows the member, carried across the switch. This
// file decides the steps; io/cleanPane.js runs them.

import { SLOT_PREFIX, getSlotMember } from "./paneHead.js";

/** @typedef {{ pane: string, terminal: string | null, tab: string, mod?: string, zoomed?: boolean, focused?: boolean }} CleanPanePane */

/** @param {string} member @returns {string} */
export const getSlotPaneId = (member) => `${SLOT_PREFIX}${member}`;

/**
 * ⌘\ or a head's switch on a pane: a slot goes to Terminal, a member's terminal pane to Clean.
 * Null when the pane is neither. zoomed: the pane is full screen, so the one that takes its place
 * will be too.
 * @param {{ pane: CleanPanePane | null, memberOfTerminal: (terminal: string) => string | null }} params
 * @returns {{ kind: "clean" | "term", member: string, isZoomed: boolean } | null}
 */
export const getPaneModeStep = ({ pane, memberOfTerminal }) => {
  if (!pane) return null;
  const isZoomed = pane.zoomed === true;
  const slotMember = getSlotMember(pane);
  if (slotMember !== null) return { kind: "term", member: slotMember, isZoomed };
  const member = pane.terminal ? memberOfTerminal(pane.terminal) : null;
  return member === null ? null : { kind: "clean", member, isZoomed };
};

// The pane that shows a member once a switch is written: its slot after Clean, its terminal's
// pane after Terminal. Null until Herdr lists it.
/** @param {{ panes: CleanPanePane[], kind: "clean" | "term", member: string }} params @returns {CleanPanePane | null} */
export const getSwitchedPane = ({ panes, kind, member }) => {
  const id = getSlotPaneId(member);
  return panes.find((p) => (kind === "clean" ? p.pane === id : p.terminal === member)) ?? null;
};

// Herdr's agents() lists only agents with a pane, so a member shown through its slot drops out:
// its pane's name, title, space, tab and pin with it, and the sidebar named it by something else
// and moved it until Terminal (round 8). Each slot's member is listed again from the last entry
// Desk saw for it, without a pane, in the slot's tab. One with no entry seen stays out.
/**
 * @template {{ address: string, pane?: string | null, tab?: string, focused?: boolean }} A
 * @param {{ agents: A[], panes: CleanPanePane[], last: Record<string, A> }} params
 * @returns {A[]}
 */
export const withSlotAgents = ({ agents, panes, last }) => {
  const listed = new Set(agents.map((a) => a.address));
  const shown = panes.flatMap((p) => {
    const member = getSlotMember(p);
    const seen = member === null || listed.has(member) ? undefined : last[member];
    return seen ? [{ ...seen, pane: null, tab: p.tab, focused: p.focused === true }] : [];
  });
  return shown.length === 0 ? agents : agents.concat(shown);
};
