// The GitHub tab of the right panel: a placeholder until its list lands.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { islandHead } from "../ui/kit.js";
import { panelClose } from "./panelClose.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui, tab: import("../model/panelTabs.js").PanelTab }} params */
export const render = ({ ui, tab }) => {
  const { tokens, c } = ui;
  return v_flex().id("github").size_full()
    .child(islandHead({ id: "github-head", ui, children: [
      div().flex_1().min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(tab.name),
      panelClose({ ui, name: tab.name }),
    ] }))
    .child(div().p(tokens.space.s6).text_size(tokens.type.sm).text_color(c.textMuted).child("Pull requests will show here."));
};
