// The sidebar (272px, chrome): search, New work, then Spaces, Agents and Terminals. Slice 1.1 draws
// the search field and New work in their comp look; 1.2 adds the agents by space, 2.x the rest.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { icon } from "../ui/icons.js";
import { field, kbd, row } from "../ui/kit.js";
import { stubLabel } from "./stub.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const gutter = tokens.size.gutter;
  return v_flex().id("sidebar").size_full().bg(c.chrome).overflow_hidden()
    .child(v_flex().flex_none().px(gutter).pt(tokens.space.s2).gap(tokens.space.s2)
      .child(field({ id: "side-search", ui, children: [
        icon({ name: "search", size: tokens.size.icon, color: c.textSubtle }),
        div().flex_1().min_w(0).text_color(c.textSubtle).child("Search"),
        kbd({ ui, text: "⌘K" }),
      ] }))
      .child(row({ id: "side-new", ui, height: tokens.size.ctlH, indent: tokens.space.s4, gap: tokens.space.s4, children: [
        icon({ name: "plus", size: tokens.size.icon, color: c.action }),
        div().flex_1().text_size(tokens.type.sm).font_weight(500).text_color(c.text).child("New work"),
        kbd({ ui, text: "⌘⇧N" }),
      ] })))
    .child(h_flex().flex_1().min_h(0).px(gutter + tokens.space.s2).pt(tokens.space.s5).items_start()
      .child(stubLabel({ ui, text: "sidebar · agents by space arrive in slice 1.2" })));
};
