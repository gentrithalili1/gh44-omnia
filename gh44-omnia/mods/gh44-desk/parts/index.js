// Every Desk part by its `part` prop. A part module exports render({ view, ui }) and, when it has
// them, init({ view, cx }) and handleCommand({ view, name, value, cx }). Later slices append parts.
import * as sidehead from "./sidehead.js";
import * as sidebar from "./sidebar.js";
import * as rail from "./rail.js";
import * as tabrow from "./tabrow.js";
import * as stagehead from "./stagehead.js";
import * as panehead from "./panehead.js";
import * as empty from "./empty.js";
import * as clean from "./clean.js";
import * as diff from "./diff.js";
import * as right from "./right.js";
import * as status from "./status.js";
import * as toast from "./toast.js";
import * as menu from "./menu.js";
import * as peek from "./peek.js";
import * as newWork from "./newWork.js";
import * as settings from "./settings.js";
import * as viewEditor from "./viewEditor.js";
import * as shell from "./shell.js";
import * as links from "./links.js";
import * as imageView from "./imageView.js";

/** @typedef {{ render: (p: { view: any, ui: import("../ui/kit.js").Ui }) => any, init?: (p: { view: any, cx: any }) => void,
 *   handleCommand?: (p: { view: any, name: string, value: string | null, cx: any }) => void | Promise<void>,
 *   close?: (p: { view: any, cx: any }) => void | Promise<void>, handleFocus?: (p: { view: any, cx: any }) => void }} Part */

/** @type {Record<string, Part>} */
export const PARTS = { sidehead, sidebar, rail, tabrow, stagehead, panehead, empty, clean, diff, right, status, toast, menu, peek, newWork, settings, viewEditor, shell, links, spine: links, imageView };

// How tall each part draws under `herdr-app check`, where main.js stacks them all.
export const CHECK_HEIGHTS = {
  sidehead: 40, sidebar: 160, rail: 80, tabrow: 40, stagehead: 40, panehead: 40, empty: 120, clean: 80, diff: 80,
  right: 160, status: 28, toast: 8, menu: 60, peek: 60, newWork: 60, settings: 60, viewEditor: 60, shell: 160, links: 24, spine: 24, imageView: 200,
};
