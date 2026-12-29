// The sidebar head (40px, a window_drag block): room for the traffic lights, which the layout's
// traffic_lights centers on this row, then empty room to drag the window by, and the collapse button
// (⌘B, slice 2.4). Sections or Merged is in the Show menu under it (parts/sidebar.js).
// props().variant "rail" is the collapsed head: macOS's window buttons fill it, so the rail itself
// carries the expand button (06 change 90).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props } from "herdr";
import { iconButton } from "../ui/kit.js";
import { readStore } from "../io/shared.js";
import { toggleSidebar } from "../io/side.js";
import { getCollapseCopy } from "../model/sidebar.js";
import { getEndPad } from "../model/sideGrid.js";
import { sideSlide } from "./sideSlide.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const isRail = props()?.variant === "rail";
  const isCollapsed = readStore("collapsed") === true;
  const collapse = getCollapseCopy(isCollapsed);
  return sideSlide(h_flex().id("sidehead").size_full().items_center().gap(tokens.space.s3).bg(c.chrome).pr(getEndPad({ size: tokens.size.ctlH, from: 0 }))
    .when(!isRail, (el) => el
      .child(div().flex_none().w(tokens.size.trafficW))
      .child(div().flex_1())
      .child(iconButton({
        id: "collapse", ui, iconName: "sidebar", iconSize: tokens.size.icon, tooltip: collapse.tooltip,
        onClick: () => {
          // The head hides under the pointer: forget the hover, so the button is not lit on expand.
          ui.pointer.hovered = null;
          toggleSidebar();
        },
      }))), { id: isRail ? "railhead" : "sidehead", isRail });
};
