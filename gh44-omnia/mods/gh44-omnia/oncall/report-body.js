// An on-call triage report as the report tab and a row's details show it: the markdown, with each
// diff block drawn as a coloured diff.
import { div } from "gpui-kit";
import { v_flex, TextView } from "gpui-base";
import { theme } from "herdr";
import { palette, MONO_FONT, STRONG_TINT } from "../ui.js";
import { splitReport } from "./decisions.js";

// Removed lines on red, added on green, file and hunk lines dimmed; one line per row, scrolling sideways.
/** @param {{ id: string, lines: { kind: import("./decisions.js").DiffLineKind, text: string }[] }} params */
const diffBlock = ({ id, lines }) => {
  const t = theme();
  const colors = palette(t);
  /** @param {import("./decisions.js").DiffLineKind} kind */
  const look = (kind) => {
    switch (kind) {
      case "add": return { bg: `${colors.success}${STRONG_TINT}`, color: colors.success };
      case "remove": return { bg: `${colors.danger}${STRONG_TINT}`, color: colors.danger };
      case "file": return { bg: null, color: t.dim };
      case "hunk": return { bg: null, color: t.muted };
      case "context": return { bg: null, color: t.foreground };
      default: {
        /** @type {never} */
        const unknownKind = kind;
        return unknownKind;
      }
    }
  };
  return v_flex().id(id).flex_none().py(6).rounded(6).border(1).border_color(t.border).bg(t.surface).overflow_x_scrollbar()
    .font_family(MONO_FONT).text_size(12)
    .children(lines.map((line, i) => {
      const { bg, color } = look(line.kind);
      return div().id(`${id}-${i}`).flex_none().min_w_full().px(12).py(1).whitespace_nowrap().text_color(color)
        .when(Boolean(bg), (el) => el.bg(bg ?? ""))
        .child(line.text || " ");
    }));
};

/** @param {{ id: string, text: string }} params */
export const reportBody = ({ id, text }) => v_flex().gap(10).children(splitReport(text).map((part, i) => (part.kind === "markdown"
  ? TextView.markdown(`${id}-md-${i}`, part.text)
  : diffBlock({ id: `${id}-diff-${i}`, lines: part.lines }))));
