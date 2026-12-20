// The rail (56px, chrome): the collapsed sidebar. Slice 2.4 draws search, New work and one tile per
// space with its most urgent state.
import { v_flex } from "gpui-base";
import { icon } from "../ui/icons.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  return v_flex().id("rail").size_full().bg(c.chrome).items_center().gap(tokens.space.s3).pt(tokens.space.s2)
    .child(icon({ name: "search", size: tokens.size.icon, color: c.textSubtle }))
    .child(icon({ name: "plus", size: tokens.size.icon, color: c.action }));
};
