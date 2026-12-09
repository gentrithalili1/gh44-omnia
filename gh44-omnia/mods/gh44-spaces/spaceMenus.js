// The space menu (props().spaceMenu), the machine menu (props().machineMenu) and the header +'s
// machine pick (props().newSpaceMenu). Methods of the Spaces view (main.js), mixed into its prototype.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, run, openOverlay, closeOverlay, props, shared, setShared } from "herdr";
import { SHARED_KEYS, focusOpenNewAgent } from "./stores.js";
import { getMachineLabel } from "./machineNames.js";
import { openWorktreeDialog } from "./worktreeDialog.js";
import { icon, chromeIcon } from "./spaceParts.js";
import { where } from "./spaceGit.js";

const MENU_WIDTH = 208;
// A menu's popup fits its items: rows of 30, a line of 9 between groups, 5 of padding each side, and the border.
const MENU_ROW = 30;
const MENU_LINE = 9;
const MENU_FRAME = 12;
/** @param {{ rows: number, lines: number }} params */
const getMenuBox = ({ rows, lines }) => ({ width: MENU_WIDTH, height: rows * MENU_ROW + lines * MENU_LINE + MENU_FRAME });
// The agents mod's New agent box: it owns the form and starts Claude.
const NEW_AGENT_BOX = { width: 660 };

export const spaceMenus = {
  // A popup is as tall as its items; height is only the most.
  menu(w) {
    const g = this.git[where(w, panes())] ?? null;
    // A gone folder (a removed worktree) has nothing left to branch from or remove: only Close.
    const isRepo = Boolean(g) && !g.gone;
    const isWorktree = isRepo && Boolean(g.linked);
    // New agent, New tab, (two worktree items), Rename, (Remove worktree), Close; two lines.
    const box = getMenuBox({ rows: 4 + (isRepo ? 2 : 0) + (isWorktree ? 1 : 0), lines: 2 });
    openOverlay({ mod: "gh44-spaces", kind: "popup", ...box, props: { spaceMenu: { id: w.id, isRepo, isWorktree } } });
  },

  // The space's menu: what to start there (an agent, a tab, worktrees), then its name and color, then close.
  renderMenu(t) {
    const { id, isRepo, isWorktree } = props().spaceMenu;
    const w = spaces().find((s) => s.id === id);
    // New and Remove are Herdr's worktree mod; Open is Omnia's, which can also remove from the list.
    const worktree = (action) => openOverlay({ mod: "worktree", kind: "dialog", width: 440, height: 260, props: { space: id, action } });
    const items = [
      { id: "agent-new", label: "New agent", iconPath: chromeIcon("plus"), onPick: () => focusOpenNewAgent({ shared, setShared }) || openOverlay({ mod: "gh44-agents", kind: "dialog", ...NEW_AGENT_BOX, props: { newAgent: { space: id, machine: null, trigger: "spaceMenu" } } }) },
      { id: "tab", label: "New tab", iconPath: chromeIcon("plus"), onPick: () => run("tab.new", { space: id }) },
      ...(isRepo ? [
        { id: "worktree-new", label: "New worktree", iconPath: chromeIcon("git-branch"), onPick: () => worktree("new") },
        { id: "worktree-open", label: "Open worktree", iconPath: chromeIcon("git-branch"), onPick: () => openWorktreeDialog(id) },
      ] : []),
      { id: "rename", label: "Rename and color", iconPath: icon("pen"), onPick: () => w && this.openEdit(w), isApart: true },
      ...(isWorktree ? [{ id: "worktree-remove", label: "Remove worktree", iconPath: chromeIcon("git-branch"), onPick: () => worktree("remove"), isApart: true }] : []),
      { id: "close", label: "Close", iconPath: chromeIcon("x"), onPick: () => run("space.close", { id }), isApart: !isWorktree },
    ];
    return this.menuList(t, "space-menu", items);
  },

  // A machine's right-click menu: a new space or agent there, and its name.
  /** @param {any} t */
  renderMachineMenu(t) {
    const { machine } = props().machineMenu;
    return this.menuList(t, "machine-menu", [
      { id: "space-new", label: "New space", iconPath: chromeIcon("plus"), onPick: () => run("space.new", { machine: machine ?? "" }) },
      { id: "agent-new", label: "New agent", iconPath: chromeIcon("plus"), onPick: () => focusOpenNewAgent({ shared, setShared }) || openOverlay({ mod: "gh44-agents", kind: "dialog", ...NEW_AGENT_BOX, props: { newAgent: { space: null, machine: machine ?? "" } } }) },
      { id: "rename", label: "Rename machine", iconPath: icon("pen"), onPick: () => this.openMachineEdit(machine), isApart: true },
    ]);
  },

  openMachineMenu(machine) {
    openOverlay({ mod: "gh44-spaces", kind: "popup", ...getMenuBox({ rows: 3, lines: 1 }), props: { machineMenu: { machine } } });
  },

  // The header's +: a new space on a connected machine, picked from a menu; straight away when
  // this computer is the only one.
  openNewSpaceMenu() {
    const remote = this.machines.filter((k) => k.state === "connected").map((k) => k.name).sort();
    if (!remote.length) { run("space.new", { machine: "" }); return; }
    openOverlay({ mod: "gh44-spaces", kind: "popup", ...getMenuBox({ rows: remote.length + 1, lines: 0 }), props: { newSpaceMenu: { machines: [null, ...remote] } } });
  },

  /** @param {any} t */
  renderNewSpaceMenu(t) {
    const { machines: onMachines } = props().newSpaceMenu;
    const names = shared(SHARED_KEYS.machineNames);
    return this.menuList(t, "new-space-menu", onMachines.map((/** @type {string | null} */ m) => ({
      id: `new-space-${m ?? "local"}`, label: getMachineLabel({ names, machine: m }).name, iconPath: icon(m ? "server" : "laptop"),
      onPick: () => run("space.new", { machine: m ?? "" }),
    })));
  },

  /** @param {any} t @param {string} id @param {{ id: string, label: string, iconPath: string, onPick: () => void, isApart?: boolean }[]} items */
  menuList(t, id, items) {
    return v_flex().id(id).w_full().p(5).bg(t.popover).text_size(12.8)
      .children(items.map((it) => v_flex()
        .when(Boolean(it.isApart), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`space-menu-${it.id}`).h(30).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
          .cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click(() => { closeOverlay(props().overlay); it.onPick(); })
          .child(svg(it.iconPath).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().child(it.label)))));
  },
};
