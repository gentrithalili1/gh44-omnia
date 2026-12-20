// Render-check scenes of the keyboard tree and multi-select (slice 2.6), spread into parts/scenes.js.
// All on the demo world: the comp's three tabs with Omnia redesign shown and the Sections sidebar,
// then the keyboard on a row (its ring), a selection with its bar, or ⇧F10's menu under a row.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu } from "../io/rowActions.js";
import { askTreeFocus, writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools} tools @param {{ side?: string }} [opts] */
const base = ({ run, writeStore }, { side = "sections" } = {}) => {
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
  writeStore({ name: "side", value: side });
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
  writeSelection(NO_SELECTION);
};

// The keyboard on 2 · clean-view: the 2px lavender ring inside the row.
/** @param {SceneTools} tools */
const treeFocus = (tools) => {
  base(tools);
  askTreeFocus({ key: "ag-t43" });
};

// The keyboard on the gh44-theme group head (a head takes the ring too).
/** @param {SceneTools} tools */
const treeFocusHead = (tools) => {
  base(tools);
  askTreeFocus({ key: "as-theme" });
};

// Three agents of Omnia redesign selected (⌘-click audit, ⇧-click task-doc) and the bar.
/** @param {SceneTools} tools */
const multiSelect = (tools) => {
  base(tools);
  writeSelection({ ids: ["t42", "t43", "t44"], anchor: "t42" });
};

// Merged: the bar has no Move.
/** @param {SceneTools} tools */
const multiSelectMerged = (tools) => {
  base(tools, { side: "merged" });
  writeSelection({ ids: ["t52", "t53"], anchor: "t52" });
};

// ⇧F10 on 1 · audit: its row menu opens under the row, left edges lined up.
/** @param {SceneTools} tools */
const treeMenu = (tools) => {
  base(tools);
  askTreeFocus({ key: "ag-t42", isMenu: true });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const TREE_SCENES = {
  "tree-focus": treeFocus,
  "tree-focus-light": treeFocus,
  "tree-focus-head": treeFocusHead,
  "multi-select": multiSelect,
  "multi-select-light": multiSelect,
  "multi-select-merged": multiSelectMerged,
  "tree-menu": treeMenu,
};
