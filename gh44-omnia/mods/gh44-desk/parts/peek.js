// Peek on hover (slice 2.11) Opened with openOverlay({ mod: "gh44-desk", props: { part: "peek", ... } }).
import { v_flex } from "gpui-base";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("peek").size_full().bg(ui.c.surface).p(ui.tokens.space.s6)
  .child(stubLabel({ ui, text: " a sidebar agent's last lines, with answers in place.:peek · slice 2.11" }));
