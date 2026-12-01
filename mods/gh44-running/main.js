// Omnia running: the sidebar's third list, under Agents. Every terminal that runs a program in
// front of its shell (a dev server, docker, a watcher), in any space or machine, with the TCP
// ports it listens on (running.js). Click a row to go to its tab, a port to open it in the
// browser, the pen to rename it, the x to close it (as an agent row's x); right-click for those
// and Stop (ctrl+c, the program ends, its shell stays). Idle shells and agents stay out.
// Ports come from `ps` and `lsof` on this computer, so rows on another machine show none.
// Two views, picked in the header: Running, and Scripts (scripts.js): the package.json scripts of
// the shown space's project (the focused folder's package and the ones above it); a click on one
// runs it in a new tab of that space. Running shows by default while something runs.
// The header's chevron folds the list down to its header (the block's own size in the layout).
// One mod, three copies: the list, the rename box (props().renameRunning) and the row menu
// (props().runningMenu).

import { View, Button, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import {
  panes, spaces, focused, run, hc, exec, readTextFile, theme, shared, setShared, window, layout, openOverlay, closeOverlay, props, notify,
} from "herdr";
import { getRunningRows, parseParents, parseListening, getPortsByTerminal, MAX_PORT_CHIPS } from "./running.js";
import { getPackageDirs, parsePackage, getPackageManager, getScriptCommand, getScriptList, addRecent, isScriptTitle } from "./scripts.js";

const BLOCK_ID = "running";
// Each space's tile color, as the omnia spaces list draws it (it writes them).
const FILLS_STORE = "omnia.space.fills";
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
/** @typedef {"running" | "scripts"} RunningView */
// The header's view tabs: Running and Scripts.
const VIEW_COUNT = 2;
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

// The program's icon from the app's program table, else a small server.
function programIcon(program, color) {
  if (!program?.icon) return svg(icon("server")).size(12).flex_none().text_color(color);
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
    const p = props() ?? {};
    if (p.renameRunning) return this.initRename(p.renameRunning);
    if (p.runningMenu) return;
    this.hovered = null;
    /** @type {RunningView | null} */
    this.view = null; // picked in the header; null: Running while something runs, else Scripts
    this.runningCount = -1; // a new run or one ending puts the view back on its default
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
    void this.refreshPorts(cx);
    cx.timer.every(PORTS_MS, (cx) => { void this.refreshPorts(cx); });
  }

  // Looks only while the window is in front, the list is open and something local runs.
  async refreshPorts(cx) {
    if (!window().active || isFolded()) return;
    const local = getRunningRows({ panes: panes(), spaces: spaces() }).filter((r) => !r.machine);
    if (!local.length) {
      if (Object.keys(this.ports).length) { this.ports = {}; cx.notify(); }
      return;
    }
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
    run("tab.new", { space: project.space, name: script.name, folder: pkg.dir, argv: [shell, "-lic", `${command}; exec ${shell} -l`], focus: false });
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
    const height = MENU_CHROME_PX + MENU_ITEM_PX * (3 + ports.length);
    openOverlay({ mod: "gh44-running", kind: "popup", width: MENU_WIDTH, height, props: { runningMenu: { pane: r.pane, terminal: r.terminal, ports } } });
  }

  renderMenu(t) {
    const p = props();
    const { pane, terminal, ports } = p.runningMenu;
    const close = () => closeOverlay(p.overlay);
    if (!panes().some((x) => x.pane === pane)) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That terminal is gone.");
    const itemCount = 3 + ports.length;
    const item = ({ id, label, name, position, onPick }) => Button.new(`menu-${id}`).h_flex().h(MENU_ITEM_PX).px(8).gap(8).rounded(5).items_center()
      .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.hover))
      .role("menu_item").accessibility_label(label).set_position(position, itemCount)
      .on_click(() => { onPick(); close(); })
      .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(name)).size(13).text_color(t.dim)))
      .child(div().flex_1().truncate().child(label));
    return v_flex().id("running-menu").role("menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .child(item({ id: "rename", label: "Rename", name: "pen", position: 1, onPick: () => this.openRename(pane) }))
      .children(ports.map((port, i) => item({ id: `open-${port}`, label: `Open localhost:${port}`, name: "server", position: i + 2, onPick: () => { void exec("open", [`http://localhost:${port}`]); } })))
      .child(div().my(4).h(1).bg(t.border))
      .child(item({ id: "stop", label: "Stop (ctrl+c)", name: "stop", position: itemCount - 1, onPick: () => { void stopRunning(terminal); } }))
      .child(item({ id: "close", label: "Close", name: "x", position: itemCount, onPick: () => closeRunning(pane) }));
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
        .child(Button.new("rename-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground)).focus((s) => s.text_color(t.foreground)).accessibility_label("Cancel")
          .on_click(() => closeOverlay(props().overlay)).child("Cancel"))
        .child(Button.new("rename-save").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
          .bg(t.solid).text_color(t.solid_foreground).cursor_pointer().hover((s) => s.opacity(0.88)).focus((s) => s.opacity(0.88)).accessibility_label("Save")
          .on_click(() => this.handleRename()).child("Save")));
  }

  iconButton({ t, id, name, tip, onClick }) {
    const raisedLook = (s) => s.bg(t.raised).text_color(t.foreground);
    return Button.new(id).size(20).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(t.dim).hover(raisedLook).focus(raisedLook).tooltip(tip).accessibility_label(tip)
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(); })
      .child(svg(icon(name)).size(12));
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
      ...shown.map((port) => Button.new(`port-${row.pane}-${port}`).flex_none().h(16).px(5).flex().items_center().rounded(4)
        .bg(`${t.ansi4}24`).text_color(t.ansi4).font_family(MONO_FONT).text_size(10.5).cursor_pointer()
        .hover((s) => s.bg(`${t.ansi4}40`)).focus((s) => s.bg(`${t.ansi4}40`)).tooltip(`Open http://localhost:${port}`)
        .role("link").accessibility_label(`Open http://localhost:${port}`)
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); void exec("open", [`http://localhost:${port}`]); })
        .child(`:${port}`)),
      ...(rest.length ? [div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(`+${rest.length}`)] : []),
    ];
  }

  row(t, r) {
    const id = `run-${r.pane}`;
    const isHovered = this.hovered === id;
    const fill = (shared(FILLS_STORE) ?? {})[r.space] ?? t.dim;
    return Button.new(id).h_flex().h(26).mx(6).px(8).gap(7).flex_none().items_center().rounded(6).cursor_pointer()
      .when(r.isFocused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.hover))
      .selected(Boolean(r.isFocused)).accessibility_label(`${r.title}, ${r.spaceName} › ${r.tabName}`)
      .tooltip(`${r.spaceName} › ${r.tabName}${r.cwd ? ` · ${r.cwd}` : ""}`)
      .on_hover((isOn, cx) => this.handleHover({ id, isOn, cx }))
      .on_click(() => run("pane.focus", { pane: r.pane }))
      .on_mouse_down("right", () => this.openMenu(r))
      .child(div().size(8).rounded(2).flex_none().bg(fill))
      .child(programIcon(r.program, r.isFocused ? t.foreground : t.muted))
      .child(div().flex_1().min_w(0).truncate().text_color(r.isFocused ? t.foreground : t.muted).child(r.title))
      .child(div().flex_none().max_w(90).truncate().text_size(11.5).text_color(t.unknown).child(r.spaceName))
      .children(this.portChips(t, r))
      .when(isHovered, (el) => el
        .child(this.iconButton({ t, id: `rename-${r.pane}`, name: "pen", tip: "Rename", onClick: () => this.openRename(r.pane) }))
        .child(this.iconButton({ t, id: `close-${r.pane}`, name: "x", tip: "Close", onClick: () => closeRunning(r.pane) })));
  }

  // A script row, the hub menu's look: the play icon first, then its name and command; a click runs
  // it. A running one shows its dot there instead, goes to its tab on click and has the close button.
  scriptRow(t, { pkg, script, rows, space }) {
    const id = `script-${pkg.dir}-${script.name}`;
    const isHovered = this.hovered === id;
    const running = rows.find((r) => r.space === space && (isScriptTitle({ title: r.title, name: script.name }) || r.tabName === script.name));
    const tip = running ? `Go to ${script.name}` : `Run ${getScriptCommand({ manager: this.manager, name: script.name })}`;
    return Button.new(id).h_flex().h(26).mx(6).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.hover)).tooltip(tip)
      .accessibility_label(running ? `${script.name}, running. ${tip}` : tip)
      .on_hover((isOn, cx) => this.handleHover({ id, isOn, cx }))
      .on_click((_e, cx) => { if (running) run("pane.focus", { pane: running.pane }); else cx.spawn(async (cx) => { await this.runScript({ pkg, script, cx }); }); })
      .child(h_flex().w(11).flex_none().justify_center().child(running
        ? div().size(6).rounded_full().bg(t.ansi2)
        : svg(icon("play")).size(11).text_color(t.accent)))
      .child(div().flex_none().max_w(150).truncate().font_family(MONO_FONT).text_size(12).text_color(running || isHovered ? t.foreground : t.muted).child(script.name))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.unknown).child(running && !isHovered ? "running" : script.command))
      .when(Boolean(running) && isHovered, (el) => el.child(this.iconButton({ t, id: `script-close-${id}`, name: "x", tip: "Close", onClick: () => closeRunning(running.pane) })));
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

  // Header tab: a view's name and its count; the shown one stands out.
  viewTab(t, { view, label, count, shown, position }) {
    const isOn = view === shown;
    return Button.new(`view-${view}`).h_flex().h(22).px(6).gap(5).flex_none().items_center().rounded(5).cursor_pointer()
      .when(isOn, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover))
      .focus((s) => s.bg(isOn ? t.raised : t.hover))
      .role("tab").selected(isOn).set_position(position, VIEW_COUNT)
      .accessibility_label(count === null ? label : `${label}, ${count}`)
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.view = view;
        if (isFolded()) toggleFold();
        cx.notify();
      })
      .child(div().text_size(11.5).font_medium().text_color(isOn ? t.foreground : t.dim).child(label))
      .when(count !== null, (el) => el.child(div().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(count))));
  }

  // The sidebar's rail: one icon per running program, its tab on click.
  compactRow(t, r) {
    return Button.new(`run-${r.pane}`).h_flex().h(26).mx(6).rounded(6).flex_none().items_center().justify_center()
      .when(r.isFocused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.hover)).tooltip(r.title)
      .selected(Boolean(r.isFocused)).accessibility_label(r.title)
      .on_click(() => run("pane.focus", { pane: r.pane }))
      .child(programIcon(r.program, r.isFocused ? t.foreground : t.muted));
  }

  render() {
    const t = theme();
    if (props()?.renameRunning) return this.renderRename(t);
    if (props()?.runningMenu) return this.renderMenu(t);
    const collapsed = narrow();
    const folded = !collapsed && isFolded();
    const rows = getRunningRows({ panes: panes(), spaces: spaces() });
    if (rows.length !== this.runningCount) { this.runningCount = rows.length; this.view = null; }
    /** @type {RunningView} */
    const shown = collapsed ? "running" : (this.view ?? (rows.length ? "running" : "scripts"));
    const scriptCount = this.packages?.reduce((n, pkg) => n + pkg.scripts.length, 0) ?? null;
    const header = Button.new("running-header").h_flex().h(HEADER_PX).flex_none().pl(10).pr(10).gap(2).items_center().cursor_pointer()
      .focus((s) => s.bg(t.hover)).accessibility_label(`Running and scripts, ${folded ? "collapsed" : "expanded"}`)
      .on_click(() => toggleFold())
      .child(svg(icon(folded ? "chevron-right" : "chevron")).size(12).flex_none().mr(2).text_color(t.unknown))
      .child(h_flex().gap(2).items_center().role("tab_list")
        .child(this.viewTab(t, { view: "running", label: "Running", count: rows.length, shown, position: 1 }))
        .child(this.viewTab(t, { view: "scripts", label: "Scripts", count: scriptCount, shown, position: 2 })));
    const body = shown === "scripts"
      ? this.scriptsView(t, rows)
      : rows.length === 0 && !collapsed
        ? [div().px(16).pt(2).text_size(12).text_color(t.dim).child("Nothing running. Dev servers and other programs you start in a terminal show up here.")]
        : rows.map((r) => (collapsed ? this.compactRow(t, r) : this.row(t, r)));
    return v_flex().id("running-root").size_full().min_h(0).bg(t.chrome).border_t(1).border_color(t.border).text_size(13)
      .when(!collapsed, (el) => el.child(header))
      .when(!folded, (el) => el.child(v_flex().id("running-list").flex_1().min_h(0).pb(10).overflow_y_scrollbar().mode("always").children(body)));
  }
}
