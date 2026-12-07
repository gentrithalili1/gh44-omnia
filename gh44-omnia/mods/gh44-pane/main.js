// Pane headers (the layout's pane frame header): the program's icon, the pane's name, a lead's
// crown, its folder and branch, then ⋯ (Herdr's pane menu), zoom and close, always shown, and the
// agent's status last. Close works like cmd-w: a lead takes its agents with it, after asking.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, terminals, props, run, theme, home, openOverlay } from "herdr";
import { getPaneKind, getPaneTitle, getPaneFolder, isLead } from "./header.js";

const ICONS = "mods/gh44-pane/icons";
const MENU_WIDTH = 200;

/** @param {{ program: any, size: number, color: string }} params */
const programIcon = ({ program, size, color }) => {
  if (!program?.icon) return null;
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(color) : image(program.icon).w(size).h(size).flex_none();
};

// Ink that reads on a program's own background (full-screen programs), from the shipped sheet-pane.
/** @param {{ base: any, background: string }} params */
const getProgramInk = ({ base, background }) => {
  const rgb = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  const linear = (channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
  const ink = (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? 0 : 255;
  const mix = (weight) => `#${rgb.map((channel) => Math.round(channel + (ink - channel) * weight).toString(16).padStart(2, "0")).join("")}`;
  const foreground = mix(1);
  return { ...base, foreground, muted: foreground, dim: mix(0.78), hover: mix(0.12), border: mix(0.18), accent: foreground, working: foreground, blocked: foreground, done: foreground };
};

export default class PaneHeader extends View {
  init() {
    this.isHovered = false;
  }

  /** @param {any} t @param {{ id: string, icon: string, label: string, isShown: boolean, onClick: (cx: any) => void }} params */
  iconButton(t, { id, icon, label, isShown, onClick }) {
    return div().id(id).role("button").accessibility_label(label).tooltip(label)
      .size(22).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(isShown ? t.muted : t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      })
      .child(svg(`${ICONS}/${icon}.svg`).size(14));
  }

  /** @param {{ pane: string, terminal: string | null }} target */
  handleMenu(target) {
    openOverlay({ mod: "menu", kind: "popup", width: MENU_WIDTH, props: { tab: "pane", target } });
  }

  // Through the tabs mod's cmd-w, so a lead's team and the confirm behave the same.
  /** @param {string} pane */
  handleClose(pane) {
    run("pane.focus", { pane });
    run("gh44-omnia-tabs.closeTab");
  }

  render() {
    const paneId = props()?.pane;
    const all = panes();
    const p = all.find((x) => x.pane === paneId);
    if (!p) return div();
    const base = theme();
    const background = p.program_background;
    const t = background ? getProgramInk({ base, background }) : base;
    const labels = p.terminal ? terminals().find((x) => x.address === p.terminal)?.labels : undefined;
    const kind = getPaneKind(p);
    const title = getPaneTitle({ pane: p, labels });
    const folder = getPaneFolder({ cwd: p.cwd, branch: p.branch, home: home() });
    const isActive = p.focused || this.isHovered;
    const icon = programIcon({ program: p.program, size: 14, color: p.focused ? t.foreground : t.dim });
    const status = kind === "agent" ? p.status : null;
    return h_flex()
      .id(`gh44-pane-${paneId}`)
      .size_full()
      .pl(12)
      .pr(6)
      .gap(8)
      .items_center()
      .border_b(1)
      .border_color(t.hover)
      .when(!background, (el) => el.bg(t.background))
      .text_size(12.5)
      .on_hover((isHovered, cx) => {
        this.isHovered = isHovered;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: paneId }))
      .when(Boolean(icon), (el) => el.child(div().flex_none().opacity(p.focused || background ? 1 : 0.7).child(icon)))
      .child(div().flex_none().truncate().max_w(280).font_medium().text_color(p.focused ? t.foreground : t.muted).child(title))
      .when(isLead({ labels }), (el) => el.child(svg(`${ICONS}/crown.svg`).size(12).flex_none().text_color(t.working)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(folder))
      .child(h_flex().flex_none().gap(2).items_center()
        .when(Boolean(p.terminal), (el) => el.child(this.iconButton(t, { id: `gh44-pane-menu-${paneId}`, icon: "dots", label: "Pane menu", isShown: isActive, onClick: () => this.handleMenu({ pane: paneId, terminal: p.terminal }) })))
        .child(this.iconButton(t, { id: `gh44-pane-zoom-${paneId}`, icon: p.zoomed ? "unzoom" : "zoom", label: p.zoomed ? "Show all panes" : "Zoom", isShown: isActive, onClick: () => run("pane.zoom", { pane: paneId }) }))
        .child(this.iconButton(t, { id: `gh44-pane-close-${paneId}`, icon: "x", label: "Close", isShown: isActive, onClick: () => this.handleClose(paneId) })))
      // The agent's status sits last, as in the reference: working, needs you, or done.
      .when(status === "working", (el) => el.child(div().size(22).flex_none().flex().items_center().justify_center().child(svg("mods/workspace-chrome/spinner.svg").size(13).text_color(t.working).spin(900))))
      .when(status === "blocked", (el) => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(`${t.blocked}26`).text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(status === "done", (el) => el.child(div().size(22).flex_none().flex().items_center().justify_center().tooltip("Done").child(svg("mods/workspace-chrome/circle-check.svg").size(15).text_color(t.done))));
  }
}
