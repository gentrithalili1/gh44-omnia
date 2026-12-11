import { View, div, svg, image } from "gpui-kit";
import { Button, h_flex, Scrollbar, ScrollHandle } from "gpui-base";
import { spaces, panes, agents, terminals, focused, run, openOverlay, theme, window, shared, setShared, layout, layoutOptions, settings, exec, nextCommand } from "herdr";
import { getCrewState } from "./crew.js";
import { crewIcon, isOmniaIconsShown } from "./crewIcon.js";
import { SHARED_KEYS } from "./stores.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, railWidth, sidebarMode, sidebarWidthKey, resizeSidebar, rememberWidth, toggleSidebar, hideSidebar, showSidebar } from "./sidebar.js";

// How often spaces without a known repo are looked up; idle once all are known.
const REPO_LOOKUP_MS = 300;

const PANEL_BY_COMMAND = { files: "files", changes: "changes", work: "omnia" };
// The sheet look (Herdr's sheet-tabs): the active tab is a part of the sheet under it, with a foot curving into it.
// Tabs are pills, the height of the panel buttons.
const PILL_HEIGHT = 28;
// Pills sit centered on the sidebar's search field, 11 px down from the bar's top (Herdr's sheet-side top row).
const PILL_TOP = 11;
const PILL_GAP = 4;
const NARROW_TAB_WIDTH = 145;
const COMPACT_ROW_ROOM = 90;

// Shows one side panel tab (files, changes, omnia), or hides the panel when that tab is already shown.
function togglePanel(id) {
  const root = layout();
  const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
  if (panel && !panel.hidden && body?.active === id) run("layout.hide", { id: "panel" });
  else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
}

// An agent's state in a close confirm, as the pane header says it: "Needs you", not "blocked".
const statusWord = (status) => (status === "blocked" ? "Needs you" : status);

// cmd-w: in a tab of several panes (a lead and its agents), only the focused pane closes: closing
// a lead's agent never closes the lead, closing a lead stops its agents (gh44-agents). Asks first
// when an agent runs there: cmd-w is easy to hit.
function closeFocused() {
  const at = focused();
  if (!at?.tab) return;
  const tabPanes = panes().filter((p) => p.tab === at.tab);
  if (!at.pane || tabPanes.length <= 1) { closeTab(at.tab); return; }
  const agent = agents().find((a) => a.pane === at.pane) ?? null;
  if (!agent) { run("pane.close", { pane: at.pane }); return; }
  openOverlay({
    mod: "confirm", kind: "dialog", width: 420, height: 180,
    props: {
      title: "Close this agent's pane?",
      detail: `${agent.title || agent.program.name} (${statusWord(agent.status)}) will stop. ${getTeamNote(agent.address)}`,
      command: { name: "pane.close", args: { pane: at.pane } },
    },
  });
}

// A lead's agents go with it (hc parent or the gh44-agents omnia.lead label; "none" leaves it).
function getTeamNote(lead) {
  const count = terminals().filter((k) => (k.state ?? "live") === "live" && k.labels?.[SHARED_KEYS.leadLabel] !== "none"
    && (k.labels?.[SHARED_KEYS.leadLabel] || k.parent) === lead).length;
  if (count === 0) return "The other panes in this tab stay open.";
  return count === 1 ? "Its agent stops too." : `Its ${count} agents stop too.`;
}

// Closes a tab (default: the focused one). With an agent in it, asks first: cmd-w is easy to hit.
function closeTab(id = focused()?.tab) {
  if (!id) return;
  const inTab = agents().filter((a) => a.tab === id);
  if (inTab.length === 0) { run("tab.close", { id }); return; }
  const space = spaces().find((s) => s.tabs.some((x) => x.id === id));
  const isLast = (space?.tabs.length ?? 0) <= 1;
  const names = inTab.map((a) => `${a.title || a.program.name} (${statusWord(a.status)})`).join(", ");
  openOverlay({
    mod: "confirm", kind: "dialog", width: 420, height: 180,
    props: {
      title: inTab.length === 1 ? "Close tab with an agent?" : `Close tab with ${inTab.length} agents?`,
      detail: `${names} will stop.${isLast ? ` It is the last tab, so ${space.name} closes too.` : ""}`,
      command: { name: "tab.close", args: { id, confirmed: true } },
    },
  });
}

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

export default class Tabs extends View {
  init(_props, cx) {
    this.pressed = null;
    // folder -> where a space there keeps its panel choice: the repo's shared git dir, the same
    // for the main checkout and every worktree, else the folder. Missing while being looked up.
    this.panelKeys = new Map();
    this.lookingUp = new Set();
    cx.timer.every(REPO_LOOKUP_MS, (cx) => this.lookUpRepos(cx));
    // `gh44-omnia-tabs.files` / `.changes` / `.work` in keys.json (cmd-2/3/4): toggle that panel tab.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // `gh44-omnia-tabs.closeTab` (cmd-w): close the focused pane in a tab of several, else the
        // tab; asks first when an agent runs there.
        if (command === "closeTab") closeFocused();
        // `gh44-omnia-tabs.sidebar` (cmd-1): fold the sidebar to its rail and back, like its button.
        if (command === "sidebar") toggleSidebar();
        const id = PANEL_BY_COMMAND[command];
        if (id) togglePanel(id);
        cx.notify();
      }
    });
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // Where a space works: its shown tab's terminals, else any of its terminals, else its folder.
  // A space made at home whose terminals cd into a repo belongs to that repo.
  workFolder(space) {
    const tabIds = new Set((space.tabs ?? []).map((tab) => tab.id));
    const activeTab = (space.tabs ?? []).find((tab) => tab.active)?.id;
    const terminals = panes().filter((p) => tabIds.has(p.tab) && p.cwd);
    return terminals.find((p) => p.tab === activeTab)?.cwd ?? terminals[0]?.cwd ?? space.folder ?? "";
  }

  panelKey(space) {
    return this.panelKeys.get(`${space.machine ?? ""}:${this.workFolder(space)}`);
  }

  lookUpRepos(cx) {
    for (const space of spaces()) {
      const folder = this.workFolder(space);
      const id = `${space.machine ?? ""}:${folder}`;
      if (this.panelKeys.has(id) || this.lookingUp.has(id)) continue;
      this.lookingUp.add(id);
      cx.spawn(async (cx) => {
        let key = `folder:${id}`;
        try {
          const r = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder || undefined, on: space.machine ?? undefined });
          const dir = r.code === 0 ? r.stdout.trim() : "";
          if (dir) key = `repo:${space.machine ?? ""}:${dir}`;
        } catch {
          // Not a repo, or the machine is away: the folder keeps its own choice.
        }
        this.lookingUp.delete(id);
        this.panelKeys.set(id, key);
        cx.notify();
      });
    }
  }

  // The side panel is remembered per repo (main checkout and worktrees together), else per folder:
  // switching shows that choice (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const key = this.panelKey(space);
    if (key === undefined) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      const lastKey = this.lastKey;
      this.space = space.id; this.lastKey = key; this.pending = null;
      // Another space of the same repo: the panel stays as it is.
      if (key === lastKey) return;
      // A choice saved per space before panels were kept per repo still counts.
      const saved = key in this.panels ? this.panels[key] : this.panels[space.id];
      if (!(first && saved === undefined)) {
        const stored = saved ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[key] === now) return;
    this.panels[key] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }


  // Rail or hide, as the layout's Sidebar button option says (sheet-side's toggle reads the same).
  /** @param {any} sidebar the layout's sidebar node */
  syncSidebar(sidebar) {
    const previous = this.sidebarMode;
    const mode = this.sidebarMode = sidebarMode();
    if (!sidebar) return;
    const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    // Only on a switch from rail, or while hidden: a visible sidebar being dragged narrow is the user's.
    if (mode === "hide" && !expanded(width) && (previous === "rail" || sidebar.hidden)) {
      if (previous === "rail" && !sidebar.hidden) hideSidebar();
      const remembered = shared(sidebarWidthKey());
      resizeSidebar(expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    } else if (mode === "rail" && previous === "hide" && sidebar.hidden) {
      if (expanded(width)) setShared(sidebarWidthKey(), width);
      resizeSidebar(railWidth());
      showSidebar();
    }
  }

  render() {
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    const allPanes = panes();
    const root = layout(), sidebar = findNode(root, SIDEBAR.id), w = window();
    rememberWidth(root, sidebar);
    this.syncSidebar(sidebar);
    // With the sidebar gone the sheet would touch the window's edge: give it the same margin as on the right.
    const leftMargin = findNode(root, "sheet-left-margin");
    if (leftMargin && Boolean(leftMargin.hidden) === Boolean(sidebar?.hidden))
      run(sidebar?.hidden ? "layout.show" : "layout.hide", { id: "sheet-left-margin" });
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(0, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 0;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    const enabled = [...(shared("workspace.panels") ?? ["files", "changes"]), "omnia"];
    this.syncPanel(space, panel, body, enabled);

    const windows = w?.platform === "windows";
    const rowWidth = /** @type {number} */ (this.rowWidth ?? Infinity) / settings().zoom;
    const captions = w?.buttons ? 3 * (windows ? 28 : 22) + 2 * 8 + 16 : 0;
    const restore = sidebar?.hidden ? 28 : 0;
    const isIslands = layoutOptions().pane_style === "islands";
    // The last panel button sits a pane gap in; with the sidebar hidden on Islands the cards sit a pane gap in too.
    const paneGap = Number(layoutOptions().pane_gaps) || 4;
    const compact = rowWidth - Math.max(11, lightsPadding) - 12 - captions - restore - 28 < COMPACT_ROW_ROOM;
    // The first tab starts at the pane's edge: on Islands a pane gap in when the sidebar is hidden.
    const left = Math.max(isIslands && sidebar?.hidden ? paneGap : 0, lightsPadding);
    const right = paneGap;
    const captionWidth = w?.buttons && compact ? 3 * 20 + 2 * 4 : captions;
    const tabRoom = rowWidth - left - right - restore - captionWidth - 28;
    // Keep room for the active tab before giving any of it to the panel buttons: labels, then icons only.
    const panelWidths = (enabled.includes("files") ? 64 : 0) + (enabled.includes("changes") ? 86 : 0) + 80;
    const iconWidths = enabled.filter(id => id === "files" || id === "changes" || id === "omnia").length * 32;
    const panelLabels = tabRoom >= 110 + panelWidths;
    const panelIcons = panelLabels || tabRoom >= 110 + iconWidths;
    const tabWidth = tabRoom - (panelLabels ? panelWidths : panelIcons ? iconWidths : 0);
    const narrowTab = tabWidth < NARROW_TAB_WIDTH;

    const stop = (_e, cx) => cx.stop_propagation();
    /** @param {string} id @param {any} icon @param {string} label @param {(e: any, cx: any) => void} action @param {boolean} [round] @param {number} [size] */
    const button = (id, icon, label, action, round = false, size = round ? 22 : 28) => div().id(id).size(size).flex_none().flex().items_center().justify_center()
      .rounded(round ? size / 2 : 6).when(round, el => el.bg(t.raised)).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action).child(icon);
    // Settings › General › Icons' "Use Omnia icons": an agent's tab shows its Omnia icon in its state, in
    // place of its program's icon and the status spinner or dot.
    const isCrew = isOmniaIconsShown();
    const item = (c, i) => {
      const lead = allPanes.find(p => p.tab === c.id && p.program?.agent) ?? allPanes.find(p => p.tab === c.id);
      const program = lead?.program;
      const isCrewTab = isCrew && Boolean(program?.agent);
      const name = label(c, lead);
      const ink = c.active ? t.foreground : t.muted;
      const squeeze = c.active && narrowTab;
      const tab = h_flex().id(`tab-${c.id}`).h(PILL_HEIGHT).px(squeeze ? 4 : 9).gap(squeeze ? 4 : 6).items_center().flex_none().text_size(12.5)
        .rounded(7)
        .when(c.active, el => el.bg(t.selected)
          .when(Number.isFinite(tabWidth), tab => tab.max_w(Math.max(0, tabWidth - (compact ? 0 : 18))).tooltip(name)))
        .hover(s => s.bg(t.hover))
        .text_color(ink)
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from && from !== c.id && shown.some(tab => tab.id === from)) run("tab.move", { id: from, index: i + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(isCrewTab, el => el.child(div().flex_none().opacity(c.active ? 1 : 0.6).child(crewIcon(t, { state: getCrewState(c.status), tier: "tab" }))))
        .when(!isCrewTab && Boolean(program?.icon), el => el.child(div().flex_none().opacity(c.active ? 1 : 0.6)
          .child(program.tint ? svg(program.icon).size(14).text_color(ink) : image(program.icon).size(14))))
        .child(div().min_w(0).max_w(170).truncate().child(name))
        .when(!squeeze && Boolean(c.zoomed), el => el.child(svg("mods/pane/unzoom.svg").size(12).flex_none().text_color(t.accent)))
        .when(!isCrewTab && !squeeze && c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(!isCrewTab && !squeeze && (c.status === "blocked" || c.status === "done"), el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active && !squeeze, el => el.child(div().id(`close-${c.id}`).flex_none().text_color(t.dim).hover(s => s.text_color(ink))
          .accessibility_label("Close tab").tooltip("Close tab")
          .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); closeTab(c.id); }).child(svg("mods/gh44-omnia-tabs/x.svg").size(12))));
      return h_flex().id(`tab-slot-${c.id}`).relative().h_full().items_center().flex_none()
        // A rename or status dot on this or an earlier tab can push the active one out.
        .when(i <= active, el => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .child(tab);
    };
    // isColored: the icon keeps its own colors (Omnia's planet) instead of the text color.
    /** @param {string} id @param {string} label @param {string} icon @param {boolean} [isColored] */
    const panelButton = (id, label, icon, isColored = false) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(28).px(9).gap(6).flex_none().items_center().rounded(7)
        .accessibility_label(label).when(!panelLabels, el => el.tooltip(label))
        .text_size(12.5).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => togglePanel(id)).child(isColored ? image(icon).size(14) : svg(icon).size(14)).when(panelLabels, el => el.child(label));
    };
    /** @param {string} name */
    const windowIcon = name => svg(`mods/gh44-omnia-tabs/win-${name}.svg`).size(windows && !compact ? 16 : 14);
    const captionSize = compact ? 20 : windows ? 28 : 22;
    return h_flex().id("sheet-tab-row").relative().size_full().min_w(0).pl(left).pr(right).pt(PILL_TOP)
      .on_size_change((/** @type {{ width: number }} */ { width }, cx) => {
        if (width === this.rowWidth) return;
        this.rowWidth = width;
        cx.notify();
      })
      .on_window_mouse_move(e => { if (e.pressed_button !== "left") this.pressed = null; })
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => this.wheel(e))
      .when(Boolean(sidebar?.hidden), el => el.child(h_flex().self_center().flex_none().items_center()
        .child(Button.new("restore-sidebar").size(28).flex_none().flex().items_center().justify_center().rounded(6)
          .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).focus(s => s.bg(t.selected))
          .accessibility_label("Show sidebar").tooltip("Show sidebar").on_mouse_down("left", stop)
          .on_click(toggleSidebar).child(svg("mods/workspace-chrome/sidebar.svg").size(15)))))
      .child(div().relative().flex_initial().min_w(0).h_full()
        .child(h_flex().id("tab-scroll").h_full().items_center().gap(PILL_GAP).overflow_x_scroll().track_scroll(this.scroll)
          .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } })
          .children(shown.map(item)))
        .when(shown.length > 0, el => el.child(Scrollbar.horizontal("tab-scroll").viewport_from_layout().absolute().top(6).left(0).right(0).h(9))))
      .child(div().self_center().ml(4).flex_none().flex().items_center()
        .child(button("tab-new", svg("mods/workspace-chrome/plus.svg").size(15), "New tab", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))))
      .child(div().flex_1())
      .child(h_flex().self_center().flex_none().items_center().gap(PILL_GAP)
        .when(panelIcons && enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
        .when(panelIcons, el => el.child(panelButton("omnia", "Omnia", "mods/gh44-omnia/icons/omnia.svg", true)))
        .when(w?.buttons, el => el.child(h_flex().ml(compact ? 0 : 16).gap(compact ? 4 : 8).flex_none()
          .child(button("minimize", windowIcon("min"), "Minimize", () => run("window.minimize"), !windows, captionSize))
          .child(button("maximize", windowIcon(w.maximized ? "restore" : "max"), w.maximized ? "Restore" : "Maximize", () => run("window.maximize"), !windows, captionSize))
          .child(button("close-window", windowIcon("close"), "Close window", () => run("window.close"), !windows, captionSize)))));
  }
}
