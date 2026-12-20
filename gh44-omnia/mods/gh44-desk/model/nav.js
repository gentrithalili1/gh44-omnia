// Pure, so tests/ can load it.
// Team navigation (slice 3.3, desk.js stepMember, stepRow, jumpAttention, focusMember): ⌥← ⌥→ step
// along the shown team, ⌥↑ ⌥↓ along the sidebar's visible agent rows, ⌘⇧A through what waits on
// the person, oldest first. Every step wraps around.

/** @typedef {import("./tabs.js").DeskTab} DeskTab */

export const STEP = { prev: -1, next: 1 };

export const NAV_COPY = {
  nothingWaits: "Nothing waits on you.",
};

// The id `dir` steps from `current` in `ids`, round. From an id the list does not hold, a step
// forward lands on the first and a step back on the last (desk.js wraps -1 to the one before last).
/** @param {{ ids: string[], current: string | null, dir: number }} params @returns {string | null} */
export const getStepId = ({ ids, current, dir }) => {
  if (dir !== STEP.prev && dir !== STEP.next) throw new Error(`unknown step: ${dir}`);
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return dir === STEP.next ? ids[0] : ids[ids.length - 1];
  return ids[(at + dir + ids.length) % ids.length];
};

// The agents the sidebar shows, top to bottom, once each (an agent in Pinned shows again under
// its team: its first row counts). Folded groups hold no rows, so only what is visible counts.
/** @param {{ rows: { kind: string, id?: string }[] }} params @returns {string[]} */
export const getRowAgentIds = ({ rows }) => [...new Set(rows.filter((r) => r.kind === "agent" && r.id).map((r) => /** @type {string} */ (r.id)))];

// ⌘⇧A (desk.js jumpAttention): the oldest wait, then the next on each press, from the stage member.
/** @param {{ waitIds: string[], current: string | null }} params @returns {string | null} */
export const getNextWaitId = ({ waitIds, current }) => getStepId({ ids: waitIds, current, dir: STEP.next });

/**
 * @typedef {{ kind: "open" } | { kind: "refocus" } | { kind: "move" }} FocusStep
 */

// What showing `id` means for the shown tab (desk.js focusMember): a member of another team (or no
// team tab) opens its own team's tab; the member already on the stage, with no diff over it, gets
// the keyboard again (its clean input, or its terminal); any other member moves onto the stage.
/** @param {{ tab: DeskTab | null, teamIds: string[], id: string }} params @returns {FocusStep} */
export const getFocusStep = ({ tab, teamIds, id }) => {
  if (!tab || tab.kind !== "team" || !teamIds.includes(id)) return { kind: "open" };
  if ((tab.focus ?? tab.root) === id && !tab.diff) return { kind: "refocus" };
  return { kind: "move" };
};

// A team tab with `focus` on its stage and no diff over it (desk.js: t.focus = id; t.diff = null).
/** @param {{ tabs: DeskTab[], id: string, focus: string }} params @returns {DeskTab[]} */
export const moveTabFocus = ({ tabs, id, focus }) => tabs.map((t) => (t.id === id && t.kind === "team" ? { ...t, focus, diff: null } : t));
