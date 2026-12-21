// Agent icons on Logos (model/logos.js): the agent's own logo, a lead's crowned, then its state mark.
import { div, svg, image } from "gpui-kit";
import { LOGO_SIZE, getCrownSeat, getStateMark } from "../model/logos.js";
import { getGlyphLabel } from "../model/glyphs.js";
import { icon, iconPath } from "./icons.js";

/** @typedef {import("./glyphs.js").Tokens} Tokens */
/** @typedef {import("../model/motion.js").Motion} Motion */

const CLOSED_OPACITY = 0.5;

// A state in a `size` cell: a spinner, a ! or × tile, a dot or a ring.
/** @param {{ id: string, state: string, tokens: Tokens, motion: Motion, size?: number }} params */
export const stateMark = ({ id, state, tokens, motion, size = tokens.size.glyph }) => {
  const mark = getStateMark(state);
  const color = tokens.color[mark.role];
  const cell = div().id(id).flex_none().size(size).flex().items_center().justify_center().accessibility_label(getGlyphLabel(state));
  const round = () => div().flex_none().size(LOGO_SIZE.dot).rounded(LOGO_SIZE.dot / 2);
  switch (mark.kind) {
    case "spinner": {
      const el = svg(iconPath("mark-spinner")).id(`${id}-spin`).size(size - LOGO_SIZE.spinInset).flex_none().text_color(color);
      return cell.child(motion.spinMs > 0 ? el.spin(motion.spinMs) : el);
    }
    case "dot":
      return cell.child(round().bg(color));
    case "ring":
      return cell.child(round().border(LOGO_SIZE.ring).border_color(color));
    case "bang":
      return cell.rounded(LOGO_SIZE.tileRadius).bg(tokens.color[mark.fill]).text_size(LOGO_SIZE.bang).font_bold().text_color(color).child("!");
    case "cross":
      return cell.rounded(LOGO_SIZE.tileRadius).bg(tokens.color[mark.fill]).child(icon({ name: "x", size: LOGO_SIZE.cross, color }));
    default:
      throw new Error(`unknown state mark ${JSON.stringify(mark)}`);
  }
};

// An agent's logo in the 14px icon cell; a lead's wears the crown at its logo's own height.
/** @param {{ id: string, logo: import("../model/logos.js").DeskLogo, tokens: Tokens, isLead?: boolean, isClosed?: boolean }} params */
export const logoMark = ({ id, logo, tokens, isLead = false, isClosed = false }) => {
  const c = tokens.color;
  const cell = tokens.size.glyph;
  const at = (cell - LOGO_SIZE.logo) / 2;
  const seat = getCrownSeat(logo.key);
  const art = logo.tint ? svg(logo.icon).text_color(c.text) : image(logo.icon);
  return div().id(id).relative().flex_none().size(cell)
    .child(art.absolute().left(at).top(at + (isLead ? seat.drop : 0)).w(LOGO_SIZE.logo).h(LOGO_SIZE.logo).when(isClosed, (/** @type {any} */ el) => el.opacity(CLOSED_OPACITY)))
    .when(isLead, (el) => el.child(svg(iconPath("logo-crown")).absolute().left((cell - LOGO_SIZE.crownW) / 2).top(at + seat.crownTop)
      .w(LOGO_SIZE.crownW).h(LOGO_SIZE.crownH).text_color(isClosed ? c.textSubtle : c.crown)));
};

// An icon with its state right after it; the icon alone without one.
/** @param {{ id: string, lead: any, state: string | null, tokens: Tokens, motion: Motion }} params */
export const withStateMark = ({ id, lead, state, tokens, motion }) => (state === null ? lead
  : div().id(`${id}-pair`).flex_none().flex().items_center().gap(tokens.space.s3).child(lead).child(stateMark({ id: `${id}-state`, state, tokens, motion })));
