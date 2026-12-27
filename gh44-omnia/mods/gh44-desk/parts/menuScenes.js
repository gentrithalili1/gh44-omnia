// Render-check scenes of the sidebar's menus and rename (slice 2.5), spread into parts/scenes.js.
// All on the demo world: the comp's three tabs with Omnia redesign shown and the Sections sidebar,
// then a row's right-click menu (round 6 item 6: no ⋯ on any row), a rename field, or what a pick
// left (its toast, Recently closed).
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { openRowMenu, closeRowMenu, startRename, queueRowAction } from "../io/rowActions.js";
import { openNewPicker } from "../io/newPicker.js";
import { loadNwSources, toggleFolder } from "../io/newWork.js";
import { getDemoSidebar } from "../model/demo.js";
import { getSpaceFacts } from "../model/menus.js";
import { FOLD, getCheckoutMenuKey, getCheckoutSpaceId } from "../model/sidebar.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// Where each scene's right-click lands, in window px of the scratch window (1280 × 820 at zoom
// 0.8889): on the row's name, read off the sidebar-sections shot.
const SPOT = {
  audit: { x: 120, y: 232 },
  lead: { x: 120, y: 208 },
  omnia: { x: 120, y: 182 },
  space: { x: 110, y: 120 },
  term: { x: 120, y: 704 },
  machine: { x: 100, y: 66 },
  closed: { x: 120, y: 620 },
  new: { x: 210, y: 68 },
};

// The comp's tabs, Sections By space, the comp's dots, no menu, no rename, the demo world untouched.
/** @param {SceneTools} tools */
const base = ({ run, writeStore }) => {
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
  writeStore({ name: "side", value: "sections" });
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
  writeStore({ name: "hoverDemo", value: null });
  writeStore({ name: "closedHidden", value: [] });
};

// Right-click on 1 · audit (a done child): Open, Rename… F2, Pin to the top, Copy session id, Stop off, Close.
/** @param {SceneTools} tools */
const menuRow = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "agent:t42", spot: SPOT.audit });
};

// Right-click on Omnia redesign (a lead): New agent… first, Quick view, Close the team.
/** @param {SceneTools} tools */
const menuLead = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "agent:t41", spot: SPOT.lead });
};

// The demo's git for a space: the comp's spaces are each their repo's main checkout.
/** @param {string} space */
const factsOf = (space) => getSpaceFacts(getDemoSidebar().git[space]);

// Right-click on the gh44-omnia group in Agents: the space menu (New agent…, New tab, the worktree
// items, Rename…, Quick view, Close done (1), Close space).
/** @param {SceneTools} tools */
const menuGroup = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "space:omnia", spot: SPOT.omnia, facts: factsOf("omnia") });
};

// Right-click on the gh44-omnia row in Spaces: the same space menu.
/** @param {SceneTools} tools */
const menuSpace = (tools) => {
  base(tools);
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), [FOLD.spaces]: false } });
  tools.writeStore({ name: "hoverDemo", value: "sp-omnia" });
  openRowMenu({ menuKey: "space:omnia", spot: SPOT.space, facts: factsOf("omnia") });
};

// Right-click on a main checkout with no space of its own: New agent…, New tab, the worktree items,
// Close done (1). The gh44-omnia space stands for its first worktree's.
/** @param {SceneTools} tools */
const menuCheckout = (tools) => {
  base(tools);
  const space = getCheckoutSpaceId({ machine: "local", folder: "/c/gh44-omnia" });
  openRowMenu({ menuKey: getCheckoutMenuKey({ space, kids: ["omnia"] }), spot: SPOT.omnia });
};

// Close the team on Omnia redesign: the close dialog.
/** @param {SceneTools} tools */
const closeAsk = (tools) => {
  base(tools);
  queueRowAction({ kind: "close", ids: ["t41"] });
};

// Close space on gh44-omnia: the same dialog, naming what runs in it.
/** @param {SceneTools} tools */
const closeAskSpace = (tools) => {
  base(tools);
  queueRowAction({ kind: "closeSpace", space: "omnia" });
};

// Right-click on omnia-decision under Terminals: Open, Rename…, Open localhost:4444, Restart, Stop, Close.
/** @param {SceneTools} tools */
const menuTerm = (tools) => {
  base(tools);
  openRowMenu({ menuKey: "term:t80", spot: SPOT.term, ports: [4444] });
};

// The New picker under the New button: at rest, with the join folder folded, and with words typed.
/** @param {SceneTools} tools */
const newPicker = (tools) => {
  base(tools);
  openNewPicker({ spot: SPOT.new });
};
/** @param {SceneTools} tools */
const newPickerFolded = (tools) => {
  base(tools);
  void loadNwSources().then(async (sources) => {
    if (!sources.collapsed.includes("join")) await toggleFolder({ folder: "join" });
    openNewPicker({ spot: SPOT.new });
  });
};
/** @param {SceneTools} tools */
const newPickerSearch = (tools) => {
  base(tools);
  openNewPicker({ spot: SPOT.new, query: "front" });
};
/** Tab on gateway: the picker closes and New work opens with gateway picked. @param {SceneTools} tools */
const newPickerTask = (tools) => {
  base(tools);
  openNewPicker({ spot: SPOT.new, query: "gateway", press: "tab" });
};

// Right-click on This computer in Spaces: New space, New agent…, Rename…, Collapse all (two machines).
/** @param {SceneTools} tools */
const menuMachine = (tools) => {
  base(tools);
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), [FOLD.spaces]: false } });
  tools.writeStore({ name: "hoverDemo", value: "mc-local" });
  openRowMenu({ menuKey: "machine:local", spot: SPOT.machine });
};

// Recently closed lives in the search: its filter (`is:closed`) shows the closed rows.
/** @param {SceneTools} tools */
const showClosed = (tools) => tools.writeStore({ name: "search", value: { query: "", tokens: [{ field: "status", op: "is", value: "closed" }] } });

// Right-click on a Recently closed row: Reopen, Copy session id (off: demo rows have none), Remove from list.
/** @param {SceneTools} tools */
const menuClosedRow = (tools) => {
  base(tools);
  showClosed(tools);
  tools.writeStore({ name: "hoverDemo", value: "cl-t39" });
  openRowMenu({ menuKey: "closed:t39", spot: SPOT.closed, closed: getDemoSidebar().closed.find((c) => c.id === "t39") ?? null });
};

// The pointer on Omnia redesign: the row lights, no ⋯; its tail keeps its place.
/** @param {SceneTools} tools */
const rowHover = (tools) => {
  base(tools);
  tools.writeStore({ name: "hoverDemo", value: "ag-t41" });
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
  showClosed(tools);
  queueRowAction({ kind: "close", ids: ["t62"], isConfirmed: true });
};

// Round 9: Close on the State tokens lead: the search's Recently closed filter shows it with its
// team nested under it on tree lines, each row with its restore icon.
/** @param {SceneTools} tools */
const closedTeam = (tools) => {
  base(tools);
  showClosed(tools);
  queueRowAction({ kind: "close", ids: ["t51"], isConfirmed: true });
};

// Rename done: audit is 1 · audit-2 and the toast offers Undo.
/** @param {SceneTools} tools */
const renamed = (tools) => {
  base(tools);
  queueRowAction({ kind: "renameTo", id: "t42", name: "audit-2" });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const MENU_SCENES = {
  "new-picker": newPicker,
  "new-picker-light": newPicker,
  "new-picker-folded": newPickerFolded,
  "new-picker-task": newPickerTask,
  "new-picker-search": newPickerSearch,
  "closed-team": closedTeam,
  "closed-team-light": closedTeam,
  "menu-row": menuRow,
  "menu-row-light": menuRow,
  "menu-lead": menuLead,
  "menu-lead-light": menuLead,
  "menu-group": menuGroup,
  "menu-group-light": menuGroup,
  "menu-space": menuSpace,
  "menu-space-light": menuSpace,
  "menu-checkout": menuCheckout,
  "close-ask": closeAsk,
  "close-ask-light": closeAsk,
  "close-ask-space": closeAskSpace,
  "menu-term": menuTerm,
  "menu-machine": menuMachine,
  "menu-closed-row": menuClosedRow,
  "row-hover": rowHover,
  rename,
  "rename-light": rename,
  "menu-closed": closed,
  "menu-renamed": renamed,
};
