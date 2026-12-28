// The right panel (layout node `right`, model/panelTabs.js): the open tab's own part, full height,
// its 40px head included. The conductor hides the node while no tab is open (io/canvas.js).
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking } from "herdr";
import { PANEL_TABS } from "../model/panelTabs.js";
import { readOpenPanelTab } from "../io/panel.js";
import { PANEL_PARTS } from "./panelParts.js";

const parts = () => Object.values(PANEL_PARTS);

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  for (const part of parts()) part.init?.({ view, cx });
};

/** @param {{ view: any, cx: any }} params */
export const close = async ({ view, cx }) => {
  for (const part of parts()) await part.close?.({ view, cx });
};

/** @param {{ view: any, cx: any }} params */
export const handleFocus = ({ view, cx }) => {
  const tab = readOpenPanelTab();
  if (tab) PANEL_PARTS[tab.part]?.handleFocus?.({ view, cx });
};

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ view, ui }) => {
  const open = readOpenPanelTab();
  // Under check every tab draws, so check validates each one.
  const tabs = checking() ? PANEL_TABS : open ? [open] : [];
  return v_flex().id("right").size_full().bg(ui.c.island)
    .children(tabs.map((tab) => div().id(`panel-${tab.id}`).w_full().flex_1().min_h(0).child(PANEL_PARTS[tab.part].render({ view, ui, tab }))));
};
