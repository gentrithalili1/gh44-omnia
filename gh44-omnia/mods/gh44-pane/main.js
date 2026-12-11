// Pane headers (the layout's pane frame header): the program's icon, the pane's name, a lead's
// crown, its folder and branch, then ⋯ (Herdr's pane menu), zoom and close, always shown, and the
// agent's status last. With Omnia icons on, an agent shows its Omnia icon in its state (a lead's
// wears the crown), as its tab does, in place of the icon, crown and status. Close works like
// cmd-w: a lead takes its agents with it, after asking.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, terminals, props, run, theme, home, openOverlay, exec } from "herdr";
import { getPaneKind, getPaneTitle, getPaneFolder, isLead } from "./header.js";
import { getContextTokens, formatContext } from "./context.js";
import { getCrewState, getCrownGold } from "./crew.js";
import { crewIcon, isOmniaIconsShown } from "./crewIcon.js";

const ICONS = "mods/gh44-pane/icons";
const MENU_WIDTH = 200;
// How often an agent pane reads its context size, and looks again for its session (a /clear starts a new one).
const CONTEXT_MS = 10_000;
const TRANSCRIPT_FIND_MS = 30_000;
const SCRIPT_TIMEOUT_MS = 5_000;
// The program's icon, and its opacity in a pane that isn't focused (the tab bar's).
const ICON_PX = 14;
const IDLE_ICON_OPACITY = 0.6;
// The working spinner: the tab bar's size.
const SPINNER_PX = 12;
// "Needs you": the sidebar's ! tint (gh44-agents NEEDS_ALPHA).
const NEEDS_ALPHA = "40";

// The Claude session running in a Herdr terminal (from gh44-omnia's context/client.js: a mod can't
// import another mod's files). Claude Code keeps sessions/<pid>.json, and its process has
// HC_TERMINAL_ID. Prints the transcript's path, or nothing.
const FIND_TRANSCRIPT = `dir=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
for f in "$dir"/sessions/*.json; do
  [ -f "$f" ] || continue
  grep -q '"kind":"interactive"' "$f" || continue
  pid=$(basename "$f" .json)
  ps eww -o command= -p "$pid" 2>/dev/null | tr ' ' '\\n' | grep -qx "HC_TERMINAL_ID=$1" || continue
  sid=$(sed -n 's/.*"sessionId":"\\([A-Za-z0-9-]*\\)".*/\\1/p' "$f")
  [ -n "$sid" ] && ls "$dir"/projects/*/"$sid".jsonl 2>/dev/null | head -1
  exit 0
done`;
// The transcript's recent main-thread replies.
const READ_TAIL = `tail -c 400000 "$1" | grep '"type":"assistant"' | tail -n 20`;

/** @param {{ script: string, args: string[] }} params @returns {Promise<string | null>} */
const runScript = async ({ script, args }) => {
  try {
    const r = await exec("sh", ["-c", script, "sh", ...args], { timeout: SCRIPT_TIMEOUT_MS });
    return r.code === 0 ? r.stdout : null;
  } catch {
    return null;
  }
};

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
  init(_props, cx) {
    this.isHovered = false;
    /** @type {number | null} */
    this.contextTokens = null;
    /** @type {{ terminal: string, path: string | null, foundAt: number } | null} */
    this.transcript = null;
    this.isReading = false;
    void this.readContext(cx);
    cx.timer.every(CONTEXT_MS, (cx) => void this.readContext(cx));
  }

  // Agents on this computer only: one on another machine (machine/ prefix) has no transcript here.
  async readContext(cx) {
    const p = panes().find((x) => x.pane === props()?.pane);
    const terminal = p && getPaneKind(p) === "agent" && !p.terminal.includes("/") ? p.terminal : null;
    if (!terminal || this.isReading) {
      if (!terminal && this.contextTokens !== null) {
        this.contextTokens = null;
        cx.notify();
      }
      return;
    }
    this.isReading = true;
    try {
      const now = Date.now();
      const kept = this.transcript?.terminal === terminal && now - this.transcript.foundAt < TRANSCRIPT_FIND_MS ? this.transcript : null;
      const path = kept ? kept.path : (await runScript({ script: FIND_TRANSCRIPT, args: [terminal] }))?.trim() || null;
      if (!kept) this.transcript = { terminal, path, foundAt: now };
      const tail = path ? await runScript({ script: READ_TAIL, args: [path] }) : null;
      const tokens = tail === null ? null : getContextTokens(tail.split("\n"));
      if (tokens !== this.contextTokens) {
        this.contextTokens = tokens;
        cx.notify();
      }
    } finally {
      this.isReading = false;
    }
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
    const isCrew = isOmniaIconsShown() && kind === "agent";
    const isLeadPane = isLead({ labels });
    const icon = isCrew
      ? crewIcon(t, { state: getCrewState(p.status), role: isLeadPane ? "lead" : "agent", tier: "tab" })
      : programIcon({ program: p.program, size: ICON_PX, color: p.focused ? t.foreground : t.dim });
    const status = kind === "agent" && !isCrew ? p.status : null;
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
      .when(Boolean(icon), (el) => el.child(div().flex_none().opacity(p.focused || background ? 1 : IDLE_ICON_OPACITY).child(icon)))
      .child(div().flex_none().truncate().max_w(280).font_medium().text_color(p.focused ? t.foreground : t.muted).child(title))
      .when(isLeadPane && !isCrew, (el) => el.child(svg(`${ICONS}/crown.svg`).size(12).flex_none().text_color(background ? t.foreground : getCrownGold(base))))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(folder))
      .when(kind === "agent" && this.contextTokens !== null, (el) => el.child(div().flex_none().pr(4).text_size(12).text_color(t.dim).tooltip("Tokens in the agent's context, from its last reply").child(formatContext(this.contextTokens ?? 0))))
      .child(h_flex().flex_none().gap(2).items_center()
        .when(Boolean(p.terminal), (el) => el.child(this.iconButton(t, { id: `gh44-pane-menu-${paneId}`, icon: "dots", label: "Pane menu", isShown: isActive, onClick: () => this.handleMenu({ pane: paneId, terminal: p.terminal }) })))
        .child(this.iconButton(t, { id: `gh44-pane-zoom-${paneId}`, icon: p.zoomed ? "unzoom" : "zoom", label: p.zoomed ? "Show all panes" : "Zoom", isShown: isActive, onClick: () => run("pane.zoom", { pane: paneId }) }))
        .child(this.iconButton(t, { id: `gh44-pane-close-${paneId}`, icon: "x", label: "Close", isShown: isActive, onClick: () => this.handleClose(paneId) })))
      // The agent's status sits last, as in the reference: working, needs you, or done.
      .when(status === "working", (el) => el.child(div().size(22).flex_none().flex().items_center().justify_center().child(svg("mods/workspace-chrome/spinner.svg").size(SPINNER_PX).text_color(t.working).spin(900))))
      .when(status === "blocked", (el) => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(`${t.blocked}${NEEDS_ALPHA}`).text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(status === "done", (el) => el.child(div().size(22).flex_none().flex().items_center().justify_center().tooltip("Done").child(svg("mods/workspace-chrome/circle-check.svg").size(15).text_color(t.done))));
  }
}
