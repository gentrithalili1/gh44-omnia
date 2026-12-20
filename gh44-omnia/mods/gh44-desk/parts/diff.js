// A diff on the stage, with Stage, Discard and review comments (slices 5.4, 5.5).
import { v_flex } from "gpui-base";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("diff").size_full().bg(ui.c.island).p(ui.tokens.space.s6)
  .child(stubLabel({ ui, text: "diff · slice 5.4" }));
