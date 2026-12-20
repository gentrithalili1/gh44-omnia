// Pure, so tests/ can load it.
// Clean per pane, as herdr-over9k's chat view (round 6, docs/redesign/feedback/round-6-over9k.md):
// a pane's Clean splits a gh44-desk pane showing the member's clean view beside the terminal's pane
// and zooms it, so it fills the tab; Terminal closes it and the terminal's pane is there as it was.
// Round 7 (item 11): a sub agent's pane in a team tab switches in place instead, and the team stays
// as it is: the split clean pane is claimed, then `terminal.park` takes the sub agent's pane away (it
// keeps running, as a sub agent with no pane does), so the clean pane gets its place and size.
// Round 8 (item 3): every pane switches in place, a lead's and a lone one too (gh44-omnia's
// `omnia-pane clean` also takes the terminal's pane away, core keep off), so full screen is only
// Herdr's zoom: a clean pane that fills the tab beside its own terminal showed that agent twice once
// its zoom ended. A pane full screen before Clean gets its clean pane zoomed, and the terminal's pane
// is zoomed again on Terminal when its clean pane was full screen then.
// Terminal: `terminal.keep` gives the terminal a pane (right of the clean pane, or at the tab's end
// when Herdr adopts it), and once it is there it trades places with the clean pane, which closes, so
// the terminal's pane has the place back (getInPlaceReturns). Commands
// only: no doc.set, no layout.set.
// Four stock pane commands and no layout write: the terminal never leaves its pane. panes() does not
// carry a mod pane's props, so the store's cleanPanes says which clean pane stands for which member
// ({ [clean pane]: { member, pane, wasZoomed } }), and cleanPending holds a split until the new
// pane is claimed. This file decides the steps; io/cleanPane.js runs them.

/** @typedef {{ pane: string, terminal: string | null, tab: string, mod?: string | null, zoomed?: boolean }} CleanPanePane */
/** @typedef {{ member: string, pane: string, wasZoomed: boolean, isInPlace?: boolean, isLeaving?: boolean, isZoomedOnLeave?: boolean }} CleanPaneEntry */
/** @typedef {Record<string, CleanPaneEntry>} CleanPanes */
/** @typedef {{ member: string, pane: string, before: string[], wasZoomed: boolean, isInPlace?: boolean, at: number }} CleanPending */
/** @typedef {{ kind: "show", pane: string, isZoomNeeded: boolean } | { kind: "split", pane: string, wasZoomed: boolean, isInPlace: boolean }} CleanEnterStep */

// The mod a clean pane runs, and the part it draws.
export const CLEAN_PANE_MOD = "gh44-desk";
export const CLEAN_PANE_PART = "clean";
// A split not claimed by then is history (over9k: 10 s).
export const CLEAN_PENDING_MS = 10_000;
// Slots (gh44-omnia's omnia-row --slots) and links bands (--links) are gh44-desk panes too, with
// these id prefixes: never a clean pane.
const SLOT_PREFIX = "omnia-slot:";
const LINKS_PREFIX = "omnia-links:";

// The props of a member's clean pane: today's clean part, told it is shown (parts/clean.js
// isCleanShown), and the member's own pane it stands in for (`from`), so the copy can claim itself.
// isInPlace: it takes the parked terminal's place (gh44-omnia's omnia-row counts it as that sub
// agent's pane).
/** @param {{ member: string, pane: string, isInPlace?: boolean }} params */
export const getCleanPaneProps = ({ member, pane, isInPlace = false }) => ({
  part: CLEAN_PANE_PART, member, slot: true, from: pane, ...(isInPlace ? { isInPlace: true } : {}),
});

/** @param {CleanPanePane} p */
const isDeskModPane = (p) => p.terminal === null && p.mod === CLEAN_PANE_MOD && !p.pane.startsWith(SLOT_PREFIX) && !p.pane.startsWith(LINKS_PREFIX);

// The entry of a live clean pane, or null (a pane that is not one, or one that closed).
/** @param {{ cleanPanes: CleanPanes | null, panes: CleanPanePane[], pane: string }} params @returns {CleanPaneEntry | null} */
export const getCleanEntry = ({ cleanPanes, panes, pane }) => {
  const entry = cleanPanes?.[pane] ?? null;
  return entry && panes.some((p) => p.pane === pane) ? entry : null;
};

// The live clean pane showing a member, or null.
/** @param {{ cleanPanes: CleanPanes | null, panes: CleanPanePane[], member: string }} params @returns {string | null} */
export const getCleanPaneOf = ({ cleanPanes, panes, member }) => {
  const live = new Set(panes.map((p) => p.pane));
  return Object.entries(cleanPanes ?? {}).find(([pane, e]) => e.member === member && live.has(pane))?.[0] ?? null;
};

// What Clean on a member's pane does: show its clean pane again when it has one, else split one
// beside the pane, which takes the pane's place (isInPlace, round 8: every pane). A split ends the
// tab's zoom (spiked: over9k's zoom-first does not hold it), so a zoom the pane had is remembered
// and given to the clean pane. An open clean pane from before round 8 that is not in place fills the
// tab again with its zoom.
/** @param {{ cleanPanes: CleanPanes | null, panes: CleanPanePane[], member: string, pane: string }} params @returns {CleanEnterStep | null} */
export const getEnterStep = ({ cleanPanes, panes, member, pane }) => {
  const open = getCleanPaneOf({ cleanPanes, panes, member });
  if (open) {
    const isInPlace = cleanPanes?.[open]?.isInPlace === true;
    return { kind: "show", pane: open, isZoomNeeded: !isInPlace && panes.find((p) => p.pane === open)?.zoomed !== true };
  }
  const own = panes.find((p) => p.pane === pane);
  if (!own) return null;
  return { kind: "split", pane, wasZoomed: own.zoomed === true, isInPlace: true };
};

// The clean pane a split made: a gh44-desk pane in the member's tab that was not there before (the
// pending split), else the tab's only gh44-desk pane no entry claims (a split another way: a render
// check, another screen, a restart). Null when none or more than one could be it.
/** @param {{ cleanPanes: CleanPanes | null, pending: CleanPending | null, panes: CleanPanePane[], member: string, pane: string, now: number }} params @returns {string | null} */
export const getClaimedPane = ({ cleanPanes, pending, panes, member, pane, now }) => {
  const own = panes.find((p) => p.pane === pane);
  if (!own) return null;
  const claimed = new Set(Object.keys(cleanPanes ?? {}));
  const free = panes.filter((p) => p.tab === own.tab && isDeskModPane(p) && !claimed.has(p.pane));
  const isFresh = pending !== null && pending.member === member && now - pending.at <= CLEAN_PENDING_MS;
  const made = isFresh ? free.filter((p) => !pending.before.includes(p.pane)) : free;
  return made.length === 1 ? made[0].pane : null;
};

// The map with a claimed pane, and without panes that closed.
/** @param {{ cleanPanes: CleanPanes | null, panes: CleanPanePane[], pane?: string, entry?: CleanPaneEntry }} params @returns {CleanPanes} */
export const withCleanPane = ({ cleanPanes, panes, pane, entry }) => {
  const live = new Set(panes.map((p) => p.pane));
  const kept = Object.fromEntries(Object.entries(cleanPanes ?? {}).filter(([id, e]) => live.has(id) && (!entry || e.member !== entry.member)));
  return pane && entry ? { ...kept, [pane]: entry } : kept;
};

// Terminal on an in-place clean pane: the entry waits for the terminal's pane (terminal.keep) and
// closes the clean pane then. isZoomed: the clean pane is full screen now, so the terminal's pane
// will be too. Null when it is no in-place one.
/** @param {{ cleanPanes: CleanPanes | null, cleanPane: string, isZoomed?: boolean }} params @returns {CleanPanes | null} */
export const withLeaving = ({ cleanPanes, cleanPane, isZoomed = false }) => {
  const entry = cleanPanes?.[cleanPane];
  if (!entry?.isInPlace) return null;
  return { ...cleanPanes, [cleanPane]: { ...entry, isLeaving: true, ...(isZoomed ? { isZoomedOnLeave: true } : {}) } };
};

// In-place clean panes whose terminal has its pane back anywhere in their tab: swap the two, close
// the clean pane, focus the terminal's pane, and zoom it when the clean pane was full screen (run by
// the conductor on each tab row render).
/** @param {{ cleanPanes: CleanPanes | null, panes: CleanPanePane[] }} params @returns {{ cleanPane: string, pane: string, isZoomed: boolean }[]} */
export const getInPlaceReturns = ({ cleanPanes, panes }) => Object.entries(cleanPanes ?? {}).flatMap(([cleanPane, e]) => {
  if (!e.isInPlace || !e.isLeaving) return [];
  const tab = panes.find((p) => p.pane === cleanPane)?.tab;
  const back = tab ? panes.find((p) => p.tab === tab && p.terminal === e.member) : null;
  return back ? [{ cleanPane, pane: back.pane, isZoomed: e.isZoomedOnLeave === true }] : [];
});

// After Terminal closed a clean pane from before round 8 (its zoom ends with it, spiked): focus the
// member's pane and zoom it again when it was zoomed before Clean.
/** @param {{ entry: CleanPaneEntry, panes: CleanPanePane[] }} params @returns {{ focus: string, rezoom: string | null } | null} */
export const getLeaveFollowUp = ({ entry, panes }) => {
  const own = panes.find((p) => p.pane === entry.pane);
  if (!own) return null;
  return { focus: own.pane, rezoom: entry.wasZoomed && own.zoomed !== true ? own.pane : null };
};
