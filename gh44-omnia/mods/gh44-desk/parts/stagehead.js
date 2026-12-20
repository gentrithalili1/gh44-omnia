// The stage island's head (40px): the member's glyph, `n · name`, its place in the team, the
// Terminal / Clean switch and ⤢. Slice 1.2 names the member, 3.1 builds the full head, 4.1 the switch.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { islandHead } from "../ui/kit.js";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("stagehead-root").size_full().bg(ui.c.island)
  .child(islandHead({ id: "stagehead", ui, children: [
    div().text_size(ui.tokens.type.base).font_weight(600).text_color(ui.c.text).child("Stage"),
    stubLabel({ ui, text: "stage head · slice 1.2" }),
  ] }));
