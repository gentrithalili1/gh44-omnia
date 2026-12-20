// A menu (slice 2.5) Opened with openOverlay({ mod: "gh44-desk", props: { part: "menu", ... } }).
import { v_flex } from "gpui-base";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("menu").size_full().bg(ui.c.surface).p(ui.tokens.space.s6)
  .child(stubLabel({ ui, text: " row and group actions, the lens menu, selects in dialogs.:menu · slice 2.5" }));
