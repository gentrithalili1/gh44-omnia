// The view editor dialog (slice 2.8) Opened with openOverlay({ mod: "gh44-desk", props: { part: "viewEditor", ... } }).
import { v_flex } from "gpui-base";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("viewEditor").size_full().bg(ui.c.surface).p(ui.tokens.space.s6)
  .child(stubLabel({ ui, text: " a custom view's sections and rules.:view editor · slice 2.8" }));
