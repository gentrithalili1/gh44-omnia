// Pure, so tests/ can load it.
// The team's arrangement (round 6, item 1): the lead's pane on top at full width and its children's
// panes in one row of equal widths under it, the same every time a child opens or closes. gh44-omnia's
// omnia-row lays a lead's tab out that way (omnia-child runs it and keeps a watcher per lead); Desk
// asks it once more whenever the shown team's set of child panes in the lead's tab changes, so a
// team whose watcher never ran (started before it, or its children moved in) gets the same layout.
// Splits the person makes do not ask: Herdr places them as it always does. A child with no pane in
// the lead's tab (a sub-agent, or one in another tab) gets a slot showing its clean view.
import { SLOT_PREFIX } from "./paneHead.js";
import { getCleanPaneOf } from "./cleanPane.js";
import { SIZE } from "./tokens.js";

// The layout's Pane gaps choice that draws 1px lines (gh44-desk.json options.pane_gaps): the
// children's row still gets the islands' gap then, so they never touch (round 7 item 10).
const PANE_GAPS_OFF = "off";

/** @typedef {{ pane: string, tab: string }} ArrangePane */
/** @typedef {{ id: string, lead: string | null, pane: string | null }} ArrangeMember */

// The gap between the children in their row: the Pane gaps choice, or the islands' gap when it is off.
/** @param {unknown} paneGaps @returns {number} */
export const getRowGap = (paneGaps) => {
  const px = Number(paneGaps);
  return paneGaps === PANE_GAPS_OFF || !Number.isFinite(px) || px <= 0 ? SIZE.gap : px;
};

// The lead to lay out, omnia-row's arguments and the key of what it would lay out, or null: no
// team tab, a paneless lead, or no child. The key changes when a child starts or ends, one gets or
// loses a pane or slot in the lead's tab (omnia-row --slots then gives each child without one a
// slot there, round 6), or the Pane gaps choice changes. --joined: no gap between the lead and the
// row, so each child head's link reaches the lead pane (round 7 item 10).
/**
 * @param {{ root: string | null | undefined, team: ArrangeMember[], panes: ArrangePane[], paneGaps?: unknown, cleanPanes?: import("./cleanPane.js").CleanPanes | null }} params
 * @returns {{ lead: string, key: string, args: string[] } | null}
 */
export const getArrangeAsk = ({ root, team, panes, paneGaps = null, cleanPanes = null }) => {
  const lead = team.find((m) => m.id === root);
  const leadPane = lead?.pane ? panes.find((p) => p.pane === lead.pane) : null;
  if (!lead || !leadPane) return null;
  const inTab = new Set(panes.filter((p) => p.tab === leadPane.tab).map((p) => p.pane));
  const kids = team.filter((m) => m.lead === lead.id);
  if (kids.length === 0) return null;
  const places = kids.map((m) => {
    // A sub agent in Clean in place is here through its clean pane (its terminal is parked).
    const clean = getCleanPaneOf({ cleanPanes, panes: /** @type {any[]} */ (panes), member: m.id });
    const isHere = (m.pane !== null && inTab.has(m.pane)) || inTab.has(`${SLOT_PREFIX}${m.id}`) || (clean !== null && inTab.has(clean));
    return `${m.id}:${isHere ? "here" : "away"}`;
  }).sort();
  const rowGap = getRowGap(paneGaps);
  return {
    lead: lead.id,
    key: `${lead.id}|${leadPane.tab}|${rowGap}|${places.join(",")}`,
    args: ["--joined", "--row-gap", String(rowGap), "--slots", lead.id],
  };
};
