// Pure, so tests/ can load it.
// The ochre outline around a pane that waits on you (round 6, item 4; io/outline.js): the agents in
// the needs state, the outline's color for the shown appearance (the needs ochre) and the other
// appearance's, which goes from any pane it is still on (a switch between light and dark).
import { getTokens } from "./tokens.js";

const APPEARANCES = /** @type {const} */ (["dark", "light"]);

/** @param {"dark" | "light"} appearance */
export const getOutlineColor = (appearance) => getTokens({ appearance }).color.needs;

// `omnia-pane outline` arguments and the key of what they draw. The panes count too: a new one gets
// its unseen outline at once, so a later outline never resizes it (round 8).
/** @param {{ members: { id: string, state: string }[], appearance: "dark" | "light", panes?: { pane: string }[] }} params @returns {{ key: string, args: string[] }} */
export const getOutlineAsk = ({ members, appearance, panes = [] }) => {
  const color = getOutlineColor(appearance);
  const clears = APPEARANCES.filter((a) => a !== appearance).map(getOutlineColor).filter((c) => c !== color);
  const ids = members.filter((m) => m.state === "needs").map((m) => m.id).sort();
  return {
    key: `${color}|${ids.join(",")}|${panes.map((p) => p.pane).sort().join(",")}`,
    args: ["outline", ...clears.flatMap((c) => ["--clear", c]), color, ...ids],
  };
};
