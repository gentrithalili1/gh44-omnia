// Render-check scenes of drag and drop (slice 2.9), spread into parts/scenes.js. All on the demo
// world: the comp's three tabs with Omnia redesign shown and the Sections sidebar. A drag is held
// mid-way by the scene (omnia.desk.drag with isScene: the row it is over and the pointer in the
// list's layout px), since a locked screen takes no pointer; the sidebar and the tab row draw it as
// a real drag. drag-moved runs a real demo drop (io/drop.js) and shows its toast.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu } from "../io/rowActions.js";
import { writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";
import { NO_SEARCH } from "../model/search.js";
import { runDrop } from "../io/drop.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools} tools @param {{ lens?: string, drag?: Record<string, unknown> | null }} [opts] */
const base = ({ run, writeStore }, { lens = "spaces", drag = null } = {}) => {
  closeRowMenu();
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: "overview" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "side", value: "sections" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
  writeStore({ name: "search", value: NO_SEARCH });
  writeStore({ name: "searchAsk", value: null });
  writeSelection(NO_SELECTION);
  writeStore({ name: "viewsDemo", value: { views: null, member: {} } });
  writeStore({ name: "dropDemo", value: getStoreDefault("dropDemo") });
  writeStore({ name: "lens", value: lens });
  writeStore({ name: "drag", value: drag ? { kind: "agent", isScene: true, at: Date.now(), ...drag } : null });
};

// fix new-agent focus dragged onto Omnia redesign: its row dims, the lead's row is ringed, the hint
// says "Move under Omnia redesign".
/** @param {SceneTools} tools */
const dragReparent = (tools) => base(tools, { drag: { id: "t46", over: "ag-t41", x: 120, y: 112 } });

// The same agent over a child: no ring, the hint in fg-subtle says why.
/** @param {SceneTools} tools */
const dragRefused = (tools) => base(tools, { drag: { id: "t46", over: "ag-t43", x: 120, y: 168 } });

// 2 · clean-view onto its space's header: "Take out of Omnia redesign's team".
/** @param {SceneTools} tools */
const dragDetach = (tools) => base(tools, { drag: { id: "t43", over: "as-omnia", x: 120, y: 84 } });

// The comp's This week: pane header context (in Chores) onto Omnia v2, "File under Omnia v2".
/** @param {SceneTools} tools */
const dragSection = (tools) => base(tools, { lens: "week", drag: { id: "t71", over: "sc-s-omnia", x: 120, y: 84 } });

// fix new-agent focus over the tab row: the tabs are ringed, the hint says "Open fix new-agent focus's team in a tab".
/** @param {SceneTools} tools */
const dragTabrow = (tools) => base(tools, { drag: { id: "t46", over: null, x: 300, y: 0, isOverTabs: true, width: 1168 } });

// learn tidy's tab dragged onto Omnia redesign's: it dims, the 2px line shows before Omnia redesign.
/** @param {SceneTools} tools */
const dragTab = (tools) => base(tools, { drag: { id: "", tabId: "team:t61", before: "team:t41" } });

// The drop of drag-reparent ran: fix new-agent focus is 5 · under Omnia redesign, the toast has Undo.
/** @param {SceneTools} tools */
const dragMoved = (tools) => {
  base(tools);
  void runDrop({ action: { kind: "reparent", id: "t46", to: "t41" } });
};

export const DRAG_SCENES = {
  "drag-reparent": dragReparent,
  "drag-reparent-light": dragReparent,
  "drag-refused": dragRefused,
  "drag-detach": dragDetach,
  "drag-section": dragSection,
  "drag-tabrow": dragTabrow,
  "drag-tab": dragTab,
  "drag-moved": dragMoved,
};
