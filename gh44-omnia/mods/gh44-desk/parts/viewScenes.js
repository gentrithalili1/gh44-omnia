// Render-check scenes of custom views (slice 2.8), spread into parts/scenes.js. All on the demo
// world: the comp's three tabs with Omnia redesign shown and the Sections sidebar, then the comp's
// "This week" view, the view menu on the Agents header, a section's menu, or the view editor.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu, openRowMenu } from "../io/rowActions.js";
import { writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";
import { NO_SEARCH } from "../model/search.js";
import { openViewEditor, closeViewEditor } from "../io/views.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// Where the menus open, in window px of the scratch window (1280 × 820 at zoom 0.8889): under the
// Agents header's view button, right edges lined up (desk.js openMenu at #viewBtn), and under
// Omnia v2's ⋯ in This week.
const LENS_SPOT = { x: 210, y: 166 };
const SECTION_SPOT = { x: 205, y: 194 };

/** @param {SceneTools} tools @param {{ lens?: string, member?: Record<string, Record<string, string>> }} [opts] */
const base = ({ run, writeStore }, { lens = "week", member = {} } = {}) => {
  closeRowMenu();
  closeViewEditor();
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
  // The comp's views and sections, plus what the scene files.
  writeStore({ name: "viewsDemo", value: { views: null, member } });
  writeStore({ name: "lens", value: lens });
};

// The comp's This week: Omnia v2 (Reviews in it), Theme filling itself by its rule, Chores.
/** @param {SceneTools} tools */
const viewWeek = (tools) => base(tools);

// One team in no section: Unsorted under the sections.
/** @param {SceneTools} tools */
const viewUnsorted = (tools) => base(tools, { member: { week: { t71: "", t61: "" } } });

// The view menu: By space, By status, This week ⌥3 checked, New view…, Edit “This week”…
/** @param {SceneTools} tools */
const lensMenu = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "lens:", spot: LENS_SPOT });
};

// Omnia v2's menu: the group items, then Add a rule…, Edit view…
/** @param {SceneTools} tools */
const sectionMenu = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "section:week/s-omnia", spot: SECTION_SPOT });
};

// The editor on This week: its four sections, Theme's rule chip, Delete view, Save.
/** @param {SceneTools} tools */
const viewEditor = (tools) => {
  base(tools);
  openViewEditor({ viewId: "week" });
};

// New view: no name, one empty section, Create view.
/** @param {SceneTools} tools */
const viewEditorNew = (tools) => {
  base(tools);
  openViewEditor({ viewId: null });
};

// Chores' Name contains…: the editor with a new name rule on Chores, its field taking the keyboard.
/** @param {SceneTools} tools */
const viewEditorNameRule = (tools) => {
  base(tools);
  openViewEditor({ viewId: "week", nameRuleFor: "s-chores" });
};

// Round 4 items 6 and 7 (r4-icons-off.png, r4-sidebar-broken.png): pane header context and Omnia
// redesign pinned, the pointer on the long-named pinned row (the name cut inside the row's fill;
// round 6 item 6 took its ⋯ away), Chores emptied (one quiet "Drag agents here." line), counts only on folded groups.
/** @param {SceneTools} tools */
const sidebarRound4 = (tools) => {
  base(tools, { member: { week: { t61: "s-omnia", t71: "s-omnia" } } });
  tools.writeStore({ name: "menuDemo", value: { pinned: { t71: true, t41: true } } });
  tools.writeStore({ name: "hoverDemo", value: "pin-t71" });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const VIEW_SCENES = {
  "sidebar-r4": sidebarRound4,
  "sidebar-r4-light": sidebarRound4,
  "view-week": viewWeek,
  "view-week-light": viewWeek,
  "view-unsorted": viewUnsorted,
  "lens-menu": lensMenu,
  "lens-menu-light": lensMenu,
  "section-menu": sectionMenu,
  "view-editor": viewEditor,
  "view-editor-light": viewEditor,
  "view-editor-new": viewEditorNew,
  "view-editor-name-rule": viewEditorNameRule,
};
