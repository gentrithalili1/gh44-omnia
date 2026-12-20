// The sidebar head (40px, a window_drag block): room for the traffic lights, the Omnia brand, the
// Sections or Merged switch (desk.js buildSide: round 3, one quiet two-icon control) and the
// collapse button. Slice 2.3 draws Merged and 2.4 the rail; until then the switch keeps the
// choice in omnia.desk.side and collapse is drawn only. props().variant "rail" is the collapsed
// head (the rail's top: traffic lights only).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props } from "herdr";
import { icon } from "../ui/icons.js";
import { seg, iconButton } from "../ui/kit.js";
import { readStore, writeStore } from "../io/shared.js";

// Copy from comps/b/desk.js buildSide, verbatim.
const SIDE_OPTIONS = [
  { value: "sections", iconName: "sections", tooltip: "Sections: Spaces, Agents, Terminals" },
  { value: "merged", iconName: "tree", tooltip: "Merged: one tree of spaces with their agents and terminals" },
];
const COLLAPSE_TIP = "Collapse sidebar  ⌘B";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const isRail = props()?.variant === "rail";
  return h_flex().id("sidehead").size_full().items_center().gap(tokens.space.s3).bg(c.chrome).pr(tokens.space.s4)
    .child(div().flex_none().w(tokens.size.trafficW))
    .when(!isRail, (el) => el
      .child(h_flex().items_center().gap(tokens.space.s3).whitespace_nowrap()
        .child(icon({ name: "brand", size: tokens.size.brand, color: c.brand }))
        .child(div().text_size(tokens.type.base).font_weight(600).text_color(c.text).child("Omnia")))
      .child(div().flex_1())
      .child(seg({
        id: "side-seg", ui, options: SIDE_OPTIONS, value: String(readStore("side")), isLabelShown: false,
        onChange: (value) => writeStore({ name: "side", value }),
      }))
      .child(iconButton({ id: "collapse", ui, iconName: "sidebar", tooltip: COLLAPSE_TIP })));
};
