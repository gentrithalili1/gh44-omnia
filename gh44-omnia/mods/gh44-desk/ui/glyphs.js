// State glyphs (A1): 14px by default. An agent's state draws as gh44-omnia's icon (round 8,
// ui/crew.js): its ring, or its Pilot with Settings › Agent icons on Astronauts (slice 6.2).
// isAgent false keeps Desk's plain glyph for what is not an agent (a plan step): two-color glyphs as
// two stacked SVGs, the working arc turning once every 1.1s (svg().spin), still under reduced motion.
import { div, svg } from "gpui-kit";
import { getGlyphLayers, getGlyphLabel } from "../model/glyphs.js";
import { getCrewState } from "../model/settings.js";
import { iconPath } from "./icons.js";
import { crewMark } from "./crew.js";

/** @typedef {ReturnType<typeof import("../model/tokens.js").getTokens>} Tokens */
/** @typedef {import("../model/motion.js").Motion} Motion */

// id: unique within the part (the spinning arc needs a stable id). role: a lead's crown, the astronaut's suit.
/**
 * @param {{ id: string, state: string, tokens: Tokens, motion: Motion, size?: number, isLabelled?: boolean,
 *   isAgent?: boolean, role?: "agent" | "lead" | "child", isBare?: boolean }} params
 */
export const glyph = ({ id, state, tokens, motion, size = tokens.size.glyph, isLabelled = false, isAgent = true, role = "agent", isBare = false }) => {
  const crewState = isAgent ? getCrewState(state) : null;
  if (crewState) {
    const box = crewMark({ id, state: crewState, role, size, motion, isBare });
    return isLabelled ? box.tooltip(getGlyphLabel(state)) : box;
  }
  const layers = getGlyphLayers(state).map((layer, i) => {
    const el = svg(iconPath(layer.file)).id(`${id}-${i}`).absolute().top(0).left(0).size(size)
      .text_color(tokens.color[layer.role]);
    return layer.isSpinning && motion.spinMs > 0 ? el.spin(motion.spinMs) : el;
  });
  const box = div().id(id).relative().size(size).flex_none().children(layers);
  return isLabelled ? box.tooltip(getGlyphLabel(state)) : box;
};
