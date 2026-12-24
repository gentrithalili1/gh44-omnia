// Pure, so tests/ can load it.
// The ochre outline around a pane that waits on you (round 6, item 4; io/outline.js): the agents in
// the needs state, the outline's color for the shown appearance (the needs ochre) and the other
// appearance's, which goes from any pane it is still on (a switch between light and dark).
import { getTokens } from "./tokens.js";

const APPEARANCES = /** @type {const} */ (["dark", "light"]);

/** @param {"dark" | "light"} appearance */
export const getOutlineColor = (appearance) => getTokens({ appearance }).color.needs;

/** @typedef {{ color: string, waiting: string[], framed: string[], key: string, args: string[] }} OutlineAsk */

// `omnia-pane outline` arguments and what they draw: the waiting agents that have a pane, as
// `<terminal>:<pane>`, and every terminal pane. The panes count too: a new one gets its resting
// outline, so a later one never resizes it (round 8).
/** @param {{ members: { id: string, state: string }[], appearance: "dark" | "light", panes: { pane: string, terminal?: string | null }[] }} params @returns {OutlineAsk} */
export const getOutlineAsk = ({ members, appearance, panes }) => {
  const color = getOutlineColor(appearance);
  const clears = APPEARANCES.filter((a) => a !== appearance).map(getOutlineColor).filter((c) => c !== color);
  const needs = new Set(members.filter((m) => m.state === "needs").map((m) => m.id));
  const shown = panes.filter((p) => p.terminal);
  const waiting = shown.filter((p) => needs.has(p.terminal ?? "")).map((p) => `${p.terminal}:${p.pane}`).sort();
  const framed = shown.map((p) => `${p.terminal}:${p.pane}`).sort();
  return {
    color, waiting, framed,
    key: `${color}|${waiting.join(",")}|${framed.join(",")}`,
    args: ["outline", ...clears.flatMap((c) => ["--clear", c]), color, ...waiting.map((w) => w.slice(0, w.indexOf(":")))],
  };
};

// Does the ask change a pane that shows, after `last` was drawn? Not when panes only closed: their
// outlines went with them, and closing is when Herdr writes the document itself (io/settle.js).
/** @param {{ last: OutlineAsk | null, ask: OutlineAsk }} params */
export const needsOutlineWrite = ({ last, ask }) => {
  if (!last || last.color !== ask.color) return true;
  if (ask.framed.some((p) => !last.framed.includes(p)) || ask.waiting.some((p) => !last.waiting.includes(p))) return true;
  return last.waiting.some((p) => !ask.waiting.includes(p) && ask.framed.includes(p));
};
