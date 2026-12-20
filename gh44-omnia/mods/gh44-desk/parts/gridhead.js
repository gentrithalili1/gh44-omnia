// A Grid cell's head (40px), one per member: props().member. Slice 3.2 builds it.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { props } from "herdr";
import { islandHead } from "../ui/kit.js";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("gridhead-root").size_full().bg(ui.c.island)
  .child(islandHead({ id: "gridhead", ui, children: [
    div().text_size(ui.tokens.type.base).font_weight(600).text_color(ui.c.text).child(String(props()?.member ?? "Member")),
    stubLabel({ ui, text: "grid head · slice 3.2" }),
  ] }));
