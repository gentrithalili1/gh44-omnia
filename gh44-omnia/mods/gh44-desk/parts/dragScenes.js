// Render-check scenes of drag and drop (slice 2.9), spread into parts/scenes.js. All on the demo
// world: the comp's three tabs with Omnia redesign shown and the Sections sidebar. A drag is held
// mid-way by the scene (omnia.desk.drag with isScene: the row it is over and the pointer in the
// list's layout px), since a locked screen takes no pointer; the sidebar and the tab row draw it as
// a real drag. drag-moved runs a real demo drop (io/drop.js) and shows its toast.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { FOLD } from "../model/sidebar.js";
import { closeRowMenu } from "../io/rowActions.js";
import { writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";
import { NO_SEARCH } from "../model/search.js";
import { runDrop } from "../io/drop.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools} tools @param {{ lens?: string, side?: string, drag?: Record<string, unknown> | null }} [opts] */
const base = ({ run, writeStore }, { lens = "spaces", side = "sections", drag = null } = {}) => {
  closeRowMenu();
  writeStore({ name: "collapsed", value: false });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.select", { stack: "stage-body", child: "term" });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "side", value: side });
  writeStore({ name: "spaceOrderDemo", value: {} });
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

// Round 7 item 4: 2 · clean-view onto fix new-agent focus: no ring, the hint in fg-subtle says
// "Stays under Omnia redesign" (a sub agent moves only with its lead, as in gh44-omnia).
/** @param {SceneTools} tools */
const dragRefused = (tools) => base(tools, { drag: { id: "t43", over: "ag-t46", x: 120, y: 280 } });

// The comp's This week: pane header context (in Chores) onto Omnia v2, "File under Omnia v2".
/** @param {SceneTools} tools */
const dragSection = (tools) => base(tools, { lens: "week", drag: { id: "t71", over: "sc-s-omnia", x: 120, y: 84 } });

// fix new-agent focus over the tab row: the tabs are ringed, the hint says "Open fix new-agent focus's team in a tab".
/** @param {SceneTools} tools */
const dragTabrow = (tools) => base(tools, { drag: { id: "t46", over: null, x: 300, y: 0, isOverTabs: true, width: 1168 } });

// Round 8 item 8: learn tidy over the top half of its sibling's row (both top agents of brain):
// the 2px line on that row's top edge, "Move here", no ring.
/** @param {SceneTools} tools */
const dragReorder = (tools) => base(tools, { drag: { id: "t62", over: "ag-t61", x: 120, y: 300, spotY: 10, spotH: 32 } });

// Round 8 item 8: the Spaces row gh44-brain dragged over the top half of gh44-omnia: the line on
// its top edge, "Move here".
/** @param {SceneTools} tools */
const dragSpace = (tools) => {
  base(tools, { drag: { id: "brain", source: "space", over: "sp-omnia", x: 120, y: 60, spotY: 6, spotH: 28 } });
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), [FOLD.spaces]: false } });
};

// Merged: the space gh44-brain over an agent of gh44-omnia: the line under all gh44-omnia holds, no ring.
/** @param {SceneTools} tools */
const dragSpaceGroup = (tools) => base(tools, { side: "merged", drag: { id: "brain", source: "space", over: "ag-t46", x: 120, y: 200, spotY: 20, spotH: 32 } });

// Merged: the terminal theme-watch over the top half of State tokens, a lead: the line on its top edge.
/** @param {SceneTools} tools */
const dragMixed = (tools) => base(tools, { side: "merged", drag: { id: "t81", source: "terminal", over: "ag-t51", x: 120, y: 330, spotY: 10, spotH: 32 } });

// The comp's This week: fix new-agent focus over the top edge of Omnia redesign, in one section.
/** @param {SceneTools} tools */
const dragInView = (tools) => base(tools, { lens: "week", drag: { id: "t46", over: "ag-t41", x: 120, y: 112, spotY: 4, spotH: 32 } });

// Two selected teams of the comp's This week, learn tidy and pane header context, onto Omnia v2: both
// rows dim, the hint says "File 2 under Omnia v2".
/** @param {SceneTools} tools */
const dragMany = (tools) => {
  base(tools, { lens: "week", drag: { id: "t71", ids: ["t61", "t71"], over: "sc-s-omnia", x: 120, y: 84 } });
  writeSelection({ ids: ["t61", "t71"], anchor: "t61" });
};

// Merged: fix new-agent focus and the terminal omnia-decision, selected, above Omnia redesign: "Move 2 here".
/** @param {SceneTools} tools */
const dragManyMixed = (tools) => {
  base(tools, { side: "merged", drag: { id: "t46", ids: ["t46", "t80"], over: "ag-t41", x: 120, y: 112, spotY: 4, spotH: 32 } });
  writeSelection({ ids: ["t46", "t80"], anchor: "t46" });
};

// The comp's This week: the section Theme over the top half of Omnia v2's head: the line above it.
/** @param {SceneTools} tools */
const dragViewSection = (tools) => base(tools, { lens: "week", drag: { id: "s-theme", source: "section", over: "sc-s-omnia", x: 120, y: 84, spotY: 6, spotH: 28 } });

// Theme dropped there: it shows first, with its toast.
/** @param {SceneTools} tools */
const dragViewSectionMoved = (tools) => {
  base(tools, { lens: "week" });
  void runDrop({ action: { kind: "sectionMove", id: "s-theme", viewId: "week", to: 0 } });
};

// Merged: the terminal omnia-decision dropped above its space's agents, with its toast.
/** @param {SceneTools} tools */
const dragMixedMoved = (tools) => {
  base(tools, { side: "merged" });
  void runDrop({ action: { kind: "spaceOrder", name: "omnia-decision", space: "omnia", order: ["term-t80", "ag-t41", "ag-t46"] } });
};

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
  "drag-section": dragSection,
  "drag-tabrow": dragTabrow,
  "drag-tab": dragTab,
  "drag-moved": dragMoved,
  "drag-reorder": dragReorder,
  "drag-space": dragSpace,
  "drag-space-group": dragSpaceGroup,
  "drag-mixed": dragMixed,
  "drag-in-view": dragInView,
  "drag-many": dragMany,
  "drag-many-mixed": dragManyMixed,
  "drag-view-section": dragViewSection,
  "drag-view-section-moved": dragViewSectionMoved,
  "drag-mixed-moved": dragMixedMoved,
};
