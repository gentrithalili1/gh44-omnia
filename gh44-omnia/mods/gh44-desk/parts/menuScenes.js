// Render-check scenes of the sidebar's menus and rename (slice 2.5), spread into parts/scenes.js.
// All on the demo world: the comp's three tabs with Omnia redesign shown and the Sections sidebar,
// then a menu under a row's ⋯, a rename field, or what a pick left (its toast, Recently closed).
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { openRowMenu, closeRowMenu, startRename, queueRowAction } from "../io/rowActions.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// Where each scene's menu opens, in window px of the scratch window (1280 × 820 at zoom 0.8889):
// 4px under the ⋯ of the row it belongs to (desk.js showMenu), read off the sidebar-sections shot.
const SPOT = {
  audit: { x: 218, y: 243 },
  lead: { x: 218, y: 219 },
  omnia: { x: 218, y: 193 },
};

// The comp's tabs, Sections By space, the comp's dots, no menu, no rename, the demo world untouched.
/** @param {SceneTools} tools */
const base = ({ run, writeStore }) => {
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
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
};

// ⋯ on 1 · audit (a done child): Open, Rename F2, Pin, Copy session id, Stop off, Close.
/** @param {SceneTools} tools */
const menuRow = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "agent:t42", spot: SPOT.audit });
};

// ⋯ on Omnia redesign (a lead): New child of Omnia redesign…, Close the team.
/** @param {SceneTools} tools */
const menuLead = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "agent:t41", spot: SPOT.lead });
};

// ⋯ on the gh44-omnia group: Close done (1), Mark all seen, New work in gh44-omnia….
/** @param {SceneTools} tools */
const menuGroup = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "space:omnia", spot: SPOT.omnia });
};

// Rename on 1 · audit: the row is a field with the name selected.
/** @param {SceneTools} tools */
const rename = (tools) => {
  base(tools);
  startRename("t42");
};

// Close on address-review #171: gone from the tree, first in Recently closed, the toast with Undo.
/** @param {SceneTools} tools */
const closed = (tools) => {
  base(tools);
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), closed: false } });
  queueRowAction({ kind: "close", ids: ["t62"] });
};

// Rename done: audit is 1 · audit-2 and the toast offers Undo.
/** @param {SceneTools} tools */
const renamed = (tools) => {
  base(tools);
  queueRowAction({ kind: "renameTo", id: "t42", name: "audit-2" });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const MENU_SCENES = {
  "menu-row": menuRow,
  "menu-row-light": menuRow,
  "menu-lead": menuLead,
  "menu-lead-light": menuLead,
  "menu-group": menuGroup,
  "menu-group-light": menuGroup,
  rename,
  "rename-light": rename,
  "menu-closed": closed,
  "menu-renamed": renamed,
};
