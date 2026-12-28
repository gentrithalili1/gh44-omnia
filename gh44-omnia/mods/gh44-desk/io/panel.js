// The right panel at work (model/panelTabs.js): open, close and switch its tabs. Thin.
import { getNextPanel, getOpenPanelTab, getPanelSettingKey } from "../model/panelTabs.js";
import { setSetting } from "../model/settings.js";
import { readStore, writeStore } from "./shared.js";
import { syncCanvas } from "./canvas.js";

export const readOpenPanelTab = () => getOpenPanelTab({ panel: readStore("panel"), settings: readStore("settings") });

/** @param {string | null} value */
const setPanel = (value) => {
  writeStore({ name: "panel", value });
  syncCanvas();
};

// A tab's icon or panel:<tab>.
/** @param {{ tab: string | null }} params */
export const togglePanel = ({ tab }) => setPanel(getNextPanel({ panel: readStore("panel"), settings: readStore("settings"), tab }));

export const closePanel = () => setPanel(null);

// Settings › Panel tabs: off also closes the tab, so switching it on again does not open it.
/** @param {{ tab: string, isOn: boolean }} params */
export const setPanelTabOn = ({ tab, isOn }) => {
  const next = setSetting({ settings: readStore("settings"), key: getPanelSettingKey(tab), value: isOn });
  if (!next) return;
  writeStore({ name: "settings", value: next });
  if (!isOn && readStore("panel") === tab) closePanel();
};
