// Pure, so tests/ can load it.
// Settings › Terminal and clean › Default view (round 8): an agent pane that opens while Desk runs
// (a top agent, a lead or a sub agent) starts in that view. Desk remembers every agent it has seen
// shown, in its terminal's pane or in a Clean slot; an agent's terminal pane it has not seen is a
// new one. What Desk saw when it started counts as seen, so a reload flips nothing. A pane whose
// terminal is not an agent yet (Herdr reports the agent a moment after the pane) stays unseen
// until it is one. io/defaultView.js runs the switch.
import { getSlotMember } from "./paneHead.js";

/** @typedef {import("./cleanPane.js").CleanPanePane} CleanPanePane */

export const DEFAULT_VIEW = /** @type {const} */ ({ term: "term", clean: "clean" });

/**
 * The agents seen after this pass, and those whose terminal pane is new (seen null: Desk's first
 * pass, which only records).
 * @param {{ panes: CleanPanePane[], members: { id: string }[], seen: ReadonlySet<string> | null }} params
 * @returns {{ seen: Set<string>, fresh: string[] }}
 */
export const getNewAgentPanes = ({ panes, members, seen }) => {
  const ids = new Set(members.map((m) => m.id));
  const slots = panes.flatMap((p) => {
    const member = getSlotMember(p);
    return member === null ? [] : [member];
  });
  const terms = panes.flatMap((p) => (p.terminal === null ? [] : [p.terminal]));
  const shown = terms.filter((t) => ids.has(t));
  if (seen === null) return { seen: new Set([...slots, ...terms]), fresh: [] };
  const fresh = [...new Set(shown.filter((t) => !seen.has(t)))];
  return { seen: new Set([...seen, ...slots, ...shown]), fresh };
};
