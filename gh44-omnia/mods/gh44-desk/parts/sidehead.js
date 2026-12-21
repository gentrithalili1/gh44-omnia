// The sidebar head (40px, a window_drag block): room for the traffic lights, the Omnia brand, the
// Sections or Merged switch (desk.js buildSide: round 3, one quiet two-icon control; the choice
// lives in omnia.desk.side, so it holds between visits) and the collapse button (⌘B, slice 2.4).
// props().variant "rail" is the collapsed head: room for macOS's window buttons only, which overlap
// the 56px rail, so the rail itself carries the expand button (06 change 90).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props } from "herdr";
import { icon } from "../ui/icons.js";
import { seg, iconButton } from "../ui/kit.js";
import { readStore, writeStore } from "../io/shared.js";
import { toggleSidebar } from "../io/side.js";
import { SIDE, getCollapseCopy } from "../model/sidebar.js";
import { getEndPad } from "../model/sideGrid.js";
import { sideSlide } from "./sideSlide.js";

// Copy from comps/b/desk.js buildSide, verbatim.
const SIDE_OPTIONS = [
  { value: SIDE.sections, iconName: "sections", tooltip: "Sections: Spaces, Agents, Terminals", ariaLabel: "Sections" },
  { value: SIDE.merged, iconName: "tree", tooltip: "Merged: one tree of spaces with their agents and terminals", ariaLabel: "Merged" },
];
const SIDE_GROUP_LABEL = "Sidebar layout";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const isRail = props()?.variant === "rail";
  const isCollapsed = readStore("collapsed") === true;
  const collapse = getCollapseCopy(isCollapsed);
  return sideSlide(h_flex().id("sidehead").size_full().items_center().gap(tokens.space.s3).bg(c.chrome).pr(getEndPad({ size: tokens.size.ctlH, from: 0 }))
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
      .child(iconButton({
        id: "collapse", ui, iconName: "sidebar", tooltip: collapse.tooltip,
        onClick: () => {
          // The head hides under the pointer: forget the hover, so the button is not lit on expand.
          ui.pointer.hovered = null;
          toggleSidebar();
        },
      }))), { id: isRail ? "railhead" : "sidehead", isRail });
};
