// Omnia terminals: the sidebar's third list, under Agents. Every open terminal that is not an agent,
// in any space or machine: running a program in front of its shell (a dev server, docker, a
// watcher), with the TCP ports it listens on, or idle at its prompt (running.js). Click a row to go
// to its tab, a port to open it in the browser; right-click to rename or close it and, while it
// runs, Stop (ctrl+c, the program ends, its shell stays). No hover buttons, as in Spaces and Agents.
// Ports come from `ps` and `lsof` on this computer, so rows on another machine show none.
// The view menu beside "Terminals" groups them By space (a worktree space under its main
// checkout's), By status (Running, Idle; rows name their space) or By machine (groupTerminals.js),
// with the agents list's headers and guide lines. A header's click folds its group, and the view
// menu's Collapse all folds them all (Expand all opens them); folds stay.
// In By space and By machine, drag a terminal between two of its space's terminals to put it there
// (an omnia.rank label on the terminal, groupTerminals.js); it can't leave its space.
// The + beside the view button opens Run script: the package.json scripts of the shown space's project (the
// focused folder's package and the ones above it, scripts.js), recent first; a click runs one in a
// new tab of that space named after it, or goes to its terminal while it runs.
// The header's chevron folds the list down to its header (the block's own size in the layout).
// One mod, five copies: the list, the view menu (props().viewMenu), the Run script picker
// (props().scriptPicker), the rename box (props().renameRunning) and the row menu
// (props().runningMenu). The picker hands a run to the list through shared(RUN_REQUEST_STORE), so
// the work outlives it.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { focused, run, hc, exec, readTextFile, theme, shared, setShared, settings, window, layout, openOverlay, closeOverlay, props, notify } from "herdr";
import { listPanes, listSpaces, listAgents, listTerminals, isDemo, getWorld } from "./live.js";
import { getTerminalRows, parseParents, parseListening, getPortsByTerminal, MAX_PORT_CHIPS, mixHex, getSpaceFill } from "./running.js";
import { groupTerminals, getTerminalsLayout, getLayoutChoices, getTerminalFoldIds, getTerminalDrop, TERMINALS_LAYOUT_STORE } from "./groupTerminals.js";
import { getRankLabels } from "./ranks.js";
import { familyIcon, isOmniaIconsShown } from "./crewIcon.js";
import { getSpaceStates } from "./crew.js";
import { getPackageDirs, parsePackage, getPackageManager, getScriptCommand, getScriptShellCommand, getScriptList, addRecent, isScriptTitle } from "./scripts.js";
import { SHARED_KEYS } from "./stores.js";

// A rail cell's width, the same in every sidebar list.
const RAIL_CELL = 32;
const BLOCK_ID = "running";
// The weight a section had before it folded, so unfolding gives it back.
const WEIGHT_STORE = "omnia.section.weights";
// The header's height plus the top border: a folded section is exactly this tall.
const HEADER_PX = 34;
const FOLDED_PX = HEADER_PX + 1;
const MONO_FONT = "Lilex";
const PORTS_MS = 5_000;
const STOP_KEY = "ctrl+c";
// How far the pointer moves (px) before a press on a row becomes a drag, as in the agents list
// (gh44-agents/drag.js): a smaller move stays a click.
const DRAG_THRESHOLD = 4;
// A dragged row's opacity, the agents list's.
const DRAGGED_OPACITY = 0.4;
const FALLBACK_SHELL = "/bin/sh";
// A script's new pane is looked for this often, this many times, to give it the script's name.
const NEW_PANE_MS = 200;
const NEW_PANE_TRIES = 25;
// A 24px "Group terminals" title and one 26px item per view, in 4px padding, and the border; with
// something to fold, a line and Collapse all.
const VIEW_MENU_BOX = { width: 196, height: 112 };
const VIEW_MENU_FOLD_PX = 9 + 26;
// The agents list's tree (gh44-agents/main.js), so the two lists read the same side by side.
// Tree lines: each child branches off its parent's line with a rounded elbow to its middle (a row's,
// or a group header's under its 6px top margin). Solid colour, so joins never show a seam.
// ROW_GAP: the space between rows, half above and half below each, so hover and selected fills never touch.
const ROW_GAP = 2;
const ROW_MID = 13 + ROW_GAP / 2;
const HEADER_MID = 18;
const ELBOW_RADIUS = 7;
const LINE_W = 1.5;
// The line's colour: the parent's, mixed into the sidebar's (a solid colour, not opacity).
const LINE_MIX = 0.55;
// The tree grid, the same as the agents list's: a header's chevron starts ROW_INSET into its column
// and its mark CHEVRON_SLOT further, at ICON_LEFT; a row's icon starts ROW_INSET into its column. A
// header's children hang off a line from the middle of its mark (TREE_GUIDE into their column, which
// starts TREE_STEP further), with an elbow that ends ELBOW_GAP before the child's chevron or icon.
const ROW_INSET = 16;
const CHEVRON_SLOT = 12;
const ICON_LEFT = ROW_INSET + CHEVRON_SLOT;
const TREE_STEP = 32;
const ELBOW_GAP = 5;
// A row's icon box and its title, a space tag's text.
const ROW_ICON = 16;
// The line drops from the middle of a header's mark (ROW_ICON wide, at ICON_LEFT).
const TREE_GUIDE = ICON_LEFT + ROW_ICON / 2 - LINE_W / 2 - TREE_STEP;
// The chevron sits this much closer to its mark than the header's 7px gap, so the mark lands on ICON_LEFT.
const HEADER_CHEVRON_PULL = 7;
// The first child's elbow reaches up this far toward its header's mark, stopping 2px under it.
const HEADER_REACH_UP = 2;
const ROW_TEXT = 13;
const ROW_LABEL_TEXT = 11;
// The rename box: the agents list's (gh44-agents menus.js renderRename), title, name field, footer.
const RENAME_BOX = { width: 360, height: 150 };
// The Run script picker: a filter field over a scrolling list of the project's scripts.
const SCRIPT_PICKER_BOX = { width: 300, height: 380 };
// The picker hands a script's run to the list copy, which runs it (a popup closes before async work
// ends): { id, at, space, machine, dir, name, command }. The list looks for one this often and drops
// one older than RUN_REQUEST_KEEP_MS (sent before it started).
const RUN_REQUEST_STORE = "terminals.runScript";
const RUN_REQUEST_MS = 250;
const RUN_REQUEST_KEEP_MS = 10_000;
// The view menu's Collapse all, handed to the list copy (which owns the folds): { id }.
const FOLD_ALL_REQUEST_STORE = "terminals.foldAll";
// localStorage: the folded groups' ids.
const FOLDED_STORE = "terminals.folded";
// The row menu: 4px padding around 28px items and one 9px divider.
const MENU_WIDTH = 220;
const MENU_ITEM_PX = 28;
const MENU_CHROME_PX = 8 + 9;
const icon = (name) => `mods/gh44-running/icons/${name}.svg`;
const chromeIcon = (name) => `mods/workspace-chrome/${name}.svg`;
const stop = (_e, cx) => cx.stop_propagation();
// An element's box (window px) from a pointer event on it; null before it is painted.
/** @param {{ position: { x: number, y: number }, local_position?: { x: number, y: number }, bounds?: { width: number, height: number } }} e @returns {{ left: number, top: number, width: number, height: number } | null} */
const toPartBox = (e) => (e.local_position && e.bounds
  ? { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height }
  : null);

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// On the rail the terminals fill what the lists above leave; their own size comes back when the sidebar widens.
const RAIL_SIZES = "omnia.rail.sizes";
/** @param {string} id @param {{ px: number } | { weight: number }} size its size on the rail */
function fitRail(id, size) {
  const node = find(layout(), id);
  if (!node) return;
  const sizes = shared(RAIL_SIZES) ?? {};
  if (narrow()) {
    if (!(id in sizes)) setShared(RAIL_SIZES, { ...sizes, [id]: node.size ?? { weight: 1 } });
    if (node.size?.px !== size.px || node.size?.weight !== size.weight) run("layout.resize", { id, ...size });
    return;
  }
  if (!(id in sizes)) return;
  const { [id]: saved, ...rest } = sizes;
  setShared(RAIL_SIZES, rest);
  run("layout.resize", { id, ...saved });
}
const isFolded = () => (find(layout(), BLOCK_ID)?.size?.px ?? Infinity) <= FOLDED_PX;

/** @returns {Record<string, number>} */
function readWeights() {
  const saved = shared(WEIGHT_STORE);
  return saved && typeof saved === "object" && !Array.isArray(saved) ? /** @type {Record<string, number>} */ (saved) : {};
}

function toggleSectionFold() {
  const weights = readWeights();
  if (isFolded()) {
    run("layout.resize", { id: BLOCK_ID, weight: weights[BLOCK_ID] ?? 1 });
    return;
  }
  const weight = find(layout(), BLOCK_ID)?.size?.weight;
  if (weight) setShared(WEIGHT_STORE, { ...weights, [BLOCK_ID]: weight });
  run("layout.resize", { id: BLOCK_ID, px: FOLDED_PX });
}

// Settings › General › Sidebar's "Omnia icons" (crew.js, a copy of gh44-agents'): a shell is the comms console.
const isCrewOn = () => isOmniaIconsShown();
// With Omnia icons a row's terminal takes the row tier and its space the inline tier (crew.js CREW_TIERS).

// The program's icon from the app's program table, else a server (an idle shell: a terminal), as big
// as an agent's icon.
// With Omnia icons a shell is a terminal: bright with a blinking cursor while it runs, dim at its prompt.
function programIcon(program, color, isRunning = false) {
  if (isCrewOn() && program?.shell) {
    const t = theme();
    return familyIcon(t, { kind: "terminal", tier: "row", color: isRunning ? t.foreground : t.dim, isActive: isRunning });
  }
  if (!program?.icon) return svg(icon(program?.shell ? "terminal" : "server")).size(ROW_ICON).flex_none().text_color(color);
  return program.tint ? svg(program.icon).size(ROW_ICON).flex_none().text_color(color) : image(program.icon).w(ROW_ICON).h(ROW_ICON).flex_none();
}

// A name on the pane, which the row shows first; empty: the program's own title again. The tab
// takes the name too when the program is alone in it, so the tab bar matches.
function renameRunning({ pane, name }) {
  const trimmed = name.trim();
  run("pane.rename", { pane, name: trimmed });
  const tab = listPanes().find((p) => p.pane === pane)?.tab;
  if (tab && listPanes().filter((p) => p.tab === tab && p.terminal).length === 1) run("tab.rename", { id: tab, name: trimmed });
}

// ctrl+c in the terminal; says so, by its row's name, when hc refuses.
/** @param {{ terminal: string, name: string }} params */
async function stopRunning({ terminal, name }) {
  try {
    const r = await hc(["keys", terminal, STOP_KEY]);
    if (r.code !== 0) notify({ title: `Could not stop ${name}`, body: `hc keys ${terminal}: ${r.stderr || r.stdout}`.trim(), level: "error" });
  } catch (error) {
    notify({ title: `Could not stop ${name}`, body: `hc keys ${terminal}: ${error}`, level: "error" });
  }
}

const closeRunning = (pane) => run("pane.close", { pane });

// Event positions are window px; layout is in script px.
const zoom = () => Number(settings().zoom) || 1;

// Sets the ranks a drop gave (the dragged terminal's, and any it had to rank too); says so when hc refuses.
/** @param {{ ranks: { id: string, rank: number | null }[], name: string }} params */
async function moveRunning({ ranks, name }) {
  for (const change of getRankLabels(ranks)) {
    try {
      const r = await hc(["label", change.terminal, ...change.labels]);
      if (r.code !== 0) throw new Error(r.stderr || r.stdout);
    } catch (error) {
      notify({ title: `Could not move ${name}`, body: `hc label ${change.terminal}: ${error}`.trim(), level: "error" });
      return;
    }
  }
}

// The shown space's project: where its package.json files are looked for.
function readProject() {
  const space = listSpaces().find((s) => s.active);
  if (!space) return null;
  const f = focused();
  const cwd = f?.space === space.id ? f.cwd : null;
  return { space: space.id, machine: space.machine ?? null, root: space.folder || null, cwd };
}

const recentKey = (dir) => `scripts.recent.${dir}`;
function readRecent(dir) {
  try {
    const saved = JSON.parse(localStorage.getItem(recentKey(dir)) ?? "[]");
    return Array.isArray(saved) ? saved.filter((n) => typeof n === "string") : [];
  } catch {
    return [];
  }
}

// A machine's name as the omnia spaces list shows it (gh44-agents/common.js machineName; mods
// can't import each other's files).
/** @param {string | null} machine */
const machineName = (machine) => {
  const own = (shared(SHARED_KEYS.machineNames) ?? {})[machine ?? ""];
  return typeof own === "string" && own ? own : machine ?? "This computer";
};

// Herdr's spaces as the views group them: a worktree space under its main checkout's (gh44-agents/common.js groupSpaces).
const groupSpaces = () => listSpaces().map((s) => ({ id: s.id, name: s.name, machine: s.machine ?? null, parent: (shared(SHARED_KEYS.spaceParents) ?? {})[s.id] ?? null }));

export default class Running extends View {
  init(_props, cx) {
    /** @type {Map<string, import("./crew.js").SpaceState>} */
    this.spaceStates = new Map();
    const p = props() ?? {};
    if (p.renameRunning) return this.initRename(p.renameRunning);
    if (p.runningMenu) return;
    if (p.scriptPicker) return this.initScriptPicker(cx);
    if (p.viewMenu) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    this.shells = {}; // machine ("" here) -> its login shell
    this.press = null; // a left press on a row: { terminal, name, x, y } (window px), until its release
    this.drag = null; // that press once it moved past DRAG_THRESHOLD: { terminal, name }
    this.dropAt = null; // the slot under a drag: { key, space, line: { pane, edge }, isAllowed }
    this.slotRows = new Map(); // each space group's rows as the list last drew them, by space: a drop reads them again
    this.isJustDragged = false; // a drag just ended: the click its release makes on its row is no click
    // The folded groups' ids (groupTerminals.js), kept across restarts.
    try { this.folded = new Set(JSON.parse(localStorage.getItem(FOLDED_STORE) ?? "[]")); } catch { this.folded = new Set(); }
    // The run requests already there were for an earlier list.
    this.handledRun = shared(RUN_REQUEST_STORE)?.id ?? null;
    this.handledFoldAll = shared(FOLD_ALL_REQUEST_STORE)?.id ?? null;
    cx.timer.every(RUN_REQUEST_MS, (cx) => {
      this.handleRunRequest(cx);
      this.handleFoldAllRequest(cx);
    });
    this.ports = {}; // terminal -> listening ports
    this.roots = {}; // terminal -> its own process id (its shell), from hc get
    this.isRefreshingPorts = false; // a slow look is not stacked on by the next tick
    void this.refreshPorts(cx);
    cx.timer.every(PORTS_MS, (cx) => { void this.refreshPorts(cx); });
  }

  // Looks only while the window is in front, the list is open and something local runs.
  async refreshPorts(cx) {
    // Demo terminals run nothing: their ports come from the demo world.
    if (isDemo()) {
      const ports = getWorld().ports;
      if (JSON.stringify(ports) !== JSON.stringify(this.ports)) { this.ports = ports; cx.notify(); }
      return;
    }
    if (!window().active || isFolded()) return;
    if (this.isRefreshingPorts) return;
    const local = getTerminalRows({ panes: listPanes(), spaces: listSpaces() }).filter((r) => r.isRunning && !r.machine);
    // Terminals that stopped running drop their shell's pid: a new program there gets a fresh look.
    const live = new Set(local.map((r) => r.terminal));
    for (const terminal of Object.keys(this.roots)) if (!live.has(terminal)) delete this.roots[terminal];
    if (!local.length) {
      if (Object.keys(this.ports).length) { this.ports = {}; cx.notify(); }
      return;
    }
    this.isRefreshingPorts = true;
    try {
      for (const row of local) {
        if (this.roots[row.terminal]) continue;
        const got = await hc(["get", row.terminal, "--json"]);
        const pid = got.code === 0 ? JSON.parse(got.stdout)?.pid : null;
        if (pid) this.roots[row.terminal] = pid;
      }
      const [ps, lsof] = await Promise.all([
        exec("ps", ["-axo", "pid=,ppid="]),
        exec("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]),
      ]);
      const roots = Object.fromEntries(local.filter((r) => this.roots[r.terminal]).map((r) => [r.terminal, this.roots[r.terminal]]));
      const ports = getPortsByTerminal({ roots, parents: parseParents(ps.stdout), listening: parseListening(lsof.stdout) });
      if (JSON.stringify(ports) !== JSON.stringify(this.ports)) { this.ports = ports; cx.notify(); }
    } catch (error) {
      // A missing lsof or a terminal that just closed: no ports this round, the next look tries again.
      console.warn("gh44-running: ports", error);
    } finally {
      this.isRefreshingPorts = false;
    }
  }

  checkProject(cx) {
    const project = readProject();
    const key = JSON.stringify(project);
    if (key === this.projectKey) return;
    this.projectKey = key;
    // The project the packages belong to: a pick runs there, even if the shown space changed since.
    this.project = project;
    this.packages = null;
    cx.notify();
    void this.loadProject(project, key, cx);
  }

  // Every package.json from the focused folder up to the project's root, and its manager.
  async loadProject(project, key, cx) {
    if (!project) { this.packages = []; cx.notify(); return; }
    if (isDemo()) {
      const world = getWorld();
      this.packages = world.packages;
      this.manager = world.manager;
      cx.notify();
      return;
    }
    const on = project.machine;
    const packages = [];
    /** @type {(import("./scripts.js").PackageManager | null)[]} */
    const declared = [];
    const files = [];
    try {
      for (const dir of getPackageDirs({ cwd: project.cwd, root: project.root })) {
        const listing = await exec("ls", ["-a", dir], { on });
        files.push(listing.code === 0 ? listing.stdout.split("\n") : []);
        const text = await readTextFile(`${dir}/package.json`, { on });
        const pkg = text === null ? null : parsePackage(text);
        if (!pkg) continue;
        declared.push(pkg.manager);
        if (pkg.scripts.length) packages.push({ dir, label: pkg.name ?? dir.slice(dir.lastIndexOf("/") + 1), scripts: pkg.scripts });
      }
    } catch (error) {
      console.warn("gh44-running: scripts", error);
    }
    if (key !== this.projectKey) return;
    this.packages = packages;
    this.manager = getPackageManager({ declared, files });
    cx.notify();
  }

  async shellOn(machine) {
    const id = machine ?? "";
    if (!this.shells[id]) {
      try {
        const r = await exec("printenv", ["SHELL"], { on: machine });
        this.shells[id] = r.stdout.trim() || FALLBACK_SHELL;
      } catch {
        this.shells[id] = FALLBACK_SHELL;
      }
    }
    return this.shells[id];
  }

  // The picker's copy: the shown space's scripts, the filter field focused.
  initScriptPicker(cx) {
    this.hovered = null;
    this.projectKey = null;
    // The shown project's packages, nearest first: { dir, label, scripts }; null while reading.
    this.packages = null;
    /** @type {import("./scripts.js").PackageManager} */
    this.manager = "npm";
    this.filterInput = InputState.new({ placeholder: "Filter scripts" });
    this.filterInput.on("change", (_e, cx) => cx.notify());
    this.filterInput.focus();
    this.checkProject(cx);
  }

  // A run the picker handed over: the list runs it once, if it is fresh.
  handleRunRequest(cx) {
    const request = shared(RUN_REQUEST_STORE);
    if (!request?.id || request.id === this.handledRun) return;
    this.handledRun = request.id;
    if (Date.now() - request.at > RUN_REQUEST_KEEP_MS) return;
    cx.spawn(async (cx) => { await this.runScript({ request, cx }); });
  }

  // A click on a script: it joins the package's recent ones and the list copy runs it; the picker closes.
  handlePickScript({ pkg, script }) {
    const project = this.project;
    if (!project) return;
    const command = getScriptCommand({ manager: this.manager, name: script.name });
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setShared(RUN_REQUEST_STORE, { id, at: Date.now(), space: project.space, machine: project.machine, dir: pkg.dir, name: script.name, command });
    try { localStorage.setItem(recentKey(pkg.dir), JSON.stringify(addRecent({ recent: readRecent(pkg.dir), name: script.name }))); } catch { /* recent is a convenience */ }
    closeOverlay(props().overlay);
  }

  // A new tab named after the script, in the package's folder: the script runs in a login shell
  // that stays once it ends, so its output can still be read. Its pane takes the script's name
  // too: a shell running a command sets no title, so Herdr would show the terminal's id.
  /** @param {{ request: { space: string, machine: string | null, dir: string, name: string, command: string }, cx: any }} params */
  async runScript({ request, cx }) {
    const { space, machine, dir, name, command } = request;
    const shell = await this.shellOn(machine);
    const known = new Set(listPanes().map((p) => p.pane));
    run("tab.new", { space, name, folder: dir, argv: [shell, "-lic", getScriptShellCommand({ command, shell })], focus: false });
    cx.notify();
    const tabIds = () => new Set(listSpaces().find((s) => s.id === space)?.tabs.filter((tab) => tab.name === name).map((tab) => tab.id) ?? []);
    for (let i = 0; i < NEW_PANE_TRIES; i++) {
      const tabs = tabIds();
      const pane = listPanes().find((p) => p.terminal && !known.has(p.pane) && tabs.has(p.tab));
      if (pane) { run("pane.rename", { pane: pane.pane, name }); return; }
      await cx.sleep(NEW_PANE_MS);
    }
  }

  initRename({ pane }) {
    const current = listPanes().find((p) => p.pane === pane);
    this.nameInput = InputState.new({ placeholder: current?.title || "Name" });
    this.nameInput.set_value(current?.name ?? "");
    this.nameInput.on("submit", () => this.handleRename());
    this.nameInput.focus();
  }

  handleRename() {
    renameRunning({ pane: props().renameRunning.pane, name: this.nameInput.value() });
    closeOverlay(props().overlay);
  }

  // Ports come from the list (the menu's copy doesn't look them up).
  openMenu(r) {
    const ports = this.ports[r.terminal] ?? [];
    const height = MENU_CHROME_PX + MENU_ITEM_PX * ((r.isRunning ? 3 : 2) + ports.length);
    openOverlay({ mod: "gh44-running", kind: "popup", width: MENU_WIDTH, height, props: { runningMenu: { pane: r.pane, terminal: r.terminal, title: r.title, ports, isRunning: r.isRunning } } });
  }

  renderMenu(t) {
    const p = props();
    const { pane, terminal, title = terminal, ports, isRunning } = p.runningMenu;
    const close = () => closeOverlay(p.overlay);
    if (!listPanes().some((x) => x.pane === pane)) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That terminal is gone.");
    const item = ({ id, label, name, onPick }) => h_flex().id(`menu-${id}`).h(MENU_ITEM_PX).px(8).gap(8).rounded(5).items_center()
      .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => { onPick(); close(); })
      .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(name)).size(13).text_color(t.dim)))
      .child(div().flex_1().truncate().child(label));
    return v_flex().id("running-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .child(item({ id: "rename", label: "Rename…", name: "pen", onPick: () => this.openRename(pane) }))
      .children(ports.map((port) => item({ id: `open-${port}`, label: `Open localhost:${port}`, name: "server", onPick: () => { void exec("open", [`http://localhost:${port}`]); } })))
      .child(div().my(4).h(1).bg(t.border))
      .when(isRunning, (el) => el.child(item({ id: "stop", label: "Stop (ctrl+c)", name: "stop", onPick: () => { void stopRunning({ terminal, name: title }); } })))
      .child(item({ id: "close", label: "Close", name: "x", onPick: () => closeRunning(pane) }));
  }

  openRename(pane) {
    openOverlay({ mod: "gh44-running", kind: "popup", ...RENAME_BOX, props: { renameRunning: { pane } } });
  }

  // The agents list's rename box: its title and close button, the name field (empty: the program's own
  // title again), then the hint, Cancel and Save.
  renderRename(t) {
    const handleCancel = () => closeOverlay(props().overlay);
    return v_flex().id("rename-running").size_full().p(14).gap(12).bg(t.popover).text_size(12.5)
      .child(h_flex().flex_none().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child("Rename terminal"))
        .child(div().id("box-close").role("button").accessibility_label("Close").tooltip("Close").size(22).flex_none().flex()
          .items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", stop)
          .on_click(handleCancel)
          .child(svg(icon("x")).size(14))))
      .child(v_flex().gap(4)
        .child(div().text_size(10.5).text_color(t.dim).child("Terminal name"))
        .child(h_flex().h(26).px(8).items_center().rounded(6).border(1).border_color(t.accent).bg(t.background).on_mouse_down("left", stop)
          .child(Input.new(this.nameInput).flex_1().text_size(12.5).text_color(t.foreground))))
      .child(div().flex_1())
      .child(h_flex().mt(2).gap(6).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child("↵ save · esc cancel"))
        .child(div().id("rename-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(handleCancel).child("Cancel"))
        .child(div().id("rename-save").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
          .bg(t.solid).text_color(t.solid_foreground).cursor_pointer().hover((s) => s.opacity(0.88))
          .on_click(() => this.handleRename()).child("Save")));
  }

  handleHover({ id, isOn, cx }) {
    if (isOn) this.hovered = id;
    else if (this.hovered === id) this.hovered = null;
    cx.notify();
  }

  portChips(t, row) {
    const ports = this.ports[row.terminal] ?? [];
    const shown = ports.slice(0, MAX_PORT_CHIPS);
    const rest = ports.slice(MAX_PORT_CHIPS);
    return [
      ...shown.map((port) => div().id(`port-${row.pane}-${port}`).flex_none().h(16).px(5).flex().items_center().rounded(4)
        .bg(`${t.ansi4}24`).text_color(t.ansi4).font_family(MONO_FONT).text_size(10.5).cursor_pointer()
        .hover((s) => s.bg(`${t.ansi4}40`)).tooltip(`Open http://localhost:${port}`)
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); void exec("open", [`http://localhost:${port}`]); })
        .child(`:${port}`)),
      ...(rest.length ? [div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(`+${rest.length}`)] : []),
    ];
  }

  // A row, the agents list's (its rowBox): the program's icon, its title, its ports, and its space's
  // tag when it is out of its space's group (isCross: By status). Grey = the focused terminal.
  /** @param {any} t @param {import("./running.js").RunningRow} r @param {{ isCross: boolean }} params */
  row(t, r, { isCross }) {
    // A row has no chevron: its icon starts half a slot in, centred over a sibling header's chevron.
    return h_flex().id(`run-${r.pane}`).relative().h(26).my(ROW_GAP / 2).flex_none().ml(12).pl(4 + CHEVRON_SLOT / 2).pr(10).mr(6).gap(9).items_center().rounded(6)
      .when(!this.drag, (el) => el.cursor_pointer())
      // The selected row keeps its fill on hover, as in Spaces.
      .when(r.isFocused, (el) => el.bg(t.selected))
      .when(!r.isFocused && !this.drag, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.drag?.terminal === r.terminal, (el) => el.opacity(DRAGGED_OPACITY))
      .tooltip(`${r.spaceName} › ${r.tabName}${r.cwd ? ` · ${r.cwd}` : ""}`)
      // A press may become a drag, except in By status (isCross), which has no order to change.
      .on_mouse_down("left", (e) => {
        this.isJustDragged = false;
        if (!isCross) this.press = { terminal: r.terminal, name: r.title, x: e.position.x, y: e.position.y };
      })
      // A drag released on its own row is no click.
      .on_click(() => {
        const isDrag = Boolean(this.drag) || this.isJustDragged;
        this.isJustDragged = false;
        if (!isDrag) run("pane.focus", { pane: r.pane });
      })
      .on_mouse_down("right", () => this.openMenu(r))
      .child(h_flex().w(ROW_ICON).flex_none().items_center().justify_center().child(programIcon(r.program, r.isFocused ? t.foreground : t.muted, r.isRunning)))
      .child(div().flex_1().min_w(0).truncate().text_size(ROW_TEXT).text_color(r.isFocused ? t.foreground : r.isRunning ? t.muted : t.dim).child(r.title))
      .children(this.portChips(t, r))
      .when(isCross, (el) => el.child(this.spaceTag(t, { space: r.space, name: r.spaceName, isCalm: !r.isFocused })));
  }

  // A row in a space's group (rows: the group's own, as shown) as a drag's slot: over its top half
  // the dragged terminal drops before it, over its bottom half after it; an accent line on that
  // edge shows where. Where getTerminalDrop moves nothing (its own place, another space's rows): no
  // line, a not-allowed pointer.
  /** @param {any} el @param {any} t @param {{ rows: import("./groupTerminals.js").LabeledRow[], index: number, pane: string, space: string }} target */
  slotTarget(el, t, { rows, index, pane, space }) {
    const at = this.drag && this.dropAt?.line?.pane === pane ? this.dropAt : null;
    const edge = at?.isAllowed ? at.line.edge : null;
    return el
      .when(Boolean(this.drag), (e) => (this.dropAt?.isAllowed ? e.cursor_grabbing() : e.cursor_not_allowed()))
      .when(edge !== null, (e) => e.child(div().absolute().left(12).right(6).h(2).rounded(1).bg(t.accent)
        .when(edge === "top", (x) => x.top(-1))
        .when(edge === "bottom", (x) => x.bottom(-1))))
      .on_mouse_move((/** @type {import("gpui-kit").MouseMoveEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        const drag = this.drag;
        if (!drag || !e.local_position || !e.bounds) return;
        cx.stop_propagation();
        const half = e.local_position.y < e.bounds.height / 2 ? "top" : "bottom";
        const slot = half === "top" ? index : index + 1;
        const key = `slot-${pane}-${half}`;
        if (this.dropAt?.key === key) return;
        const drop = getTerminalDrop({ rows, terminal: drag.terminal, slot });
        this.dropAt = { key, space, line: { pane, edge: half }, isAllowed: drop.status === "move" };
        cx.notify();
      });
  }

  // Every pointer move in the window: a press becomes a drag once it moves past DRAG_THRESHOLD.
  handleDragMove(e, cx) {
    if (!this.press || this.drag) return;
    if (Math.hypot(e.position.x - this.press.x, e.position.y - this.press.y) < DRAG_THRESHOLD * zoom()) return;
    this.drag = { terminal: this.press.terminal, name: this.press.name };
    cx.notify();
  }

  // The pointer is over the list but on no slot (a header, a By status row, the gap): nothing lit.
  handleDragAway(cx) {
    if (!this.drag || !this.dropAt) return;
    this.dropAt = null;
    cx.notify();
  }

  // The left button's release anywhere: over a slot, the drop is worked out again from its space's
  // rows as the list shows them now (labels can change during the drag); a move moves it there.
  handleDrop(cx) {
    const drag = this.drag;
    const at = this.dropAt;
    this.press = null;
    this.drag = null;
    this.dropAt = null;
    if (!drag) return;
    this.isJustDragged = true;
    cx.notify();
    if (!at) return;
    const rows = this.slotRows.get(at.space) ?? [];
    const index = rows.findIndex((r) => r.pane === at.line.pane);
    if (index < 0) return;
    const drop = getTerminalDrop({ rows, terminal: drag.terminal, slot: at.line.edge === "top" ? index : index + 1 });
    if (drop.status === "move") cx.spawn(async () => moveRunning({ ranks: drop.ranks, name: drag.name }));
  }

  // A space's tag: its name in a faint chip of its colour (the agents list's). Calm (not the focused
  // terminal): fainter, its colour mixed toward the muted text.
  /** @param {any} t @param {{ space: string, name: string, isCalm: boolean }} params */
  spaceTag(t, { space, name, isCalm }) {
    const fill = this.spaceFill(t, space);
    const tint = /^#[0-9a-f]{6}$/i.test(fill) ? `${fill}${isCalm ? "14" : "24"}` : t.hover;
    return h_flex().flex_none().max_w(120).ml(8).h(16).px(6).items_center().rounded(4).bg(tint)
      .text_size(ROW_LABEL_TEXT).text_color(isCalm ? mixHex(fill, t.muted, 0.45) : fill)
      .child(div().min_w(0).truncate().child(name));
  }

  // A space's mark: with Omnia icons its square in its colour with its loudest live agent's mark;
  // else a small square in its colour.
  /** @param {any} t @param {string} space */
  spaceMark(t, space) {
    const fill = this.spaceFill(t, space);
    return isCrewOn()
      ? familyIcon(t, { kind: "space", tier: "row", color: fill, spaceState: this.spaceStates.get(space) })
      : div().size(8).rounded(2).flex_none().bg(fill);
  }

  // A space's colour, as the spaces list picks it; dim until it has one.
  /** @param {any} t @param {string} space @returns {`#${string}`} */
  spaceFill(t, space) {
    return getSpaceFill({ saved: shared(SHARED_KEYS.spaceFills), space, fallback: t.dim });
  }

  // A worktree's mark in its space's colour: ⑂, or with Omnia icons a pod docked off the branch.
  /** @param {any} t @param {string} color */
  worktreeMark(t, color) {
    if (isCrewOn()) return familyIcon(t, { kind: "worktree", tier: "row", color });
    return svg(chromeIcon("branch")).size(12).flex_none().text_color(color);
  }

  // A status group's mark: a terminal, bright with its cursor moving while running, dim when idle;
  // without Omnia icons, the terminal icon, bright or dim.
  /** @param {any} t @param {import("./groupTerminals.js").TerminalStatus | null} status */
  statusMark(t, status) {
    const isRunning = status === "running";
    if (isCrewOn()) return familyIcon(t, { kind: "terminal", tier: "row", color: isRunning ? t.foreground : t.dim, isActive: isRunning });
    return svg(icon("terminal")).size(12).flex_none().text_color(isRunning ? t.foreground : t.dim);
  }

  // A machine's mark: this computer's laptop or a remote's server; with Omnia icons, a remote's link
  // light pulses (it lists terminals only while it answers).
  /** @param {any} t @param {import("./groupTerminals.js").TerminalGroup} g */
  machineMark(t, g) {
    if (isCrewOn()) return familyIcon(t, { kind: g.machine ? "remote" : "machine", tier: "row", isActive: g.groups.length > 0 });
    return svg(icon(g.machine ? "server" : "laptop")).size(12).flex_none();
  }

  // One child of a tree: its elements, and where its elbow meets it: a row's middle or a header's.
  /** @param {any[]} els @param {number} mid */
  node(els, mid) {
    return { els, mid };
  }

  // Indented under a header: a line in its colour runs down; each child branches off it with a
  // rounded elbow that ends ELBOW_GAP before the child's icon or chevron, and the line ends at the last child.
  /** @param {{ els: any[], mid: number }[]} nodes @param {{ color: string }} params */
  // The first child's elbow reaches up toward the header's mark, stopping 2px under it.
  kids(nodes, { color }) {
    const line = mixHex(color, theme().chrome, LINE_MIX);
    return v_flex().ml(TREE_STEP).children(nodes.map((n, i) => v_flex().relative().children(n.els)
      .when(i < nodes.length - 1, (e) => e.child(div().absolute().left(TREE_GUIDE).top(4).bottom(0).w(LINE_W).bg(line)))
      .child(div().absolute().left(TREE_GUIDE).top(i === 0 ? -HEADER_REACH_UP : 0).w(ROW_INSET - ELBOW_GAP - TREE_GUIDE).h(n.mid + (i === 0 ? HEADER_REACH_UP : 0))
        .border_l(LINE_W).border_b(LINE_W).border_color(line).rounded_bl(ELBOW_RADIUS))));
  }

  // A group header, the agents list's: chevron, a mark (space square, worktree, status, machine),
  // name, count; a click folds its group. Quiet: terminals carry the weight.
  /** @param {any} t @param {import("./groupTerminals.js").TerminalGroup} g @param {{ mark: any, isMachine?: boolean }} params */
  header(t, g, { mark, isMachine = false }) {
    return h_flex().id(`gh-${g.id}`).relative().h(24).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(6)
      .text_size(ROW_TEXT).text_color(isMachine ? t.muted : t.dim).when(isMachine, (e) => e.font_semibold())
      // A drag shows nothing on a header: no drop lands there.
      .when(!this.drag, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.toggleFold({ id: g.id, cx }))
      .child(svg(icon(this.folded.has(g.id) ? "chevron-right" : "chevron")).size(12).flex_none().mr(-HEADER_CHEVRON_PULL).text_color(t.unknown))
      // Its mark in an icon-wide box, so the line to its children drops from the mark's middle.
      .child(h_flex().w(ROW_ICON).flex_none().justify_center().child(mark))
      .child(div().min_w(0).truncate().child(g.title))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).font_normal().text_color(t.unknown).child(String(g.count)));
  }

  /** @param {{ id: string, cx: any }} params */
  toggleFold({ id, cx }) {
    if (this.folded.has(id)) this.folded.delete(id);
    else this.folded.add(id);
    this.saveFolded();
    cx.notify();
  }

  saveFolded() {
    try { localStorage.setItem(FOLDED_STORE, JSON.stringify([...this.folded])); } catch { /* folds are a convenience */ }
  }

  // The view menu's Collapse all: every group the view shows, or Expand all when all are folded
  // already. The state reads only what shows (not what sits in a folded group); the fold acts on everything.
  /** @param {import("./groupTerminals.js").TerminalGroup[]} groups */
  getFoldAll(groups) {
    const ids = getTerminalFoldIds({ groups });
    const shownIds = getTerminalFoldIds({ groups, folded: this.folded });
    return { ids, isAllFolded: shownIds.length > 0 && shownIds.every((id) => this.folded.has(id)) };
  }

  // A Collapse all the view menu handed over: on what the last render drew.
  handleFoldAllRequest(cx) {
    const request = shared(FOLD_ALL_REQUEST_STORE);
    if (!request?.id || request.id === this.handledFoldAll) return;
    this.handledFoldAll = request.id;
    const { ids, isAllFolded } = this.foldAll ?? { ids: [], isAllFolded: false };
    for (const id of ids) {
      if (isAllFolded) this.folded.delete(id);
      else this.folded.add(id);
    }
    this.saveFolded();
    cx.notify();
  }

  // A group and what is under it, as the view draws it; folded, its header only.
  /** @param {any} t @param {import("./groupTerminals.js").TerminalGroup} g @returns {any[]} */
  groupTree(t, g) {
    const isOpen = !this.folded.has(g.id);
    const color = g.space ? this.spaceFill(t, g.space) : t.unknown;
    // A space's rows are slots for a drag (By space, By machine); By status has none.
    const rows = () => g.rows.map((r, index) => {
      const el = this.row(t, r, { isCross: g.kind === "status" });
      return this.node([g.kind === "space" && g.space ? this.slotTarget(el, t, { rows: g.rows, index, pane: r.pane, space: g.space }) : el], ROW_MID);
    });
    if (g.kind === "space" && g.space) this.slotRows.set(g.space, g.rows);
    const inner = () => g.groups.map((sub) => this.node(this.groupTree(t, sub), HEADER_MID));
    switch (g.kind) {
      case "machine": return [this.header(t, g, { mark: this.machineMark(t, g), isMachine: true }), ...(isOpen ? [this.kids(inner(), { color })] : [])];
      // A worktree nests under its main space, on that space's guide, with its own mark.
      case "space": {
        const mark = g.isWorktree ? this.worktreeMark(t, color) : this.spaceMark(t, /** @type {string} */ (g.space));
        return [this.header(t, g, { mark }), ...(isOpen ? [this.kids([...rows(), ...inner()], { color })] : [])];
      }
      case "status": return [this.header(t, g, { mark: this.statusMark(t, g.status) }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      default: {
        /** @type {never} */
        const unknownKind = g.kind;
        throw new Error(`Unknown terminal group: ${unknownKind}`);
      }
    }
  }

  // A script row, the hub menu's look: the play icon first, then its name and command; a click runs
  // it. A running one shows its dot there instead and goes to its terminal on click.
  scriptRow(t, { pkg, script, rows, space }) {
    const id = `script-${pkg.dir}-${script.name}`;
    const isHovered = this.hovered === id;
    const running = rows.find((r) => r.space === space && (isScriptTitle({ title: r.title, name: script.name }) || r.tabName === script.name));
    const tip = running ? `Go to ${script.name}` : `Run ${getScriptCommand({ manager: this.manager, name: script.name })}`;
    return h_flex().id(id).h(26).mx(6).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(tip)
      .on_hover((isOn, cx) => this.handleHover({ id, isOn, cx }))
      .on_click(() => {
        if (!running) {
          this.handlePickScript({ pkg, script });
          return;
        }
        run("pane.focus", { pane: running.pane });
        closeOverlay(props().overlay);
      })
      .child(h_flex().w(11).flex_none().justify_center().child(running
        ? div().size(6).rounded_full().bg(t.ansi2)
        : svg(icon("play")).size(11).text_color(t.accent)))
      .child(div().flex_none().max_w(150).truncate().font_family(MONO_FONT).text_size(12).text_color(running || isHovered ? t.foreground : t.muted).child(script.name))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.unknown).child(running && !isHovered ? "running" : script.command));
  }

  scriptList(t, rows) {
    const project = this.project;
    if (this.packages === null) return [div().px(16).pt(2).text_size(12).text_color(t.dim).child("Reading package.json…")];
    if (!this.packages.length) {
      const where = project?.cwd || project?.root || "this space";
      return [div().px(16).pt(2).text_size(12).text_color(t.dim).child(`No package.json scripts in ${where}.`)];
    }
    const filter = this.filterInput.value();
    const isGrouped = this.packages.length > 1;
    const sectionTitle = (text) => div().px(14).pt(6).pb(2).text_size(10.5).text_color(t.unknown).truncate().child(text);
    return [
      ...this.packages.flatMap((pkg) => {
        const { recent, rest } = getScriptList({ scripts: pkg.scripts, recent: readRecent(pkg.dir), filter });
        if (!recent.length && !rest.length) return [];
        const rowOf = (script) => this.scriptRow(t, { pkg, script, rows, space: project?.space });
        return [
          ...(isGrouped ? [sectionTitle(pkg.label)] : []),
          ...(recent.length ? [sectionTitle("Recent"), ...recent.map(rowOf), ...(rest.length ? [sectionTitle("All")] : [])] : []),
          ...rest.map(rowOf),
        ];
      }),
    ];
  }

  filterField(t) {
    return h_flex().h(26).mx(6).mb(4).px(8).flex_none().items_center().rounded(6).border(1).border_color(t.border).bg(t.background)
      .child(Input.new(this.filterInput).flex_1().text_size(12).text_color(t.foreground));
  }

  // The Run script picker: its title, the filter field, then the scripts (scriptList), recent first.
  renderScriptPicker(t) {
    const rows = getTerminalRows({ panes: listPanes(), spaces: listSpaces() }).filter((r) => r.isRunning);
    return v_flex().id("script-picker").size_full().pt(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        closeOverlay(props().overlay);
        cx.stop_propagation();
      })
      .child(div().px(14).pt(5).pb(5).text_size(11).font_medium().text_color(t.unknown).child("Run script"))
      .child(this.filterField(t))
      .child(v_flex().id("script-list").flex_1().min_h(0).pb(6).overflow_y_scrollbar().children(this.scriptList(t, rows)));
  }

  // Opens the Run script picker under its button (its box comes from its mouse down).
  openScriptPicker() {
    const box = this.scriptAnchor;
    const at = box ? { x: Math.max(0, box.left + box.width - SCRIPT_PICKER_BOX.width), y: box.top + box.height + 4 } : "pointer";
    openOverlay({ mod: "gh44-running", kind: "popup", ...SCRIPT_PICKER_BOX, at, props: { scriptPicker: true } });
  }

  // The view menu, as the agents list's: a titled list, a check on the current view, then Collapse
  // all when something folds (the list runs it). ⌃1 to ⌃3 pick one while it is open.
  renderViewMenu(t) {
    const current = getTerminalsLayout(shared(TERMINALS_LAYOUT_STORE));
    const choices = getLayoutChoices();
    const { canFold = false, isAllFolded = false } = typeof props().viewMenu === "object" ? props().viewMenu : {};
    const handleFoldAll = () => {
      setShared(FOLD_ALL_REQUEST_STORE, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` });
      closeOverlay(props().overlay);
    };
    /** @param {import("./groupTerminals.js").TerminalsLayout} id */
    const pick = (id) => {
      setShared(TERMINALS_LAYOUT_STORE, id);
      if (isFolded()) toggleSectionFold();
      closeOverlay(props().overlay);
    };
    return v_flex().id("view-menu").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        const choice = choices.find((c) => c.shortcut === Number(e.key));
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (choice) pick(choice.id);
        cx.stop_propagation();
      })
      .child(div().px(8).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).child("Group terminals"))
      .children(choices.map((c) => h_flex().id(`view-${c.id}`).h(26).px(8).gap(8).items_center().rounded(5).text_color(t.foreground)
        .cursor_pointer().hover((x) => x.bg(t.hover))
        .on_click(() => pick(c.id))
        .child(h_flex().w(14).flex_none().justify_center().when(c.id === current, (el) => el.child(svg(icon("tick")).size(13).text_color(t.accent))))
        .child(div().flex_1().child(c.label))
        .child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(`⌃${c.shortcut}`))))
      .when(canFold, (el) => el.child(div().mx(7).my(4).h(1).bg(t.border))
        .child(h_flex().id("view-fold-all").h(26).px(8).gap(8).items_center().rounded(5).text_color(t.foreground)
          .cursor_pointer().hover((x) => x.bg(t.hover))
          .on_click(handleFoldAll)
          .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(isAllFolded ? "unfold-all" : "fold-all")).size(13).text_color(t.dim)))
          .child(div().flex_1().child(isAllFolded ? "Expand all" : "Collapse all"))));
  }

  // Opens the view menu under the view button (its box comes from its mouse down), with Collapse
  // all's state from the last render.
  openViewMenu() {
    const box = this.viewAnchor;
    const at = box ? { x: Math.max(0, box.left + box.width - VIEW_MENU_BOX.width), y: box.top + box.height + 4 } : "pointer";
    const canFold = (this.foldAll?.ids.length ?? 0) > 0;
    const height = VIEW_MENU_BOX.height + (canFold ? VIEW_MENU_FOLD_PX : 0);
    openOverlay({ mod: "gh44-running", kind: "popup", ...VIEW_MENU_BOX, height, at, props: { viewMenu: { canFold, isAllFolded: Boolean(this.foldAll?.isAllFolded) } } });
  }

  // The sidebar's rail: one icon per terminal, its tab on click.
  compactRow(t, r) {
    return h_flex().flex_none().justify_center().child(h_flex().id(`run-${r.pane}`).relative().size(RAIL_CELL - 2).rounded(7).flex_none().items_center().justify_center()
      .when(r.isFocused, (el) => el.bg(t.selected))
      .when(!r.isFocused, (el) => el.hover((s) => s.bg(t.hover))).tooltip(r.title)
      .on_click(() => run("pane.focus", { pane: r.pane }))
      .child(programIcon(r.program, r.isFocused ? t.foreground : t.muted, r.isRunning))
      .when(r.isRunning, (el) => el.child(div().absolute().right(4).bottom(5).size(6).rounded(3).bg(t.ansi2))));
  }

  // The rail: one icon per terminal. The list: its groups; empty, it says so.
  /** @param {any} t @param {{ rows: import("./running.js").RunningRow[], groups: import("./groupTerminals.js").TerminalGroup[], isCollapsed: boolean }} params */
  listBody(t, { rows, groups, isCollapsed }) {
    if (isCollapsed) return rows.map((r) => this.compactRow(t, r));
    if (!rows.length) return [div().px(16).pt(6).text_size(12).text_color(t.dim).child("No terminals open. Shells and the programs you start in them show up here.")];
    this.slotRows = new Map();
    return groups.flatMap((g) => this.groupTree(t, g));
  }

  render() {
    const t = theme();
    if (props()?.renameRunning) return this.renderRename(t);
    if (props()?.runningMenu) return this.renderMenu(t);
    if (props()?.viewMenu) return this.renderViewMenu(t);
    if (props()?.scriptPicker) return this.renderScriptPicker(t);
    const collapsed = narrow();
    const folded = !collapsed && isFolded();
    // Each space's loudest live agent, for its Omnia icon's mark.
    this.spaceStates = getSpaceStates({ agents: listAgents() });
    fitRail("running", { weight: 1 });
    // Each row with its terminal's labels: its rank orders it in its space (groupTerminals.js).
    const labelsOf = new Map(listTerminals().map((x) => [String(x.address), x.labels ?? {}]));
    const rows = getTerminalRows({ panes: listPanes(), spaces: listSpaces() }).map((r) => ({ ...r, labels: labelsOf.get(r.terminal) }));
    const layoutId = getTerminalsLayout(shared(TERMINALS_LAYOUT_STORE));
    const label = getLayoutChoices().find((c) => c.id === layoutId)?.label ?? "";
    const machines = [null, ...new Set(listSpaces().map((s) => s.machine).filter(Boolean))].map((m) => ({ id: m, name: machineName(m) }));
    const groups = groupTerminals({ rows, layout: layoutId, spaces: groupSpaces(), machines });
    this.foldAll = this.getFoldAll(groups);
    const header = h_flex().h(HEADER_PX).flex_none().pl(10).pr(10).gap(8).items_center()
      .child(h_flex().id("running-header").flex_1().min_w(0).h_full().gap(6).items_center().cursor_pointer()
        .on_click(() => toggleSectionFold())
        .child(svg(icon(folded ? "chevron-right" : "chevron")).size(12).flex_none().text_color(t.unknown))
        .child(div().flex_none().text_size(11.5).font_medium().text_color(t.dim).child("Terminals"))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.unknown).child(`· ${label}`)))
      .child(div().id("run-script-button").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
        .cursor_pointer().hover((x) => x.bg(t.hover).text_color(t.foreground)).tooltip("Run script")
        .on_mouse_down("left", (e, cx) => {
          this.scriptAnchor = toPartBox(e);
          cx.stop_propagation();
        })
        .on_click(() => this.openScriptPicker())
        .child(svg(icon("plus")).size(14)))
      .child(div().id("view-button").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
        .cursor_pointer().hover((x) => x.bg(t.hover).text_color(t.foreground)).tooltip("Group terminals")
        .on_mouse_down("left", (e, cx) => {
          this.viewAnchor = toPartBox(e);
          cx.stop_propagation();
        })
        .on_click(() => this.openViewMenu())
        .child(svg(icon("view")).size(14)));
    const body = this.listBody(t, { rows, groups, isCollapsed: collapsed });
    return v_flex().id("running-root").size_full().min_h(0).text_size(13)
      .on_window_mouse_move((e, cx) => this.handleDragMove(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.handleDrop(cx))
      .on_mouse_move((_e, cx) => this.handleDragAway(cx))
      // Anywhere a release does nothing: a not-allowed pointer.
      .when(Boolean(this.drag), (el) => (this.dropAt?.isAllowed ? el.cursor_grabbing() : el.cursor_not_allowed()))
      // Off the list: a release out there drops nowhere.
      .on_hover((hovered, cx) => { if (!hovered) this.handleDragAway(cx); })
      .when(!collapsed, (el) => el.border_t(1).border_color(t.border))
      .when(collapsed, (el) => el.child(h_flex().h(9).flex_none().items_end().justify_center().child(div().w(16).h(1).bg(t.border))))
      .when(!collapsed, (el) => el.child(header))
      .when(!folded && !collapsed, (el) => el.child(v_flex().id("running-list").flex_1().min_h(0).pt(2).pb(10).overflow_y_scrollbar().mode("always").children(body)))
      .when(collapsed, (el) => el.child(v_flex().id("running-list").flex_1().min_h(0).pt(8).pb(10).gap(2).overflow_y_scroll().children(body)));
  }
}
