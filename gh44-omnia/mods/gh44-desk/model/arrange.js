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

/** @typedef {{ pane: string, tab: string }} ArrangePane */
/** @typedef {{ id: string, lead: string | null, pane: string | null }} ArrangeMember */

// Round 8 item 1: every pane of the team is a window of its own, the Pane gaps choice apart on
// every side (gh44-desk.json options.pane_gaps: 4, 8 or 12; a stored "off" from before reads as
// the default). Between the lead and the row sits the links band instead of a gap (omnia-row
// --links): a pane cannot draw over a gap, so the band is the gap there and draws the lines.
export const DEFAULT_TEAM_GAP = 8;
// As tall as a pane head: Herdr gives a pane no less (its head fills the band).
export const LINKS_BAND_PX = SIZE.headH;
// The sub agents' row keeps this height and the lead takes the rest of the window, so a small
// window still shows the whole row (omnia-row keeps a height the person dragged the row to).
export const ROW_HEIGHT_PX = 230;

// The gap between the team's panes: the Pane gaps choice, else the default.
/** @param {unknown} paneGaps @returns {number} */
export const getTeamGap = (paneGaps) => {
  const px = Number(paneGaps);
  return Number.isFinite(px) && px > 0 ? px : DEFAULT_TEAM_GAP;
};

// The lead's sub agents that are in its tab, in pane order: by their pane, their slot, or their
// in-place clean pane. omnia-row puts exactly these in the row under the lead.
/**
 * @param {{ lead: string, tab: string, team: ArrangeMember[], panes: ArrangePane[], cleanPanes?: import("./cleanPane.js").CleanPanes | null }} params
 * @returns {ArrangeMember[]}
 */
export const getRowMembers = ({ lead, tab, team, panes, cleanPanes = null }) => {
  const order = panes.filter((p) => p.tab === tab).map((p) => p.pane);
  /** @param {ArrangeMember} m */
  const placeOf = (m) => {
    const clean = getCleanPaneOf({ cleanPanes, panes: /** @type {any[]} */ (panes), member: m.id });
    const own = [m.pane, `${SLOT_PREFIX}${m.id}`, clean].map((p) => (p ? order.indexOf(p) : -1)).filter((i) => i >= 0);
    return own.length > 0 ? Math.min(...own) : -1;
  };
  return team.filter((m) => m.lead === lead).map((m) => ({ m, at: placeOf(m) })).filter((x) => x.at >= 0)
    .sort((x, y) => x.at - y.at).map((x) => x.m);
};

// The lead to lay out, omnia-row's arguments and the key of what it would lay out, or null: no
// team tab, a paneless lead, or no child. The key changes when a child starts or ends, one gets or
// loses a pane or slot in the lead's tab (omnia-row --slots then gives each child without one a
// slot there, round 6), or the Pane gaps choice changes. --gap spaces every pane of the group,
// --links puts the band with the lines between the lead and the row (round 8 item 1).
/**
 * @param {{ root: string | null | undefined, team: ArrangeMember[], panes: ArrangePane[], paneGaps?: unknown, cleanPanes?: import("./cleanPane.js").CleanPanes | null }} params
 * @returns {{ lead: string, key: string, args: string[] } | null}
 */
export const getArrangeAsk = ({ root, team, panes, paneGaps = null, cleanPanes = null }) => {
  const lead = team.find((m) => m.id === root);
  // A lead in Clean in place is in its tab through its clean pane (its terminal is parked).
  const leadClean = lead ? getCleanPaneOf({ cleanPanes, panes: /** @type {any[]} */ (panes), member: lead.id }) : null;
  const leadPane = panes.find((p) => p.pane === leadClean) ?? (lead?.pane ? panes.find((p) => p.pane === lead.pane) : null);
  if (!lead || !leadPane) return null;
  const kids = team.filter((m) => m.lead === lead.id);
  if (kids.length === 0) return null;
  const here = new Set(getRowMembers({ lead: lead.id, tab: leadPane.tab, team, panes, cleanPanes }).map((m) => m.id));
  const places = kids.map((m) => `${m.id}:${here.has(m.id) ? "here" : "away"}`).sort();
  const gap = getTeamGap(paneGaps);
  return {
    lead: lead.id,
    key: `${lead.id}|${leadPane.tab}|${gap}|${places.join(",")}`,
    args: getArrangeFlags(paneGaps).concat(["--slots", lead.id]),
  };
};

// omnia-row's flags for Desk's look: the gap around every pane, the links band, the row's height
// (tools/desk-shot.sh lays its probe team out with them too).
/** @param {unknown} paneGaps @returns {string[]} */
export const getArrangeFlags = (paneGaps) => ["--gap", String(getTeamGap(paneGaps)), "--links", String(LINKS_BAND_PX), "--row-height", String(ROW_HEIGHT_PX)];
