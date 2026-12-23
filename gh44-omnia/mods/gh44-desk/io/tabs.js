// Desk tabs at work (model/tabs.js, 05 Q7): read the tabs that still hold a team, show one, close
// one with Undo, and keep the canvas in step. Showing a tab puts its stage
// member on the stage (io/stage.js), so the terminal follows the tab. Thin.
import { run, checking, terminals, panes, spaces } from "herdr";
import { closeTab, dropEndedTabs, getLiveTabs, getSpaceTabs, getTabInfo, getTabSpace, getTabAt, openShell } from "../model/tabs.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { getClosedTabText } from "../model/toasts.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, readInput, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { showToast } from "./toasts.js";
import { syncCanvas } from "./canvas.js";

/** @typedef {import("../model/tabs.js").DeskTab} DeskTab */

// Plain terminals' addresses, for shell tabs (slice 3.6); null in demo mode, where shells stay.
const readTerminalIds = () => (isDemo() ? null : /** @type {any[]} */ (terminals() ?? []).filter((t) => t.state === "live").map((t) => t.address));

// The tabs to draw and act on: stored tabs minus those whose team is gone (model/tabs.js).
/** @param {{ world?: import("../model/world.js").DeskWorld }} [params] */
export const readTabs = ({ world = readWorld() } = {}) => getLiveTabs({
  tabs: readStore("tabs"), active: readStore("active"), members: world.members, terminalIds: readTerminalIds(),
});

// Which space a tab sits in (model/tabs.js getTabSpace), from the lists as they are now.
/** @param {{ world: import("../model/world.js").DeskWorld }} params @returns {(tab: DeskTab) => string | null} */
const readSpaceOf = ({ world }) => {
  const plain = getDeskTerminals(readInput());
  return (tab) => getTabSpace({ tab, members: world.members, terminals: plain });
};

// The tab row's list: the shown space's tabs only (model/tabs.js getSpaceTabs). For drawing and ⌘n;
// writes go through readTabs, which holds every space's.
/** @param {{ world?: import("../model/world.js").DeskWorld }} [params] */
export const readSpaceTabs = ({ world = readWorld() } = {}) => {
  const state = readTabs({ world });
  const fallback = isDemo() ? null : /** @type {any[]} */ (spaces() ?? []).find((s) => s.active)?.id ?? null;
  return { tabs: getSpaceTabs({ ...state, spaceOf: readSpaceOf({ world }), fallback }), active: state.active };
};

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
// at the end of the row, or shown when it is open. Demo terminals are drawn, never sent to Herdr.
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

// The row's +, the same as ⌘T: Herdr opens a terminal in the shown space and focuses it, and Desk
// follows the focus to its shell tab (io/follow.js).
export const openNewTab = () => {
  if (isDemo() || checking()) return;
  run("tab.new", {});
};

// ⌘1 … ⌘9, counted in the shown space.
/** @param {{ n: number }} params */
export const showTabAt = ({ n }) => {
  const tab = getTabAt({ tabs: readSpaceTabs().tabs, n });
  if (tab) showTab({ id: tab.id });
};

// × on a tab: close it, show its neighbour, and offer Undo (desk.js closeTab: team tabs only). Its
// agents keep running, so nothing asks; holding the × ends them (io/rowActions.js endTab).
/** @param {{ id: string }} params */
export const closeTabWithUndo = ({ id }) => {
  const world = readWorld();
  const state = readTabs({ world });
  const next = closeTab({ ...state, id, spaceOf: readSpaceOf({ world }) });
  if (!next.closed) return;
  writeTabs(next);
  if (next.active === null) syncCanvas({ hasTab: false });
  // Only a new shown tab goes on the stage: closing another tab leaves the keyboard where it is.
  if (next.active !== state.active) stageTab(next.tabs.find((t) => t.id === next.active) ?? null);
  const { tab, index } = next.closed;
  if (tab.kind !== "team") return;
  const { title } = getTabInfo({ tab, members: world.members });
  showToast({ text: getClosedTabText(title), undo: { kind: "restoreTab", tab, index } });
};

// A confirmed Close (io/rowActions.js) ends `gone`: their tabs go before Herdr ends the panes
// (model/tabs.js dropEndedTabs). Ended later, the store kept the gone tab as shown (⌘W closed
// nothing) and Herdr moved the focus to a pane of its choice, which Desk followed to another tab.
/** @param {{ gone: string[] }} params */
export const dropEndedTabsNow = ({ gone }) => {
  const world = readWorld();
  const state = readTabs({ world });
  const next = dropEndedTabs({ ...state, gone, spaceOf: readSpaceOf({ world }) });
  const wasShown = state.tabs.find((t) => t.id === state.active) ?? null;
  const shown = next.tabs.find((t) => t.id === next.active) ?? null;
  writeTabs(next);
  if (next.active === null) syncCanvas();
  if (shown && (shown.id !== wasShown?.id || shown.focus !== wasShown?.focus)) stageTab(shown);
};

