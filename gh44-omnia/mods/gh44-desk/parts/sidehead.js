// The sidebar head (40px, a window_drag block): room for the traffic lights, the Omnia brand, the
// Sections or Merged switch (desk.js buildSide: round 3, one quiet two-icon control; the choice
// lives in omnia.desk.side, so it holds between visits) and the collapse button (wired in 2.4).
// props().variant "rail" is the collapsed head (the rail's top: traffic lights only).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props } from "herdr";
import { icon } from "../ui/icons.js";
import { seg, iconButton } from "../ui/kit.js";
import { readStore, writeStore } from "../io/shared.js";
import { SIDE } from "../model/sidebar.js";

// Copy from comps/b/desk.js buildSide, verbatim.
const SIDE_OPTIONS = [
  { value: SIDE.sections, iconName: "sections", tooltip: "Sections: Spaces, Agents, Terminals", ariaLabel: "Sections" },
  { value: SIDE.merged, iconName: "tree", tooltip: "Merged: one tree of spaces with their agents and terminals", ariaLabel: "Merged" },
];
const SIDE_GROUP_LABEL = "Sidebar layout";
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
        id: "side-seg", ui, options: SIDE_OPTIONS, value: String(readStore("side")), isLabelShown: false, groupLabel: SIDE_GROUP_LABEL,
        onChange: (value) => writeStore({ name: "side", value }),
      }))
      .child(iconButton({ id: "collapse", ui, iconName: "sidebar", tooltip: COLLAPSE_TIP })));
};
