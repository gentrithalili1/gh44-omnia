// Render-check scenes (tools/desk-shot.sh <scene>, 05 §4): each sets Desk's store and layout to a
// known state on the demo world. Later slices append their scenes. A scene ending in -light is the
// same scene; desk-shot.sh switches the scratch window to light first.
import { SIDE_PX } from "../model/sidebar.js";
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeTabWithUndo } from "../io/tabs.js";
import { NEW_WORK_SCENES } from "./newWorkScenes.js";
import { SETTINGS_SCENES } from "./settingsScenes.js";
import { CANVAS_SCENES } from "./canvasScenes.js";
import { MENU_SCENES } from "./menuScenes.js";
import { TREE_SCENES } from "./treeScenes.js";
import { SEARCH_SCENES } from "./searchScenes.js";
import { VIEW_SCENES } from "./viewScenes.js";
import { DRAG_SCENES } from "./dragScenes.js";
import { VIEW_FAST_SCENES } from "./viewFastScenes.js";
import { DOCK_SCENES } from "./dockScenes.js";
import { WORKTREE_SCENES } from "./worktreeScenes.js";
import { getGithubScenes, setGithubScene } from "./githubScenes.js";
import { closeOverlay } from "herdr";
import { readStore } from "../io/shared.js";
import { openPeek, closePeek } from "../io/railPeek.js";

/** @typedef {{ run: (name: string, args?: Record<string, unknown>) => unknown, writeStore: (p: { name: string, value: unknown }) => void }} SceneTools */

// Slice 7.2: every scene starts from the same slate, so a shot never shows what an earlier scene
// left open (a dialog, a menu, a lens, a search). Overlays close; transient keys go back to
// their defaults, settings too (the astronauts scene turns the icons on). Scenes run only in
// desk-shot's scratch window. Tabs and folds stay.
const SCENE_OVERLAYS = ["nwOverlay", "settingsOverlay", "menuOverlay", "closeAskOverlay", "viewEditOverlay", "worktreesOverlay", "githubDetailsOverlay"];
const SCENE_RESETS = [
  "lens", "side", "search", "searchAsk", "sel", "quick", "namingView", "renaming", "drag",
  "toasts", "treeAsk", "treeReveal", "answerDemo", "menuDemo",
  "dropDemo", "viewsDemo", "nwDemo", "seenDemo", "settings", "hoverDemo", "sectionH", "panel", "panelCounts", "githubSkillsDemo",
];

/** @param {{ writeStore: SceneTools["writeStore"] }} params */
export const resetScene = ({ writeStore }) => {
  closePeek();
  setGithubScene(null);
  for (const name of SCENE_OVERLAYS) {
    const open = readStore(name);
    if (open) closeOverlay(String(open));
    writeStore({ name, value: null });
  }
  for (const name of SCENE_RESETS) writeStore({ name, value: getStoreDefault(name) });
};

// The default frame: sidebar open, the stage on its terminal.
/** @param {SceneTools} tools */
const frame = ({ run, writeStore }) => {
  writeStore({ name: "collapsed", value: false });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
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

// Slice 1.3: the comp's three tabs (Omnia redesign shown, State tokens, learn tidy).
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
  // The comp's done agents (model/demo.js DEMO_UNSEEN), whatever earlier scenes opened.
  tools.writeStore({ name: "seenDemo", value: null });
};

// Slice 2.1: the same with Spaces open (machines, space tiles, worktrees) and Recently closed open.
/** @param {SceneTools} tools */
const sidebarSpacesOpen = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "fold", value: {} });
};

// Slice 2.2: Agents · By status (⌥2): Needs you, Blocked, Working, Idle, Done.
/** @param {SceneTools} tools */
const sidebarStatus = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "lens", value: "status" });
};

// A lead's count (parts/sidebar.js teamCount) By leader: one folded, one open, in a set of agent icons. hover: the row the pointer is on.
/** @param {string} icons @param {string | null} [hover] @returns {(tools: SceneTools) => void} */
const teamCountOn = (icons, hover = null) => (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "settings", value: { ...getStoreDefault("settings"), icons } });
  tools.writeStore({ name: "lens", value: "lead" });
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), "ld:t41": true } });
  tools.writeStore({ name: "hoverDemo", value: hover });
};

// Slice 2.3: the Merged layout (round 3 item 3): each space with its teams, then its terminals;
// herdr-mods folded as in the comp's default (desk.js S.fold).
/** @param {SceneTools} tools */
const sidebarMerged = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), "sp:mods": true } });
  tools.writeStore({ name: "side", value: "merged" });
};

// The sidebar collapsed to the rail (⌘B): Expand, New work, Search, the view button, then a cell per
// group of the view, the shown team's current. The comp's three tabs and dots.
/** @param {SceneTools} tools */
const rail = (tools) => {
  sidebarSections(tools);
  tools.writeStore({ name: "sidePx", value: 272 });
  tools.writeStore({ name: "collapsed", value: true });
  tools.run("layout.select", { stack: "side", child: "rail" });
  tools.run("layout.resize", { id: "side", px: SIDE_PX.rail });
};

// The rail on another view.
/** @param {string} lens @returns {(tools: SceneTools) => void} */
const railOn = (lens) => (tools) => {
  rail(tools);
  tools.writeStore({ name: "lens", value: lens });
};

// A cell's peek, kept open with no pointer on it. top: about where its cell is.
/** @param {{ lens: string, key: string, top: number }} params @returns {(tools: SceneTools) => void} */
const railPeek = ({ lens, key, top }) => (tools) => {
  railOn(lens)(tools);
  openPeek({ key, cellTop: top, viewportH: 900, zoom: 1, isHeld: true });
};

// Slice 3.1: Omnia redesign's team on the Stage layout, the lead on the stage, its four children
// in a row under it.
/** @param {SceneTools} tools */
const stageStrip = (tools) => {
  tabs(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs });
  tools.writeStore({ name: "active", value: "team:t41" });
};

// Slice 3.1: a child on the stage ("child of Omnia redesign"), its lead first among the tiles.
/** @param {SceneTools} tools */
const stageChild = (tools) => {
  stageStrip(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t43" }).tabs });
};

// Slice 3.2: Focus, the stage alone (⤢ from Stage).
/** @param {SceneTools} tools */
const focusScene = (tools) => {
  stageStrip(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs });
};

// The right panel: its GitHub icon with a count, closed; and open on GitHub.
/** @param {SceneTools} tools */
const panelClosed = (tools) => {
  tabs(tools);
  tools.writeStore({ name: "panelCounts", value: { github: 7 } });
};
/** @param {SceneTools} tools */
const panelOpen = (tools) => {
  panelClosed(tools);
  tools.writeStore({ name: "panel", value: "github" });
};
// The panel's one switch off: no icon, no line, no panel, though the store still names it.
/** @param {SceneTools} tools */
const panelOff = (tools) => {
  panelOpen(tools);
  tools.writeStore({ name: "settings", value: { ...getStoreDefault("settings"), "panel:github": false } });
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
  "stage-child": stageChild,
  "stage-child-light": stageChild,
  focus: focusScene,
  "focus-light": focusScene,
  "sidebar-sections": sidebarSections,
  "sidebar-sections-light": sidebarSections,
  "sidebar-spaces-open": sidebarSpacesOpen,
  "sidebar-spaces-open-light": sidebarSpacesOpen,
  "sidebar-status": sidebarStatus,
  "sidebar-status-light": sidebarStatus,
  "team-count": teamCountOn("logos"),
  "team-count-light": teamCountOn("logos"),
  "team-count-hover": teamCountOn("logos", "ld-t41"),
  "team-count-rings": teamCountOn("glyphs"),
  "sidebar-merged": sidebarMerged,
  "sidebar-merged-light": sidebarMerged,
  rail,
  "rail-light": rail,
  "rail-status": railOn("status"),
  "rail-lead": railOn("lead"),
  "rail-view": railOn("week"),
  "rail-peek": railPeek({ lens: "spaces", key: "space:omnia", top: 200 }),
  "rail-peek-light": railPeek({ lens: "spaces", key: "space:omnia", top: 200 }),
  "rail-peek-status": railPeek({ lens: "status", key: "status:needs", top: 200 }),
  "rail-peek-lead": railPeek({ lens: "lead", key: "lead:t41", top: 200 }),
  "panel-open": panelOpen,
  "panel-open-light": panelOpen,
  "panel-closed": panelClosed,
  "panel-closed-light": panelClosed,
  "panel-off": panelOff,
  ...NEW_WORK_SCENES,
  ...SETTINGS_SCENES,
  ...CANVAS_SCENES,
  ...MENU_SCENES,
  ...TREE_SCENES,
  ...SEARCH_SCENES,
  ...VIEW_SCENES,
  ...DRAG_SCENES,
  ...VIEW_FAST_SCENES,
  ...DOCK_SCENES,
  ...WORKTREE_SCENES,
  ...getGithubScenes(tabs),
};
