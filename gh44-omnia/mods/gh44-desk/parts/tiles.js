// The team tiles under (or beside) the stage: one island per other member with its last lines.
// The block is 120px: 8px above the 112px strip, where slice 3.4 draws the guide lines. Slice 3.1
// builds the tiles; props().empty draws the empty desk ("No tabs open", slice 1.3).
import { v_flex } from "gpui-base";
import { props } from "herdr";
import { emptyState, stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  if (props()?.empty) {
    return v_flex().id("tiles-empty").size_full().bg(c.chrome).items_center().pt(tokens.space.s8)
      .child(emptyState({ ui, title: "No tabs open", text: "Pick an agent or a terminal in the sidebar, or start new work with ⌘⇧N. A tab holds one team: its lead, its children, their terminals." }));
  }
  return v_flex().id("tiles").size_full().bg(c.chrome).pt(tokens.size.gap)
    .child(v_flex().flex_1().min_h(0).rounded(tokens.size.islandRadius).border(1).border_color(c.islandBorder).bg(c.island)
      .px(tokens.space.s6).py(tokens.space.s3)
      .child(stubLabel({ ui, text: "team tiles · slice 3.1" })));
};
