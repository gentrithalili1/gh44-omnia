// The comp's empty state (.empty), shared by tiles, the right island and the diff.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";

/** @typedef {import("../ui/kit.js").Ui} Ui */

// The comp's empty state: a 13px title in fg at weight 500, then 12px text in fg-subtle.
/** @param {{ ui: Ui, title: string, text?: string | null, maxWidth?: number }} params */
export const emptyState = ({ ui, title, text = null, maxWidth = 420 }) => v_flex().max_w(maxWidth).gap(ui.tokens.space.s3)
  .child(div().text_size(ui.tokens.type.base).font_weight(500).text_color(ui.c.text).child(title))
  .when(Boolean(text), (el) => el.child(div().text_size(ui.tokens.type.sm).text_color(ui.c.textSubtle).child(text ?? "")));
