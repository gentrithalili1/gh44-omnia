// Omnia terminals: the sidebar's third list, under Agents. Every terminal that is not an agent, in
// any space or machine: running a program in front of its shell (a dev server, docker, a watcher),
// with the TCP ports it listens on, or idle at its prompt (running.js). Click a row to go to its
// tab, a port to open it in the browser; right-click to rename or close it and, while it runs,
// Stop (ctrl+c, the program ends, its shell stays). No hover buttons, as in Spaces and Agents.
// Ports come from `ps` and `lsof` on this computer, so rows on another machine show none.
// The view menu beside "Terminals" picks All, Running, Idle or Scripts (scripts.js) and turns on By
// space (the terminals under one header per space, its Omnia icon and name). Scripts: the
// package.json scripts of the shown space's project (the focused folder's package and the ones
// above it); a click on one runs it in a new tab of that space.
// The header's chevron folds the list down to its header (the block's own size in the layout).
// One mod, four copies: the list, the view menu (props().viewMenu), the rename box
// (props().renameRunning) and the row menu (props().runningMenu).

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import {
  panes, spaces, agents, focused, run, hc, exec, readTextFile, theme, shared, setShared, window, layout, openOverlay, closeOverlay, props, notify,
} from "herdr";
import {
  getTerminalRows, filterTerminalRows, getTerminalFilter, parseParents, parseListening, getPortsByTerminal, MAX_PORT_CHIPS,
  TERMINAL_FILTERS, TERMINAL_FILTER_STORE, TERMINAL_BY_SPACE_STORE, isTerminalsBySpace, groupTerminalRowsBySpace, mixHex, getSpaceFill,
} from "./running.js";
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
// How often the shown project is looked at (its package.json is read again only when it changes).
const PROJECT_MS = 1_000;
const FALLBACK_SHELL = "/bin/sh";
// A script's new pane is looked for this often, this many times, to give it the script's name.
const NEW_PANE_MS = 200;
const NEW_PANE_TRIES = 25;
// A title and one 26px item per filter, a 9px divider, a 24px "Group" title and By space, in 4px padding.
const VIEW_MENU_BOX = { width: 196, height: 197 };
// By space's guide lines, as the agents list draws them: a line down from the space's mark in its colour
// mixed solid into the sidebar, and a rounded elbow into each terminal's icon, ELBOW_GAP before it.
const GUIDE_INDENT = 19;
const GUIDE_X = 2;
const ROW_PX = 26;
const ROW_INSET = 14; // a row's icon start: its mx(6) + px(8)
const ELBOW_GAP = 5;
const ELBOW_RADIUS = 7;
const LINE_W = 1.5;
const LINE_MIX = 0.55;
const RENAME_BOX = { width: 272, height: 112 };
// The row menu: 4px padding around 28px items and one 9px divider.
const MENU_WIDTH = 220;
const MENU_ITEM_PX = 28;
const MENU_CHROME_PX = 8 + 9;
const icon = (name) => `mods/gh44-running/icons/${name}.svg`;
const stop = (_e, cx) => cx.stop_propagation();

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

function toggleFold() {
  const weights = readWeights();
  if (isFolded()) {
    run("layout.resize", { id: BLOCK_ID, weight: weights[BLOCK_ID] ?? 1 });
    return;
  }
  const weight = find(layout(), BLOCK_ID)?.size?.weight;
  if (weight) setShared(WEIGHT_STORE, { ...weights, [BLOCK_ID]: weight });
  run("layout.resize", { id: BLOCK_ID, px: FOLDED_PX });
}

// Settings › General › Icons' "Use Omnia icons" (crew.js, a copy of gh44-agents'): a shell is the comms console.
const isCrewOn = () => isOmniaIconsShown();
// With Omnia icons a row's terminal takes the row tier and its space the inline tier (crew.js CREW_TIERS).

// The program's icon from the app's program table, else a small server (an idle shell: a terminal).
// With Omnia icons a shell is a terminal: bright with a blinking cursor while it runs, dim at its prompt.
function programIcon(program, color, isRunning = false) {
  if (isCrewOn() && program?.shell) {
    const t = theme();
    return familyIcon(t, { kind: "terminal", tier: "row", color: isRunning ? t.foreground : t.dim, isActive: isRunning });
  }
  if (!program?.icon) return svg(icon(program?.shell ? "terminal" : "server")).size(12).flex_none().text_color(color);
  return program.tint ? svg(program.icon).size(12).flex_none().text_color(color) : image(program.icon).w(12).h(12).flex_none();
}

// A name on the pane, which the row shows first; empty: the program's own title again. The tab
// takes the name too when the program is alone in it, so the tab bar matches.
function renameRunning({ pane, name }) {
  const trimmed = name.trim();
  run("pane.rename", { pane, name: trimmed });
  const tab = panes().find((p) => p.pane === pane)?.tab;
  if (tab && panes().filter((p) => p.tab === tab && p.terminal).length === 1) run("tab.rename", { id: tab, name: trimmed });
}

// ctrl+c in the terminal; says so when hc refuses.
async function stopRunning(terminal) {
  try {
    const r = await hc(["keys", terminal, STOP_KEY]);
    if (r.code !== 0) notify({ title: "Could not stop it", body: `hc keys ${terminal}: ${r.stderr || r.stdout}`.trim(), level: "error" });
  } catch (error) {
    notify({ title: "Could not stop it", body: `hc keys ${terminal}: ${error}`, level: "error" });
  }
}

const closeRunning = (pane) => run("pane.close", { pane });

// The shown space's project: where its package.json files are looked for.
function readProject() {
  const space = spaces().find((s) => s.active);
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

export default class Running extends View {
  init(_props, cx) {
    /** @type {Map<string, import("./crew.js").SpaceState>} */
    this.spaceStates = new Map();
    const p = props() ?? {};
    if (p.renameRunning) return this.initRename(p.renameRunning);
    if (p.runningMenu) return;
    if (p.viewMenu) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    this.hovered = null;
    this.projectKey = null;
    // The shown project's packages, nearest first: { dir, label, scripts }; null while reading.
    this.packages = null;
    /** @type {import("./scripts.js").PackageManager} */
    this.manager = "npm";
    this.shells = {}; // machine ("" here) -> its login shell
    this.filterInput = InputState.new({ placeholder: "Filter scripts" });
    this.filterInput.on("change", (_e, cx) => cx.notify());
    this.checkProject(cx);
    cx.timer.every(PROJECT_MS, (cx) => this.checkProject(cx));
    this.ports = {}; // terminal -> listening ports
    this.roots = {}; // terminal -> its own process id (its shell), from hc get
    this.isRefreshingPorts = false; // a slow look is not stacked on by the next tick
    void this.refreshPorts(cx);
    cx.timer.every(PORTS_MS, (cx) => { void this.refreshPorts(cx); });
  }

  // Looks only while the window is in front, the list is open and something local runs.
  async refreshPorts(cx) {
    if (!window().active || isFolded()) return;
    if (this.isRefreshingPorts) return;
    const local = getTerminalRows({ panes: panes(), spaces: spaces() }).filter((r) => r.isRunning && !r.machine);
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
    this.packages = null;
    cx.notify();
    void this.loadProject(project, key, cx);
  }

  // Every package.json from the focused folder up to the project's root, and its manager.
  async loadProject(project, key, cx) {
    if (!project) { this.packages = []; cx.notify(); return; }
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

  // A new tab named after the script, in the package's folder: the script runs in a login shell
  // that stays once it ends, so its output can still be read. Its pane takes the script's name
  // too: a shell running a command sets no title, so Herdr would show the terminal's id.
  async runScript({ pkg, script, cx }) {
    const project = readProject();
    if (!project) return;
    const shell = await this.shellOn(project.machine);
    const command = getScriptCommand({ manager: this.manager, name: script.name });
    const known = new Set(panes().map((p) => p.pane));
    run("tab.new", { space: project.space, name: script.name, folder: pkg.dir, argv: [shell, "-lic", getScriptShellCommand({ command, shell })], focus: false });
    try { localStorage.setItem(recentKey(pkg.dir), JSON.stringify(addRecent({ recent: readRecent(pkg.dir), name: script.name }))); } catch { /* recent is a convenience */ }
    cx.notify();
    const tabIds = () => new Set(spaces().find((s) => s.id === project.space)?.tabs.filter((tab) => tab.name === script.name).map((tab) => tab.id) ?? []);
    for (let i = 0; i < NEW_PANE_TRIES; i++) {
      const tabs = tabIds();
      const pane = panes().find((p) => p.terminal && !known.has(p.pane) && tabs.has(p.tab));
      if (pane) { run("pane.rename", { pane: pane.pane, name: script.name }); return; }
      await cx.sleep(NEW_PANE_MS);
    }
  }

  initRename({ pane }) {
    const current = panes().find((p) => p.pane === pane);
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
    openOverlay({ mod: "gh44-running", kind: "popup", width: MENU_WIDTH, height, props: { runningMenu: { pane: r.pane, terminal: r.terminal, ports, isRunning: r.isRunning } } });
  }

  renderMenu(t) {
    const p = props();
    const { pane, terminal, ports, isRunning } = p.runningMenu;
    const close = () => closeOverlay(p.overlay);
    if (!panes().some((x) => x.pane === pane)) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That terminal is gone.");
    const item = ({ id, label, name, onPick }) => h_flex().id(`menu-${id}`).h(MENU_ITEM_PX).px(8).gap(8).rounded(5).items_center()
      .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => { onPick(); close(); })
      .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(name)).size(13).text_color(t.dim)))
      .child(div().flex_1().truncate().child(label));
    return v_flex().id("running-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .child(item({ id: "rename", label: "Rename", name: "pen", onPick: () => this.openRename(pane) }))
      .children(ports.map((port) => item({ id: `open-${port}`, label: `Open localhost:${port}`, name: "server", onPick: () => { void exec("open", [`http://localhost:${port}`]); } })))
      .child(div().my(4).h(1).bg(t.border))
      .when(isRunning, (el) => el.child(item({ id: "stop", label: "Stop (ctrl+c)", name: "stop", onPick: () => { void stopRunning(terminal); } })))
      .child(item({ id: "close", label: "Close", name: "x", onPick: () => closeRunning(pane) }));
  }

  openRename(pane) {
    openOverlay({ mod: "gh44-running", kind: "popup", ...RENAME_BOX, props: { renameRunning: { pane } } });
  }

  renderRename(t) {
    return v_flex().id("rename-running").size_full().p(10).gap(9).bg(t.popover).text_size(12.5)
      .child(v_flex().gap(4)
        .child(div().text_size(10.5).text_color(t.dim).child("Name"))
        .child(h_flex().h(26).px(8).items_center().rounded(6).border(1).border_color(t.accent).bg(t.background).on_mouse_down("left", stop)
          .child(Input.new(this.nameInput).flex_1().text_size(12.5).text_color(t.foreground))))
      .child(h_flex().mt(2).gap(6).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child("↵ save · empty: its own title"))
        .child(div().id("rename-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => closeOverlay(props().overlay)).child("Cancel"))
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

  // isGrouped: under its space's header, so without the space's mark and name.
  row(t, r, { isGrouped = false } = {}) {
    const id = `run-${r.pane}`;
    return h_flex().id(id).h(ROW_PX).mx(6).px(8).gap(7).flex_none().items_center().rounded(6).cursor_pointer()
      .when(r.isFocused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .tooltip(`${r.spaceName} › ${r.tabName}${r.cwd ? ` · ${r.cwd}` : ""}`)
      .on_click(() => run("pane.focus", { pane: r.pane }))
      .on_mouse_down("right", () => this.openMenu(r))
      .when(!isGrouped, (el) => el.child(this.spaceMark(t, r.space)))
      .child(programIcon(r.program, r.isFocused ? t.foreground : t.muted, r.isRunning))
      .child(div().flex_1().min_w(0).truncate().text_color(r.isFocused ? t.foreground : r.isRunning ? t.muted : t.dim).child(r.title))
      .when(!isGrouped, (el) => el.child(div().flex_none().max_w(90).truncate().text_size(11.5).text_color(t.unknown).child(r.spaceName)))
      .children(this.portChips(t, r));
  }

  // A space's mark: with Omnia icons its square in its colour with its status mark, at the size the
  // spaces list draws it; else a small square in its colour.
  /** @param {any} t @param {string} space */
  spaceMark(t, space) {
    const fill = this.spaceFill(t, space);
    return isCrewOn()
      ? familyIcon(t, { kind: "space", tier: "row", color: fill, spaceState: this.spaceStates.get(space) })
      : h_flex().size(16).flex_none().items_center().justify_center().child(div().size(8).rounded(2).bg(fill));
  }

  // A space's colour, as the spaces list picks it; dim until it has one.
  /** @param {any} t @param {string} space @returns {`#${string}`} */
  spaceFill(t, space) {
    return getSpaceFill({ saved: shared(SHARED_KEYS.spaceFills), space, fallback: t.dim });
  }

  // By space: a space's header (its mark, name and count; a click selects it), then its terminals on
  // its guide line; the line ends at the last one.
  /** @param {any} t @param {import("./running.js").TerminalSpaceGroup} g */
  spaceGroup(t, g) {
    const line = mixHex(this.spaceFill(t, g.space), t.chrome, LINE_MIX);
    const header = h_flex().id(`run-space-${g.space}`).h(26).mt(4).mx(6).px(8).gap(7).flex_none().items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("space.select", { id: g.space }))
      .child(this.spaceMark(t, g.space))
      .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground).child(g.spaceName))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(g.rows.length)));
    const kids = v_flex().ml(GUIDE_INDENT).children(g.rows.map((r, i) => v_flex().relative()
      .child(this.row(t, r, { isGrouped: true }))
      .when(i < g.rows.length - 1, (el) => el.child(div().absolute().left(GUIDE_X).top(4).bottom(0).w(LINE_W).bg(line)))
      .child(div().absolute().left(GUIDE_X).top(0).w(ROW_INSET - ELBOW_GAP - GUIDE_X).h(ROW_PX / 2)
        .border_l(LINE_W).border_b(LINE_W).border_color(line).rounded_bl(ELBOW_RADIUS))));
    return [header, kids];
  }

  // A script row, the hub menu's look: the play icon first, then its name and command; a click runs
  // it. A running one shows its dot there instead, goes to its tab on click and right-clicks to its terminal's menu.
  scriptRow(t, { pkg, script, rows, space }) {
    const id = `script-${pkg.dir}-${script.name}`;
    const isHovered = this.hovered === id;
    const running = rows.find((r) => r.space === space && (isScriptTitle({ title: r.title, name: script.name }) || r.tabName === script.name));
    const tip = running ? `Go to ${script.name}` : `Run ${getScriptCommand({ manager: this.manager, name: script.name })}`;
    return h_flex().id(id).h(26).mx(6).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(tip)
      .on_hover((isOn, cx) => this.handleHover({ id, isOn, cx }))
      .on_click((_e, cx) => { if (running) run("pane.focus", { pane: running.pane }); else cx.spawn(async (cx) => { await this.runScript({ pkg, script, cx }); }); })
      .when(Boolean(running), (el) => el.on_mouse_down("right", () => running && this.openMenu(running)))
      .child(h_flex().w(11).flex_none().justify_center().child(running
        ? div().size(6).rounded_full().bg(t.ansi2)
        : svg(icon("play")).size(11).text_color(t.accent)))
      .child(div().flex_none().max_w(150).truncate().font_family(MONO_FONT).text_size(12).text_color(running || isHovered ? t.foreground : t.muted).child(script.name))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.unknown).child(running && !isHovered ? "running" : script.command));
  }

  scriptsView(t, rows) {
    const project = readProject();
    if (this.packages === null) return [div().px(16).pt(2).text_size(12).text_color(t.dim).child("Reading package.json…")];
    if (!this.packages.length) {
      const where = project?.cwd || project?.root || "this space";
      return [div().px(16).pt(2).text_size(12).text_color(t.dim).child(`No package.json scripts in ${where}.`)];
    }
    const filter = this.filterInput.value();
    const isGrouped = this.packages.length > 1;
    const sectionTitle = (text) => div().px(14).pt(6).pb(2).text_size(10.5).text_color(t.unknown).truncate().child(text);
    return [
      h_flex().h(26).mx(6).mb(4).px(8).flex_none().items_center().rounded(6).border(1).border_color(t.border).bg(t.background)
        .child(Input.new(this.filterInput).flex_1().text_size(12).text_color(t.foreground)),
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

  // The view menu, as the agents list's: a titled list, a check on the current filter.
  // ⌃1 to ⌃4 pick one while it is open.
  renderViewMenu(t) {
    const current = getTerminalFilter(shared(TERMINAL_FILTER_STORE));
    const isBySpace = isTerminalsBySpace(shared(TERMINAL_BY_SPACE_STORE));
    const pick = (id) => {
      setShared(TERMINAL_FILTER_STORE, id);
      if (isFolded()) toggleFold();
      closeOverlay(props().overlay);
    };
    return v_flex().id("view-menu").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        const n = Number(e.key);
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (n >= 1 && n <= TERMINAL_FILTERS.length) pick(TERMINAL_FILTERS[n - 1].id);
        cx.stop_propagation();
      })
      .child(div().px(8).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).child("Show"))
      .children(TERMINAL_FILTERS.map((f, i) => h_flex().id(`view-${f.id}`).h(26).px(8).gap(8).items_center().rounded(5).text_color(t.foreground)
        .cursor_pointer().hover((x) => x.bg(t.hover))
        .on_click(() => pick(f.id))
        .child(h_flex().w(14).flex_none().justify_center().when(f.id === current, (el) => el.child(svg(icon("tick")).size(13).text_color(t.accent))))
        .child(div().flex_1().child(f.label))
        .child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(`⌃${i + 1}`))))
      .child(div().h(9).flex_none().flex().items_center().child(div().w_full().h(1).bg(t.border)))
      .child(div().px(8).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).child("Group"))
      .child(h_flex().id("view-by-space").h(26).px(8).gap(8).items_center().rounded(5).text_color(t.foreground)
        .cursor_pointer().hover((x) => x.bg(t.hover))
        .on_click(() => { setShared(TERMINAL_BY_SPACE_STORE, !isBySpace); closeOverlay(props().overlay); })
        .child(h_flex().w(14).flex_none().justify_center().when(isBySpace, (el) => el.child(svg(icon("tick")).size(13).text_color(t.accent))))
        .child(div().flex_1().child("By space")));
  }

  // Opens the view menu under the view button (its box comes from its mouse down).
  openViewMenu() {
    const box = this.viewAnchor;
    const at = box ? { x: Math.max(0, box.left + box.width - VIEW_MENU_BOX.width), y: box.top + box.height + 4 } : "pointer";
    openOverlay({ mod: "gh44-running", kind: "popup", ...VIEW_MENU_BOX, at, props: { viewMenu: true } });
  }

  // The sidebar's rail: one icon per terminal, its tab on click.
  compactRow(t, r) {
    return h_flex().flex_none().justify_center().child(h_flex().id(`run-${r.pane}`).relative().size(RAIL_CELL - 2).rounded(7).flex_none().items_center().justify_center()
      .when(r.isFocused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover)).tooltip(r.title)
      .on_click(() => run("pane.focus", { pane: r.pane }))
      .child(programIcon(r.program, r.isFocused ? t.foreground : t.muted, r.isRunning))
      .when(r.isRunning, (el) => el.child(div().absolute().right(4).bottom(5).size(6).rounded(3).bg(t.ansi2))));
  }

  // What an empty list says, per filter.
  /** @param {import("./running.js").TerminalFilter} filter */
  emptyText(filter) {
    switch (filter) {
      case "all": return "No terminals open. Shells and the programs you start in them show up here.";
      case "running": return "Nothing running. Dev servers and other programs you start in a terminal show up here.";
      case "idle": return "No idle terminals.";
      case "scripts": return "";
      default: {
        /** @type {never} */
        const unknown = filter;
        return String(unknown);
      }
    }
  }

  // The terminals a filter shows: the rail's icons, by space, or flat; what's empty says so.
  /** @param {any} t @param {{ rows: import("./running.js").RunningRow[], filter: import("./running.js").TerminalFilter, isCollapsed: boolean, isBySpace: boolean }} params */
  terminalsView(t, { rows, filter, isCollapsed, isBySpace }) {
    if (isCollapsed) return rows.map((r) => this.compactRow(t, r));
    if (rows.length === 0) return [div().px(16).pt(2).text_size(12).text_color(t.dim).child(this.emptyText(filter))];
    if (isBySpace) return groupTerminalRowsBySpace({ rows }).flatMap((g) => this.spaceGroup(t, g));
    return rows.map((r) => this.row(t, r));
  }

  render() {
    const t = theme();
    if (props()?.renameRunning) return this.renderRename(t);
    if (props()?.runningMenu) return this.renderMenu(t);
    if (props()?.viewMenu) return this.renderViewMenu(t);
    const collapsed = narrow();
    const folded = !collapsed && isFolded();
    // Each space's loudest live agent, for its Omnia icon's mark.
    this.spaceStates = getSpaceStates({ agents: agents() });
    fitRail("running", { weight: 1 });
    const all = getTerminalRows({ panes: panes(), spaces: spaces() });
    const saved = getTerminalFilter(shared(TERMINAL_FILTER_STORE));
    // The rail has no room for scripts: it shows every terminal then.
    const filter = collapsed && saved === "scripts" ? "all" : saved;
    const rows = filterTerminalRows({ rows: all, filter });
    const isBySpace = isTerminalsBySpace(shared(TERMINAL_BY_SPACE_STORE));
    const label = `${TERMINAL_FILTERS.find((f) => f.id === filter)?.label ?? ""}${isBySpace && filter !== "scripts" ? " by space" : ""}`;
    const count = filter === "scripts" ? this.packages?.reduce((n, pkg) => n + pkg.scripts.length, 0) ?? null : rows.length;
    const header = h_flex().h(HEADER_PX).flex_none().pl(10).pr(10).gap(8).items_center()
      .child(h_flex().id("running-header").flex_1().min_w(0).h_full().gap(6).items_center().cursor_pointer()
        .on_click(() => toggleFold())
        .child(svg(icon(folded ? "chevron-right" : "chevron")).size(12).flex_none().text_color(t.unknown))
        .child(div().flex_none().text_size(11.5).font_medium().text_color(t.dim).child("Terminals"))
        .child(div().flex_none().text_size(11.5).text_color(t.unknown).child(`· ${label}`))
        .when(count !== null, (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(count)))))
      .child(div().id("view-button").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
        .cursor_pointer().hover((x) => x.bg(t.hover).text_color(t.foreground)).tooltip("Show terminals")
        .on_mouse_down("left", (e, cx) => {
          this.viewAnchor = e.local_position && e.bounds ? { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height } : null;
          cx.stop_propagation();
        })
        .on_click(() => this.openViewMenu())
        .child(svg(icon("view")).size(14)));
    const body = filter === "scripts"
      ? this.scriptsView(t, all.filter((r) => r.isRunning))
      : this.terminalsView(t, { rows, filter, isCollapsed: collapsed, isBySpace });
    return v_flex().id("running-root").size_full().min_h(0).text_size(13)
      .when(!collapsed, (el) => el.border_t(1).border_color(t.border))
      .when(collapsed, (el) => el.child(h_flex().h(9).flex_none().items_end().justify_center().child(div().w(16).h(1).bg(t.border))))
      .when(!collapsed, (el) => el.child(header))
      .when(!folded && !collapsed, (el) => el.child(v_flex().id("running-list").flex_1().min_h(0).pb(10).overflow_y_scrollbar().mode("always").children(body)))
      .when(collapsed, (el) => el.child(v_flex().id("running-list").flex_1().min_h(0).pt(8).pb(10).gap(2).overflow_y_scroll().children(body)));
  }
}
