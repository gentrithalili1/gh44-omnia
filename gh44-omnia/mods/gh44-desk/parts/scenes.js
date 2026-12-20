// Render-check scenes (tools/desk-shot.sh <scene>, 05 §4): each sets Desk's store and layout to a
// known state on the demo world. Later slices append their scenes. A scene ending in -light is the
// same scene; desk-shot.sh switches the scratch window to light first.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeTabWithUndo } from "../io/tabs.js";
import { NEW_WORK_SCENES } from "./newWorkScenes.js";
import { RIGHT_SCENES } from "./rightScenes.js";
import { SETTINGS_SCENES } from "./settingsScenes.js";
import { CANVAS_SCENES } from "./canvasScenes.js";
import { MENU_SCENES } from "./menuScenes.js";
import { CLEAN_SCENES } from "./cleanScenes.js";
import { TREE_SCENES } from "./treeScenes.js";
import { SEARCH_SCENES } from "./searchScenes.js";
import { VIEW_SCENES } from "./viewScenes.js";
import { DRAG_SCENES } from "./dragScenes.js";
import { VIEW_FAST_SCENES } from "./viewFastScenes.js";
import { PEEK_SCENES } from "./peekScenes.js";
import { DOCK_SCENES } from "./dockScenes.js";
import { closeOverlay } from "herdr";
import { readStore } from "../io/shared.js";
import { closePeek } from "../io/peek.js";

/** @typedef {{ run: (name: string, args?: Record<string, unknown>) => unknown, writeStore: (p: { name: string, value: unknown }) => void }} SceneTools */

// Slice 7.2: every scene starts from the same slate, so a shot never shows what an earlier scene
// left open (a dialog, a menu, a peek, a lens, a search). Overlays close; transient keys go back to
// their defaults, settings too (the astronauts scene turns the icons on). Scenes run only in
// desk-shot's scratch window. Tabs and folds stay.
const SCENE_OVERLAYS = ["nwOverlay", "settingsOverlay", "menuOverlay", "viewEditOverlay"];
const SCENE_RESETS = [
  "lens", "side", "search", "searchAsk", "sel", "quick", "namingView", "renaming", "drag", "hl", "reviewComposer",
  "toasts", "modes", "lastMode", "focusInput", "treeAsk", "treeReveal", "questionDemo", "sendDemo", "answerDemo", "menuDemo",
  "dropDemo", "viewsDemo", "reviewDemo", "diffDemo", "nwDemo", "seenDemo", "settings", "hoverDemo",
];

/** @param {{ writeStore: SceneTools["writeStore"] }} params */
export const resetScene = ({ writeStore }) => {
  closePeek();
  for (const name of SCENE_OVERLAYS) {
    const open = readStore(name);
    if (open) closeOverlay(String(open));
    writeStore({ name, value: null });
  }
  for (const name of SCENE_RESETS) writeStore({ name, value: getStoreDefault(name) });
};

// The default frame: sidebar open, Stage with Overview, the stage on its terminal.
/** @param {SceneTools} tools */
const frame = ({ run, writeStore }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: "overview" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
};

// Slice 1.2: Omnia redesign's 2 · clean-view on the stage, its team's tab open (demo world).
/** @param {SceneTools} tools */
const firstPath = (tools) => {
  frame(tools);
  const next = openTeam({ tabs: [], active: null, root: "t41", focus: "t43" });
  tools.writeStore({ name: "fold", value: getStoreDefault("fold") });
  tools.writeStore({ name: "tabs", value: next.tabs });
  tools.writeStore({ name: "active", value: next.active });
};

// Slice 1.3: the comp's three tabs (Omnia redesign shown, State tokens, learn tidy), Overview open.
/** @param {SceneTools} tools */
const tabs = (tools) => {
  frame(tools);
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  tools.writeStore({ name: "fold", value: getStoreDefault("fold") });
  tools.writeStore({ name: "tabs", value: state.tabs });
  tools.writeStore({ name: "active", value: "team:t41" });
  tools.writeStore({ name: "toasts", value: [] });
};

// Slice 1.3: no tab open, the canvas shows the empty desk.
/** @param {SceneTools} tools */
const emptyDesk = (tools) => {
  frame(tools);
  tools.writeStore({ name: "tabs", value: [] });
  tools.writeStore({ name: "active", value: null });
  tools.writeStore({ name: "toasts", value: [] });
};

// Slice 1.3: the three tabs, then × on State tokens: its toast with Undo shows.
/** @param {SceneTools} tools */
const toastUndo = (tools) => {
  tabs(tools);
  closeTabWithUndo({ id: "team:t51" });
};

// Slice 2.1: the comp's sidebar, Sections layout (r3-sectioned-view.png): the three tabs, Spaces folded.
/** @param {SceneTools} tools */
const sidebarSections = (tools) => {
  tabs(tools);
  tools.writeStore({ name: "side", value: "sections" });
  tools.writeStore({ name: "lens", value: "spaces" });
  // The comp's not-seen dots (model/demo.js DEMO_UNSEEN), whatever earlier scenes opened.
  tools.writeStore({ name: "seenDemo", value: null });
};

// Slice 2.1: the same with Spaces open (machines, space tiles, worktrees) and Recently closed open.
/** @param {SceneTools} tools */
const sidebarSpacesOpen = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "fold", value: {} });
};

// Slice 2.2: Agents · By status (⌥2): Needs you, Blocked, Done, not seen, Working, Idle, with the dots.
/** @param {SceneTools} tools */
const sidebarStatus = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "lens", value: "status" });
};

// Slice 2.3: the Merged layout (round 3 item 3): each space with its teams, then its terminals;
// herdr-mods folded as in the comp's default (desk.js S.fold).
/** @param {SceneTools} tools */
const sidebarMerged = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), "sp:mods": true } });
  tools.writeStore({ name: "side", value: "merged" });
};

// Slice 2.4: the sidebar collapsed to the 56px rail (⌘B): Expand, Search, New work, then a tile per
// space with its urgent state, Omnia redesign's space current. The comp's three tabs and dots.
/** @param {SceneTools} tools */
const rail = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "sidePx", value: 272 });
  tools.writeStore({ name: "collapsed", value: true });
  tools.run("layout.select", { stack: "side", child: "rail" });
  tools.run("layout.resize", { id: "side", px: 56 });
};

// Slice 3.1: Omnia redesign's team on the Stage layout, the lead on the stage, the right island
// open: its four children in a strip under the stage (the comp's default at 1440).
/** @param {SceneTools} tools */
const stageStrip = (tools) => {
  tabs(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs });
  tools.writeStore({ name: "active", value: "team:t41" });
};

// Slice 3.1: the same team with the right island closed: the tiles in a 272px column beside the stage.
/** @param {SceneTools} tools */
const stageColumn = (tools) => {
  stageStrip(tools);
  tools.writeStore({ name: "right", value: "closed" });
  tools.run("layout.hide", { id: "right" });
};

// Slice 3.1: a child on the stage ("child of Omnia redesign"), its lead first among the tiles.
/** @param {SceneTools} tools */
const stageChild = (tools) => {
  stageStrip(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t43" }).tabs });
};

// Slice 3.2: the same team in Grid, the right island open: 2 columns, every member an island, the
// lead's island with the focus line.
/** @param {SceneTools} tools */
const grid2 = (tools) => {
  stageStrip(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t41", layout: "grid" }).tabs });
};

// Slice 3.2: Grid with the right island closed: 3 columns.
/** @param {SceneTools} tools */
const grid3 = (tools) => {
  grid2(tools);
  tools.writeStore({ name: "right", value: "closed" });
  tools.run("layout.hide", { id: "right" });
};

// Slice 3.2: Focus, the stage alone (⤢ from Stage).
/** @param {SceneTools} tools */
const focusScene = (tools) => {
  stageStrip(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t41", layout: "focus" }).tabs });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const SCENES = {
  frame,
  "frame-light": frame,
  "first-path": firstPath,
  "first-path-light": firstPath,
  tabs,
  "tabs-light": tabs,
  "empty-desk": emptyDesk,
  "empty-desk-light": emptyDesk,
  "toast-undo": toastUndo,
  "toast-undo-light": toastUndo,
  "stage-strip": stageStrip,
  "stage-strip-light": stageStrip,
  "stage-column": stageColumn,
  "stage-column-light": stageColumn,
  "stage-child": stageChild,
  "stage-child-light": stageChild,
  "grid-2": grid2,
  "grid-2-light": grid2,
  "grid-3": grid3,
  "grid-3-light": grid3,
  focus: focusScene,
  "focus-light": focusScene,
  "sidebar-sections": sidebarSections,
  "sidebar-sections-light": sidebarSections,
  "sidebar-spaces-open": sidebarSpacesOpen,
  "sidebar-spaces-open-light": sidebarSpacesOpen,
  "sidebar-status": sidebarStatus,
  "sidebar-status-light": sidebarStatus,
  "sidebar-merged": sidebarMerged,
  "sidebar-merged-light": sidebarMerged,
  rail,
  "rail-light": rail,
  ...NEW_WORK_SCENES,
  ...RIGHT_SCENES,
  ...SETTINGS_SCENES,
  ...CANVAS_SCENES,
  ...MENU_SCENES,
  ...CLEAN_SCENES,
  ...TREE_SCENES,
  ...SEARCH_SCENES,
  ...VIEW_SCENES,
  ...DRAG_SCENES,
  ...VIEW_FAST_SCENES,
  ...PEEK_SCENES,
  ...DOCK_SCENES,
};
