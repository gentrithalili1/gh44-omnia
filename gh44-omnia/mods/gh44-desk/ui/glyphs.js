// State glyphs (A1): 14px by default. An agent's state draws as gh44-omnia's icon (round 8,
// ui/crew.js): its ring, or its Pilot with Settings › Agent icons on Astronauts (slice 6.2).
// On Logos the state is a mark (ui/logos.js), after the agent's own logo when `logo` is given.
// isAgent false keeps Desk's plain glyph for what is not an agent (a plan step): two-color glyphs as
// two stacked SVGs, the working arc turning once every 1.1s (svg().spin), still under reduced motion.
import { div, svg } from "gpui-kit";
import { getGlyphLayers, getGlyphLabel } from "../model/glyphs.js";
import { getCrewState, isLogos } from "../model/settings.js";
import { readStore } from "../io/shared.js";
import { icon, iconPath } from "./icons.js";
import { logoMark, stateMark, withStateMark } from "./logos.js";
import { crewMark } from "./crew.js";

/** @typedef {ReturnType<typeof import("../model/tokens.js").getTokens>} Tokens */
/** @typedef {import("../model/motion.js").Motion} Motion */

// id: unique within the part (the spinning arc needs a stable id). role: a lead's crown, the astronaut's suit.
/**
 * @param {{ id: string, state: string, tokens: Tokens, motion: Motion, size?: number, isLabelled?: boolean,
 *   isAgent?: boolean, role?: "agent" | "lead" | "child", isBare?: boolean,
 *   logo?: import("../model/logos.js").DeskLogo | null }} params
 */
export const glyph = ({ id, state, tokens, motion, size = tokens.size.glyph, isLabelled = false, isAgent = true, role = "agent", isBare = false, logo = null }) => {
  const crewState = isAgent ? getCrewState(state) : null;
  if (crewState && isLogos(readStore("settings"))) {
    // A lead with no logo is the Lead filter in a menu: a kind of agent, not one.
    if (!logo && role === "lead") return icon({ name: "crown", size, color: tokens.color.crown });
    const box = logo
      ? withStateMark({ id, lead: logoMark({ id: `${id}-logo`, logo, tokens, isLead: role === "lead" }), state, tokens, motion })
      : stateMark({ id, state, tokens, motion, size });
    return isLabelled ? box.id(id).tooltip(getGlyphLabel(state)) : box;
  }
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
