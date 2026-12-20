// The right island (344px): Overview, Changes or Factory for the active tab's team. Slice 1.3 builds
// the shell (title, team name, ×, empty states), 5.2 and 5.3 the bodies.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { islandHead } from "../ui/kit.js";
import { readStore } from "../io/shared.js";
import { emptyState } from "./stub.js";

const TITLES = { overview: "Overview", changes: "Changes", factory: "Factory" };
const EMPTY_TEXT = {
  overview: "Open an agent's tab to see its task here.",
  changes: "Open an agent's tab to see what its team changed.",
  factory: "Open an agent's tab to see its task here.",
};

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const right = readStore("right");
  const kind = right in TITLES ? right : "overview";
  return v_flex().id("right").size_full().bg(c.island)
    .child(islandHead({ id: "right-head", ui, children: [
      div().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(TITLES[kind]),
    ] }))
    .child(v_flex().flex_1().min_h(0).px(tokens.space.s6).pt(tokens.space.s6)
      .child(emptyState({ ui, title: "Nothing selected", text: EMPTY_TEXT[kind] })));
};
