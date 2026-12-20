// Pure, so tests/ can load it.
// The ochre outline around a pane that waits on you (round 6, item 4; io/outline.js): the agents in
// the needs state, the outline's color for the shown appearance (the needs ochre) and the other
// appearance's, which goes from any pane it is still on (a switch between light and dark).
import { getTokens } from "./tokens.js";

const APPEARANCES = /** @type {const} */ (["dark", "light"]);

/** @param {"dark" | "light"} appearance */
export const getOutlineColor = (appearance) => getTokens({ appearance }).color.needs;

// `omnia-pane outline` arguments and the key of what they draw.
/** @param {{ members: { id: string, state: string }[], appearance: "dark" | "light" }} params @returns {{ key: string, args: string[] }} */
export const getOutlineAsk = ({ members, appearance }) => {
  const color = getOutlineColor(appearance);
  const clears = APPEARANCES.filter((a) => a !== appearance).map(getOutlineColor).filter((c) => c !== color);
  const ids = members.filter((m) => m.state === "needs").map((m) => m.id).sort();
  return {
    key: `${color}|${ids.join(",")}`,
    args: ["outline", ...clears.flatMap((c) => ["--clear", c]), color, ...ids],
  };
};
