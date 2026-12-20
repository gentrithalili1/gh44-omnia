// The Settings dialog (slice 6.2). Opened with openOverlay({ mod: "gh44-desk", props: { part: "settings", ... } }).
import { v_flex } from "gpui-base";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("settings").size_full().bg(ui.c.surface).p(ui.tokens.space.s6)
  .child(stubLabel({ ui, text: "settings · slice 6.2" }));
