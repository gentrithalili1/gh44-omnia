// The status bar (28px, chrome): machine, space · branch, agent counts (slice 1.3). Always shown,
// so it owns ⌘Z (commands.js) once the toast lands.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { dot } from "../ui/kit.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  return h_flex().id("status").size_full().items_center().gap(tokens.space.s5).px(tokens.space.s5).bg(c.chrome)
    .text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap()
    .child(h_flex().items_center().gap(tokens.space.s2).child(dot({ color: c.done })).child(div().child("This computer")));
};

// ⌘Z: slice 1.3 runs the last Undo here.
/** @param {{ view: any, name: string, value: string | null, cx: any }} _params */
export const handleCommand = (_params) => {};
