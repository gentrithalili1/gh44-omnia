// Clean mode: the stage member's transcript as a reading view (slices 4.1, 4.2). Also a Grid cell's
// clean child with props().member.
import { v_flex } from "gpui-base";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("clean").size_full().bg(ui.c.island).p(ui.tokens.space.s6)
  .child(stubLabel({ ui, text: "clean view · slice 4.1" }));
