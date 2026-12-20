// Pure, so tests/ can load it.
// The team's arrangement (round 6, item 1): the lead's pane on top at full width and its children's
// panes in one row of equal widths under it, the same every time a child opens or closes. gh44-omnia's
// omnia-row lays a lead's tab out that way (omnia-child runs it and keeps a watcher per lead); Desk
// asks it once more whenever the shown team's set of child panes in the lead's tab changes, so a
// team whose watcher never ran (started before it, or its children moved in) gets the same layout.
// Splits the person makes do not ask: Herdr places them as it always does. A child with no pane in
// the lead's tab (a sub-agent, or one in another tab) gets a slot showing its clean view.
import { getSlotPaneIds, SPINE_PREFIX, LINKS_PREFIX } from "./paneHead.js";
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
// omnia-row's MIN_ROW_PX: --fit-height never makes a row shorter.
const MIN_ROW_PX = 100;

// Each row's count when n sub agents wrap at most `cols` to a row: as even as can be, the first rows
// taking one more (omnia-row's $counts).
/** @param {{ n: number, cols: number }} params @returns {number[]} */
export const getRowCounts = ({ n, cols }) => {
  const rows = Math.max(1, Math.ceil(n / cols));
  return Array.from({ length: rows }, (_, k) => Math.floor(n / rows) + (k < n % rows ? 1 : 0));
};
// Each row of sub agents keeps this height and the lead takes the rest of the window.
export const ROW_HEIGHT_PX = 230;
// Sub agents stay in one row until a pane would get narrower than this, then wrap into another.
// Layout units are points: on a Retina display (every Mac's) this is 260 screen pixels. GPUI does
// not tell a mod the display's scale, so the rule counts in the screen pixels a person sees there.
export const MIN_PANE_W = 130;
// The lead keeps at least this much: below it the rows get shorter instead (omnia-row --fit-height).
export const LEAD_MIN_PX = 160;
// The spine beside the rows, where the trunk runs down (omnia-row's SPINE_PX).
export const SPINE_PX = 24;
// The tab's size when Desk cannot read it (render checks): about tools/desk-shot.sh's window's.
const DEFAULT_TAB_SIZE = { width: 1140, height: 850 };

/** @typedef {{ width: number, height: number }} TabSize */

// How the team's rows fit the tab: at most `cols` sub agents side by side, each at least
// MIN_PANE_W wide, and `fit` px for the rows and their bands so the lead keeps LEAD_MIN_PX.
/** @param {{ tabSize: TabSize | null, paneGaps: unknown }} params @returns {{ cols: number, fit: number }} */
export const getTeamGrid = ({ tabSize, paneGaps }) => {
  const gap = getTeamGap(paneGaps);
  const { width, height } = tabSize ?? DEFAULT_TAB_SIZE;
  return {
    cols: Math.max(1, Math.floor((width - SPINE_PX + gap) / (MIN_PANE_W + gap))),
    fit: Math.max(0, Math.floor(height - LEAD_MIN_PX)),
  };
};

// The id of the node in Desk's layout that shows the tab (Herdr's tab block), else null.
/** @param {any} node @returns {string | null} */
export const getTabBlockId = (node) => {
  if (!node || typeof node !== "object") return null;
  if (node.content?.tab !== undefined && typeof node.id === "string") return node.id;
  for (const child of Array.isArray(node.children) ? node.children : []) {
    const id = getTabBlockId(child);
    if (id) return id;
  }
  return null;
};

// The gap between the team's panes: the Pane gaps choice, else the default.
/** @param {unknown} paneGaps @returns {number} */
export const getTeamGap = (paneGaps) => {
  const px = Number(paneGaps);
  return Number.isFinite(px) && px > 0 ? px : DEFAULT_TEAM_GAP;
};

// The lead's sub agents that are in its tab, in pane order: by their pane or their slot (Clean, or
// no pane here). omnia-row puts exactly these in the row under the lead.
/**
 * @param {{ lead: string, tab: string, team: ArrangeMember[], panes: ArrangePane[] }} params
 * @returns {ArrangeMember[]}
 */
export const getRowMembers = ({ lead, tab, team, panes }) => {
  const order = panes.filter((p) => p.tab === tab).map((p) => p.pane);
  /** @param {ArrangeMember} m */
  const placeOf = (m) => {
    const own = [m.pane, ...getSlotPaneIds(m.id)].map((p) => (p ? order.indexOf(p) : -1)).filter((i) => i >= 0);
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
 * @param {{ root: string | null | undefined, team: ArrangeMember[], panes: ArrangePane[], paneGaps?: unknown, tabSize?: TabSize | null }} params
 * @returns {{ lead: string, key: string, args: string[], isLaidOut: boolean } | null}
 */
export const getArrangeAsk = ({ root, team, panes, paneGaps = null, tabSize = null }) => {
  const lead = team.find((m) => m.id === root);
  // A lead in Clean is in its tab through its slot (its terminal has no pane).
  const leadPane = lead ? panes.find((p) => p.pane === lead.pane || getSlotPaneIds(lead.id).includes(p.pane)) ?? null : null;
  if (!lead || !leadPane) return null;
  const kids = team.filter((m) => m.lead === lead.id);
  if (kids.length === 0) return null;
  const here = new Set(getRowMembers({ lead: lead.id, tab: leadPane.tab, team, panes }).map((m) => m.id));
  const places = kids.map((m) => `${m.id}:${here.has(m.id) ? "here" : "away"}`).sort();
  const gap = getTeamGap(paneGaps);
  // The tab's size counts only through what omnia-row does with it: the columns and the rows'
  // height, so resizing the window lays the tab out again only when one of them changes.
  const { cols, fit } = getTeamGrid({ tabSize, paneGaps });
  const counts = getRowCounts({ n: kids.length, cols });
  const rows = counts.length;
  // The tab holds Desk's layout: its spine with these rows, or with one row its band and no spine.
  // Another omnia-row (an older install's omnia-child) may lay the tab out its own way after Desk
  // did, with the same key.
  const tabPanes = panes.filter((p) => p.tab === leadPane.tab).map((p) => p.pane);
  const spines = tabPanes.filter((p) => p.startsWith(`${SPINE_PREFIX}${lead.id}/`));
  const isLaidOut = rows > 1
    ? spines.length === 1 && spines[0] === `${SPINE_PREFIX}${lead.id}/${counts.join(",")}`
    : spines.length === 0 && tabPanes.includes(`${LINKS_PREFIX}${lead.id}/0/0/${kids.length}`);
  const rowH = Math.max(MIN_ROW_PX, Math.min(ROW_HEIGHT_PX, Math.floor(fit / rows) - LINKS_BAND_PX));
  return {
    lead: lead.id,
    key: `${lead.id}|${leadPane.tab}|${gap}|${cols}|${rowH}|${places.join(",")}`,
    args: getArrangeFlags(paneGaps, tabSize).concat(["--slots", lead.id]),
    isLaidOut,
  };
};

// omnia-row's flags for Desk's look: the gap around every pane, the links band, the rows' height,
// how many fit side by side and the height they may take (tools/desk-shot.sh lays its probe team out
// with them too, for a tab of DEFAULT_TAB_SIZE).
/** @param {unknown} paneGaps @param {TabSize | null} [tabSize] @returns {string[]} */
export const getArrangeFlags = (paneGaps, tabSize = null) => {
  const { cols, fit } = getTeamGrid({ tabSize, paneGaps });
  return ["--gap", String(getTeamGap(paneGaps)), "--links", String(LINKS_BAND_PX), "--row-height", String(ROW_HEIGHT_PX),
    "--cols", String(cols), "--fit-height", String(fit)];
};
