// The New work dialog (slice 6.1) Opened with openOverlay({ mod: "gh44-desk", props: { part: "newWork", ... } }).
import { v_flex } from "gpui-base";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("newWork").size_full().bg(ui.c.surface).p(ui.tokens.space.s6)
  .child(stubLabel({ ui, text: " the sentence composer.:new work · slice 6.1" }));
