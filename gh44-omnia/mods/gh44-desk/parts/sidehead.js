// The sidebar head (40px, a window_drag block): room for the traffic lights, the Omnia brand.
// Slice 2.3 adds the Sections or Merged switch, slice 2.4 the collapse button. props().variant
// "rail" is the collapsed head (the rail's top: traffic lights only).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props } from "herdr";
import { icon } from "../ui/icons.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const isRail = props()?.variant === "rail";
  return h_flex().id("sidehead").size_full().items_center().gap(tokens.space.s3).bg(c.chrome).pr(tokens.space.s4)
    .child(div().flex_none().w(tokens.size.trafficW))
    .when(!isRail, (el) => el.child(h_flex().items_center().gap(tokens.space.s3).whitespace_nowrap()
      .child(icon({ name: "brand", size: tokens.size.brand, color: c.brand }))
      .child(div().text_size(tokens.type.base).font_weight(600).text_color(c.text).child("Omnia"))));
};
