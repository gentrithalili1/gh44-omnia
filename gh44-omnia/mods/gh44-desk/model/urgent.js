// Pure, so tests/ can load it.
// The most urgent state of a group of agents (03 §4.5, round 3 item 7; desk.js urgentGlyph): an
// needs you, then an error, then working, then done until that agent has been opened. An open group
// (its rows visible) shows only needs you or an error: its rows already say the rest.
import { STATE_RANK } from "./states.js";

const URGENT = ["needs", "blocked", "working", "done"];

/**
 * The glyph state a group header shows on its right, or null.
 * @param {{ members: { id: string, state: string }[], isOpen: boolean, unseen?: ReadonlySet<string> | null }} params
 * @returns {string | null}
 */
export const getUrgentState = ({ members, isOpen, unseen = null }) => {
  for (const state of URGENT) {
    if (isOpen && (state === "working" || state === "done")) return null;
    const hits = members.filter((m) => (state === "working" ? m.state === "working" || m.state === "quiet" : m.state === state)
      && (state !== "done" || Boolean(unseen?.has(m.id))));
    if (hits.length === 0) continue;
    // A working group shows the turning arc if any member still prints, else quiet.
    if (state === "working") return hits.some((m) => m.state === "working") ? "working" : "quiet";
    return state;
  }
  return null;
};

// The most urgent state among agents (round 8, "the mark is the team"): what a space's square, a
// folded lead's ring and a folded worktree's ring show. Needs you, then an error, then working, done,
// idle (STATE_RANK, as a team's tab; a lead's pane head shows its own state); null without agents.
/** @param {{ members: { state: string }[] }} params @returns {string | null} */
export const getTeamState = ({ members }) => members.reduce(
  (/** @type {string | null} */ worst, m) => (worst === null || STATE_RANK[m.state] < STATE_RANK[worst] ? m.state : worst), null);
