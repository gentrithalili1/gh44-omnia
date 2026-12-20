// Desk tabs at work (model/tabs.js, 05 Q7): read the tabs that still hold a team, show one, close
// one with Undo, and keep the canvas and right island in step. Showing a tab puts its stage
// member on the stage (io/stage.js), so the terminal follows the tab. Thin.
import { run, checking, terminals, panes } from "herdr";
import { closeTab, getLiveTabs, getTabInfo, getTabAt, setTabLayout, setFocus, openShell } from "../model/tabs.js";
import { getNextLayout, getMaximizeLayout } from "../model/deskLayout.js";
import { getNextRight, isRightOpen } from "../model/right.js";
import { getClosedTabText } from "../model/toasts.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { showToast } from "./toasts.js";
import { syncCanvas } from "./canvas.js";
import { isSlideOn, requestSlide } from "./slide.js";
import { shouldAskToStop } from "../model/settings.js";
import { askToStopTeam } from "./settings.js";

/** @typedef {import("../model/tabs.js").DeskTab} DeskTab */

// Plain terminals' addresses, for shell tabs (slice 3.6); null in demo mode, where shells stay.
const readTerminalIds = () => (isDemo() ? null : /** @type {any[]} */ (terminals() ?? []).filter((t) => t.state === "live").map((t) => t.address));

// The tabs to draw and act on: stored tabs minus those whose team is gone (model/tabs.js).
/** @param {{ world?: import("../model/world.js").DeskWorld }} [params] */
export const readTabs = ({ world = readWorld() } = {}) => getLiveTabs({
  tabs: readStore("tabs"), active: readStore("active"), members: world.members, terminalIds: readTerminalIds(),
});

/** @param {import("../model/tabs.js").TabState} state */
const writeTabs = ({ tabs, active }) => {
  writeStore({ name: "tabs", value: tabs });
  writeStore({ name: "active", value: active });
};

// The tab's member onto the stage block (a team tab's focus). A shell tab's terminal is part of the
// canvas tree, so the conductor puts it there and hands it the keyboard (io/canvas.js).
/** @param {DeskTab | null} tab */
export const stageTab = (tab) => {
  if (!tab) return;
  if (tab.kind === "shell") {
    syncCanvas();
    focusShell({ term: tab.term ?? "" });
    return;
  }
  if (tab.kind !== "team") return;
  const outcome = putOnStage({ id: tab.focus ?? tab.root ?? "" });
  if (outcome.status === "unknown" && tab.root) putOnStage({ id: tab.root });
};

/** @param {{ id: string }} params */
export const showTab = ({ id }) => {
  const state = readTabs();
  const tab = state.tabs.find((t) => t.id === id) ?? null;
  if (!tab) return;
  writeTabs({ tabs: state.tabs, active: id });
  stageTab(tab);
};

// A terminal row's click or its menu's Open (desk.js openShell): the terminal's shell tab, opened
// after the active tab or shown when it is open. Demo terminals are drawn, never sent to Herdr.
/** @param {{ term: string }} params */
export const openShellTab = ({ term }) => {
  const state = readTabs();
  writeTabs(openShell({ ...state, term }));
  syncCanvas();
  focusShell({ term });
};

// A paned shell's tab onto the stage's tab block, with the keyboard (round 4): pane.focus by
// terminal selects its model pane (a paneless one is the canvas's own terminal block, io/canvas.js).
/** @param {{ term: string }} params */
const focusShell = ({ term }) => {
  if (!term || isDemo() || checking()) return;
  if (!(/** @type {any[]} */ (panes() ?? [])).some((p) => p.terminal === term)) return;
  run("pane.focus", { terminal: term });
};

// ⌘1 … ⌘9.
/** @param {{ n: number }} params */
export const showTabAt = ({ n }) => {
  const tab = getTabAt({ tabs: readTabs().tabs, n });
  if (tab) showTab({ id: tab.id });
};

// × on a tab: close it, show its neighbour, and offer Undo (desk.js closeTab: team tabs only).
/** @param {{ id: string }} params */
export const closeTabWithUndo = ({ id }) => {
  const world = readWorld();
  const state = readTabs({ world });
  const next = closeTab({ ...state, id });
  if (!next.closed) return;
  writeTabs(next);
  if (next.active === null) syncCanvas({ hasTab: false });
  stageTab(next.tabs.find((t) => t.id === next.active) ?? null);
  const { tab, index } = next.closed;
  if (tab.kind !== "team") return;
  const { title } = getTabInfo({ tab, members: world.members });
  showToast({ text: getClosedTabText(title), undo: { kind: "restoreTab", tab, index } });
  // Settings › Closing a lead's tab on "Ask to stop the team" (slice 6.2).
  const root = world.members.find((m) => m.id === tab.root) ?? null;
  if (root && shouldAskToStop({ settings: readStore("settings"), root, members: world.members })) askToStopTeam({ lead: root.id, name: title });
};

// A layout button or ⌘⇧L on the shown team tab; the conductor (io/canvas.js) draws it.
/** @param {{ layout: string }} params */
export const setActiveLayout = ({ layout }) => {
  const state = readTabs();
  const tab = state.tabs.find((t) => t.id === state.active);
  if (!tab || tab.kind !== "team") return;
  writeTabs({ tabs: setTabLayout({ tabs: state.tabs, id: tab.id, layout }), active: state.active });
  syncCanvas();
};

// ⌘⇧L: the shown team tab's next layout (desk.js: Stage, Grid, Focus, round).
export const cycleActiveLayout = () => {
  const { tabs, active } = readTabs();
  const tab = tabs.find((t) => t.id === active);
  if (!tab || tab.kind !== "team") return;
  setActiveLayout({ layout: getNextLayout(tab.layout) });
};

// A grid island: a click on its head gives its member the tab's focus (the focus line moves to it,
// a rewrite), ⤢ (isMaximize) also takes the tab to Focus with that member on the stage, or back
// from Focus. Live, a click hands the keyboard to the member's terminal block (pane.focus by
// terminal reaches layout terminal blocks, 06 change 28); the stage's agent.focus for Focus comes
// from the conductor when the stage island shows again.
/** @param {{ id: string, isMaximize?: boolean }} params */
export const focusGridMember = ({ id, isMaximize = false }) => {
  const state = readTabs();
  const tab = state.tabs.find((t) => t.id === state.active);
  if (!tab || tab.kind !== "team") return;
  const focused = setFocus({ tabs: state.tabs, id: tab.id, focus: id });
  const tabs = isMaximize ? setTabLayout({ tabs: focused, id: tab.id, layout: getMaximizeLayout(tab) }) : focused;
  writeTabs({ tabs, active: state.active });
  syncCanvas();
  if (!isMaximize && !isDemo() && !checking()) run("pane.focus", { terminal: id });
};

// Overview or Changes: its icon tab, ⌘⇧O, ⌘⇧D, or the island's ×.
/** @param {{ pick: string }} params */
export const toggleRight = ({ pick }) => {
  const right = getNextRight({ right: readStore("right"), pick });
  // Opening and closing slide (io/slide.js, round 4), which writes the canvas itself. The request
  // goes first: the tab row's render that sees the new wish runs it.
  if (isRightOpen(right) !== isRightOpen(readStore("right")) && isSlideOn()) {
    requestSlide({ kind: "right", isLaidOpen: isRightOpen(readStore("right")) });
    writeStore({ name: "right", value: right });
    return;
  }
  writeStore({ name: "right", value: right });
  syncRight({ right });
  // The tiles move with the right island: under the stage while it is open, beside it when closed.
  syncCanvas();
};

// The right island block follows omnia.desk.right at once (show and hide do not animate, spike C2):
// a scene, a start, reduced motion. A person's open or close slides (toggleRight).
/** @param {{ right: string }} params */
export const syncRight = ({ right }) => {
  if (checking()) return;
  run(isRightOpen(right) ? "layout.show" : "layout.hide", { id: "right" });
};
