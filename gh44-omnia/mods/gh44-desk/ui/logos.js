// Agent icons on Logos (model/logos.js): the agent's own logo, a lead's crowned, then its state mark.
import { div, svg, image } from "gpui-kit";
import { LOGO_SIZE, getCrownSeat, getLogoRole, getStateMark } from "../model/logos.js";
import { getGlyphLabel } from "../model/glyphs.js";
import { icon, iconPath } from "./icons.js";

/** @typedef {import("./glyphs.js").Tokens} Tokens */
/** @typedef {import("../model/motion.js").Motion} Motion */

const CLOSED_OPACITY = 0.5;

// A state, every shape LOGO_SIZE.mark wide, centred in a `size` cell: a spinner, a ! or × tile, a dot
// in its halo or a ring.
/** @param {{ id: string, state: string, tokens: Tokens, motion: Motion, size?: number }} params */
export const stateMark = ({ id, state, tokens, motion, size = tokens.size.glyph }) => {
  const mark = getStateMark(state);
  const color = tokens.color[mark.role];
  const px = LOGO_SIZE.mark;
  const shape = () => div().flex_none().size(px).flex().items_center().justify_center();
  const draw = () => {
    switch (mark.kind) {
      case "spinner": {
        const pad = LOGO_SIZE.spinPad;
        const el = svg(iconPath("mark-turn")).id(`${id}-spin`).absolute().left(-pad).top(-pad).size(px + 2 * pad).text_color(color);
        return div().relative().flex_none().size(px).overflow_hidden().child(motion.spinMs > 0 ? el.spin(motion.spinMs) : el);
      }
      case "ring":
        return icon({ name: "mark-ring", size: px, color });
      case "dot":
        return shape().rounded(px / 2).bg(tokens.color[mark.fill]).child(div().flex_none().size(LOGO_SIZE.core).rounded(LOGO_SIZE.core / 2).bg(color));
      case "bang":
        return shape().rounded(LOGO_SIZE.tileRadius).bg(tokens.color[mark.fill]).child(icon({ name: "mark-needs", size: px, color }));
      case "cross":
        return shape().rounded(LOGO_SIZE.tileRadius).bg(tokens.color[mark.fill]).child(icon({ name: "mark-cross", size: px, color }));
      default:
        throw new Error(`unknown state mark ${JSON.stringify(mark)}`);
    }
  };
  return div().id(id).flex_none().size(size).flex().items_center().justify_center().accessibility_label(getGlyphLabel(state)).child(draw());
};

// An agent's logo in the 14px icon cell; a lead's wears the crown at its logo's own height.
/** @param {{ id: string, logo: import("../model/logos.js").DeskLogo, tokens: Tokens, isLead?: boolean, isClosed?: boolean }} params */
export const logoMark = ({ id, logo, tokens, isLead = false, isClosed = false }) => {
  const c = tokens.color;
  const cell = tokens.size.glyph;
  const at = (cell - LOGO_SIZE.logo) / 2;
  const seat = getCrownSeat(logo.key);
  const role = getLogoRole(logo);
  const art = role ? svg(logo.icon).text_color(c[role]) : image(logo.icon);
  return div().id(id).relative().flex_none().size(cell)
    .child(art.absolute().left(at).top(at + (isLead ? seat.drop : 0)).w(LOGO_SIZE.logo).h(LOGO_SIZE.logo).when(isClosed, (/** @type {any} */ el) => el.opacity(CLOSED_OPACITY)))
    .when(isLead, (el) => el.child(svg(iconPath("logo-crown")).absolute().left((cell - LOGO_SIZE.crownW) / 2).top(at + seat.crownTop)
      .w(LOGO_SIZE.crownW).h(LOGO_SIZE.crownH).text_color(isClosed ? c.textSubtle : c.crown)));
};

// An icon with its state right after it; the icon alone without one.
/** @param {{ id: string, lead: any, state: string | null, tokens: Tokens, motion: Motion }} params */
export const withStateMark = ({ id, lead, state, tokens, motion }) => (state === null ? lead
  : div().id(`${id}-pair`).flex_none().flex().items_center().gap(tokens.space.s2).child(lead).child(stateMark({ id: `${id}-state`, state, tokens, motion, size: LOGO_SIZE.mark })));
