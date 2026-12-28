// Every Desk part by its `part` prop. A part module exports render({ view, ui }) and, when it has
// them, init({ view, cx }) and handleCommand({ view, name, value, cx }). Later slices append parts.
import * as sidehead from "./sidehead.js";
import * as sidebar from "./sidebar.js";
import * as rail from "./rail.js";
import * as railPeek from "./railPeek.js";
import * as railfoot from "./railfoot.js";
import * as tabrow from "./tabrow.js";
import * as stagehead from "./stagehead.js";
import * as panehead from "./panehead.js";
import * as right from "./right.js";
import * as empty from "./empty.js";
import * as status from "./status.js";
import * as menu from "./menu.js";
import * as closeAsk from "./closeAsk.js";
import * as newWork from "./newWork.js";
import * as newPicker from "./newPicker.js";
import * as settings from "./settings.js";
import * as githubDetails from "./githubDetails.js";
import * as viewEditor from "./viewEditor.js";
import * as worktrees from "./worktrees.js";
import * as shell from "./shell.js";
import * as links from "./links.js";

/** @typedef {{ render: (p: { view: any, ui: import("../ui/kit.js").Ui }) => any, init?: (p: { view: any, cx: any }) => void,
 *   handleCommand?: (p: { view: any, name: string, value: string | null, cx: any }) => void | Promise<void>,
 *   close?: (p: { view: any, cx: any }) => void | Promise<void>, handleFocus?: (p: { view: any, cx: any }) => void }} Part */

/** @type {Record<string, Part>} */
export const PARTS = { sidehead, sidebar, rail, railPeek, railfoot, tabrow, stagehead, panehead, right, empty, status, menu, closeAsk, newWork, newPicker, settings, githubDetails, viewEditor, worktrees, shell, links, spine: links };

// How tall each part draws under `herdr-app check`, where main.js stacks them all.
export const CHECK_HEIGHTS = {
  sidehead: 40, sidebar: 160, rail: 80, railPeek: 200, railfoot: 32, tabrow: 40, stagehead: 40, panehead: 40, right: 200, empty: 400,
  status: 28, menu: 60, closeAsk: 60, newWork: 60, newPicker: 60, settings: 60, githubDetails: 60, viewEditor: 60, worktrees: 580, shell: 160, links: 24, spine: 24,
};
