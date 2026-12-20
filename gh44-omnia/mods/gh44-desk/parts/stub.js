// Shared pieces of the slice 1.1 stubs: an empty state in the comp's .empty look and a stub label.
// Each part replaces its stub as its slice lands.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";

/** @typedef {import("../ui/kit.js").Ui} Ui */

// The comp's empty state: a 13px title in fg at weight 500, then 12px text in fg-subtle.
/** @param {{ ui: Ui, title: string, text?: string | null, maxWidth?: number }} params */
export const emptyState = ({ ui, title, text = null, maxWidth = 420 }) => v_flex().max_w(maxWidth).gap(ui.tokens.space.s3)
  .child(div().text_size(ui.tokens.type.base).font_weight(500).text_color(ui.c.text).child(title))
  .when(Boolean(text), (el) => el.child(div().text_size(ui.tokens.type.sm).text_color(ui.c.textSubtle).child(text ?? "")));

// A quiet label naming the part and the slice that fills it, for the scaffold only.
/** @param {{ ui: Ui, text: string }} params */
export const stubLabel = ({ ui, text }) => div().text_size(ui.tokens.type.xs).text_color(ui.c.textFaint).font_family(ui.mono).child(text);
