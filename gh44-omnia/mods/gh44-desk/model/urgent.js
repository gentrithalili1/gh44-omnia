// Pure, so tests/ can load it.
// The most urgent state of a group of agents (03 §4.5, round 3 item 7; desk.js urgentGlyph): an
// error, then needs you, then working, then done until that agent has been opened. An open group
// (its rows visible) shows only an error or needs you: its rows already say the rest.

const URGENT = ["blocked", "needs", "working", "done"];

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
