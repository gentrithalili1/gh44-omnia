// What draws each panel tab, by its `part` in model/panelTabs.js. A part module here is as in
// parts/index.js, except that render also gets { tab }; it runs inside the `right` part's copy,
// which starts the first time the panel opens and then stays alive.
import * as github from "./github.js";

/** @typedef {import("../model/panelTabs.js").PanelTab} PanelTab */
/** @typedef {{ render: (p: { view: any, ui: import("../ui/kit.js").Ui, tab: PanelTab }) => any, init?: (p: { view: any, cx: any }) => void,
 *   close?: (p: { view: any, cx: any }) => void | Promise<void>, handleFocus?: (p: { view: any, cx: any }) => void }} PanelPart */

/** @type {Record<string, PanelPart>} */
export const PANEL_PARTS = { github };
