// Pure, so tests/ can load it.
// Clean per pane, as herdr-over9k's chat view (round 6, docs/redesign/feedback/round-6-over9k.md):
// a pane's Clean splits a gh44-desk pane showing the member's clean view beside the terminal's pane
// and zooms it, so it fills the tab (in a team tab the others come back on Terminal); Terminal closes it and the terminal's pane is there as it was.
// Four stock pane commands and no layout write: the terminal never leaves its pane. panes() does not
// carry a mod pane's props, so the store's cleanPanes says which clean pane stands for which member
// ({ [clean pane]: { member, pane, wasZoomed } }), and cleanPending holds a split until the new
// pane is claimed. This file decides the steps; io/cleanPane.js runs them.

/** @typedef {{ pane: string, terminal: string | null, tab: string, mod?: string | null, zoomed?: boolean }} CleanPanePane */
/** @typedef {{ member: string, pane: string, wasZoomed: boolean }} CleanPaneEntry */
/** @typedef {Record<string, CleanPaneEntry>} CleanPanes */
/** @typedef {{ member: string, pane: string, before: string[], wasZoomed: boolean, at: number }} CleanPending */
/** @typedef {{ kind: "show", pane: string, isZoomNeeded: boolean } | { kind: "split", pane: string, wasZoomed: boolean }} CleanEnterStep */

// The mod a clean pane runs, and the part it draws.
export const CLEAN_PANE_MOD = "gh44-desk";
export const CLEAN_PANE_PART = "clean";
// A split not claimed by then is history (over9k: 10 s).
export const CLEAN_PENDING_MS = 10_000;
// Slots (gh44-omnia's omnia-row --slots) are gh44-desk panes too, with this id prefix: never a clean pane.
const SLOT_PREFIX = "omnia-slot:";

// The props of a member's clean pane: today's clean part, told it is shown (parts/clean.js
// isCleanShown), and the member's own pane it stands in for (`from`), so the copy can claim itself.
/** @param {{ member: string, pane: string }} params */
export const getCleanPaneProps = ({ member, pane }) => ({ part: CLEAN_PANE_PART, member, slot: true, from: pane });

/** @param {CleanPanePane} p */
const isDeskModPane = (p) => p.terminal === null && p.mod === CLEAN_PANE_MOD && !p.pane.startsWith(SLOT_PREFIX);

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
// beside the pane. A split ends the tab's zoom (spiked: over9k's zoom-first does not hold it), so a
// zoom the pane had is remembered and put back on Terminal.
/** @param {{ cleanPanes: CleanPanes | null, panes: CleanPanePane[], member: string, pane: string }} params @returns {CleanEnterStep | null} */
export const getEnterStep = ({ cleanPanes, panes, member, pane }) => {
  const open = getCleanPaneOf({ cleanPanes, panes, member });
  if (open) return { kind: "show", pane: open, isZoomNeeded: panes.find((p) => p.pane === open)?.zoomed !== true };
  const own = panes.find((p) => p.pane === pane);
  if (!own) return null;
  return { kind: "split", pane, wasZoomed: own.zoomed === true };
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

// After Terminal closed the clean pane (its zoom ends with it, spiked): focus the member's pane and
// zoom it again when it was zoomed before Clean. Not when Focus made that zoom: the conductor zooms
// it again itself (io/zoom.js), and a second pane.zoom would undo it.
/** @param {{ entry: CleanPaneEntry, panes: CleanPanePane[], isDeskZoom: boolean }} params @returns {{ focus: string, rezoom: string | null } | null} */
export const getLeaveFollowUp = ({ entry, panes, isDeskZoom }) => {
  const own = panes.find((p) => p.pane === entry.pane);
  if (!own) return null;
  return { focus: own.pane, rezoom: entry.wasZoomed && !isDeskZoom && own.zoomed !== true ? own.pane : null };
};
