// What the rail and its peek both draw: a group's mark, and the bar with one segment per team (or
// child), colored by state.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { glyph } from "../ui/glyphs.js";
import { icon, hueColor } from "../ui/icons.js";
import { dot } from "../ui/kit.js";
import { logoMark } from "../ui/logos.js";
import { isLogos } from "../model/settings.js";
import { readStore } from "../io/shared.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */

const SQUARE = { size: 8, radius: 2 };
const MARK_PX = 12;
const SEGMENT_H = 3;
/** @type {Record<string, "working" | "needs" | "blocked" | "done" | "textDisabled">} */
const SEGMENT_ROLE = { working: "working", quiet: "working", needs: "needs", blocked: "blocked", done: "done", idle: "textDisabled" };

// state: the group's most urgent state, which a lead's own icon carries (a space's stands beside its folder).
/** @param {{ id: string, ui: Ui, mark: import("../model/rail.js").RailMark, state?: string | null }} params */
export const railMark = ({ id, ui, mark, state = null }) => {
  const { tokens, c } = ui;
  const hue = hueColor({ ui, hue: "hue" in mark ? mark.hue : null, fallback: c.textSubtle });
  switch (mark.kind) {
    case "space":
      // Other agents and No lead are no space: a quiet square.
      if (mark.hue) return icon({ name: "space", size: tokens.size.icon, color: hue });
      return div().flex_none().size(SQUARE.size).rounded(SQUARE.radius).bg(hue);
    case "section":
      return dot({ color: hue, size: SQUARE.size });
    case "state":
      return glyph({ id, state: mark.state, tokens, motion: ui.motion, size: MARK_PX });
    case "agent":
      // With no state to show (a peek's head, a team at rest) the icon stands alone.
      return state === null && isLogos(readStore("settings"))
        ? logoMark({ id, logo: mark.logo, tokens, isLead: true })
        : glyph({ id, state: state ?? "idle", logo: mark.logo, role: "lead", isBare: state === null, tokens, motion: ui.motion });
    case "icon":
      return icon({ name: mark.icon, size: tokens.size.iconSm, color: c.textSubtle });
    default:
      throw new Error(`unknown rail mark ${JSON.stringify(mark)}`);
  }
};

/** @param {{ ui: Ui, states: string[], width: number }} params width: one segment's */
export const segmentBar = ({ ui, states, width }) => h_flex().flex_none().h(SEGMENT_H).gap(ui.tokens.space.s1)
  .children(states.map((state) => div().flex_none().w(width).h(SEGMENT_H).rounded(SEGMENT_H / 2).bg(ui.c[SEGMENT_ROLE[state] ?? "textDisabled"])));
