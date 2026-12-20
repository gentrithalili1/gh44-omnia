// State glyphs (A1): 14px by default, two-color glyphs as two stacked SVGs, the working arc turning
// once every 1.1s over a static ring (svg().spin); under reduced motion the arc stays still.
import { div, svg } from "gpui-kit";
import { getGlyphLayers, getGlyphLabel } from "../model/glyphs.js";
import { iconPath } from "./icons.js";

/** @typedef {ReturnType<typeof import("../model/tokens.js").getTokens>} Tokens */
/** @typedef {import("../model/motion.js").Motion} Motion */

// id: unique within the part (the spinning arc needs a stable id).
/** @param {{ id: string, state: string, tokens: Tokens, motion: Motion, size?: number, isLabelled?: boolean }} params */
export const glyph = ({ id, state, tokens, motion, size = tokens.size.glyph, isLabelled = false }) => {
  const layers = getGlyphLayers(state).map((layer, i) => {
    const el = svg(iconPath(layer.file)).id(`${id}-${i}`).absolute().top(0).left(0).size(size)
      .text_color(tokens.color[layer.role]);
    return layer.isSpinning && motion.spinMs > 0 ? el.spin(motion.spinMs) : el;
  });
  const box = div().id(id).relative().size(size).flex_none().children(layers);
  return isLabelled ? box.tooltip(getGlyphLabel(state)) : box;
};
