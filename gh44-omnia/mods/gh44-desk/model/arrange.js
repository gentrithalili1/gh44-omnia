// Pure, so tests/ can load it.
// The team's arrangement (round 6, item 1): the lead's pane on top at full width and its children's
// panes in one row of equal widths under it, the same every time a child opens or closes. gh44-omnia's
// omnia-row lays a lead's tab out that way (omnia-child runs it and keeps a watcher per lead); Desk
// asks it once more whenever the shown team's set of child panes in the lead's tab changes, so a
// team whose watcher never ran (started before it, or its children moved in) gets the same layout.
// Splits the person makes do not ask: Herdr places them as it always does. A child with no pane in
// the lead's tab (a sub-agent, or one in another tab) gets a slot showing its clean view.
import { SLOT_PREFIX } from "./paneHead.js";

/** @typedef {{ pane: string, tab: string }} ArrangePane */
/** @typedef {{ id: string, lead: string | null, pane: string | null }} ArrangeMember */

// The lead to lay out and the key of what it would lay out, or null: no team tab, a paneless lead,
// or no child. The key changes when a child starts or ends, or one gets or loses a pane or slot in
// the lead's tab: omnia-row --slots then gives each child without one a slot there (round 6).
/** @param {{ root: string | null | undefined, team: ArrangeMember[], panes: ArrangePane[] }} params @returns {{ lead: string, key: string } | null} */
export const getArrangeAsk = ({ root, team, panes }) => {
  const lead = team.find((m) => m.id === root);
  const leadPane = lead?.pane ? panes.find((p) => p.pane === lead.pane) : null;
  if (!lead || !leadPane) return null;
  const inTab = new Set(panes.filter((p) => p.tab === leadPane.tab).map((p) => p.pane));
  const kids = team.filter((m) => m.lead === lead.id);
  if (kids.length === 0) return null;
  const places = kids.map((m) => {
    const isHere = (m.pane !== null && inTab.has(m.pane)) || inTab.has(`${SLOT_PREFIX}${m.id}`);
    return `${m.id}:${isHere ? "here" : "away"}`;
  }).sort();
  return { lead: lead.id, key: `${lead.id}|${leadPane.tab}|${places.join(",")}` };
};
