// The Settings dialog (slice 6.2, desk.js openSettings, 03 §4.12): a 40px head ("Settings", "Saved
// as you change them", ×), the section nav (180px) and one section's rows, each a label, a
// description and its control (select, switch, or a key in Keyboard). Every change saves at once
// (io/settings.js writeSetting). Choosing a section swaps only the pane, so the keyboard stays on
// the nav button. Opened with io/settings.js openSettings as a dialog overlay of gh44-desk
// ({ part: "settings" }); the panel pops in (A5) and esc closes it.
// The same part draws the stop-the-team question (props confirm: "stopTeam") that closing a lead's
// tab asks with Settings › Closing a lead's tab on "Ask to stop the team".
import { div } from "gpui-kit";
import { v_flex, h_flex, Popup } from "gpui-base";
import { props, closeOverlay, checking, pickFolder } from "herdr";
import {
  SETTINGS_COPY, SETTINGS_NAV, SETTINGS_SECTIONS, STOP_COPY, toSettingsTab, getRowValue,
} from "../model/settings.js";
import { iconButton, button, hoverLayer, ringLayer, field, kbd, switchControl, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld } from "../io/live.js";
import { readSettings, readAppearance, writeSetting, forgetSettings, stopTeam, SETTINGS_BOX } from "../io/settings.js";
import { loadReposFolder, writeReposFolder } from "../io/newWork.js";
import { NEW_WORK_COPY } from "../model/newWork.js";
import { getMember } from "../model/world.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/settings.js").SettingRow} SettingRow */
/** @typedef {import("../model/settings.js").SettingOption} SettingOption */
/** @typedef {import("../model/settings.js").SettingsTab} SettingsTab */

// desk.css dialog.b-dlg and .set: 760 wide, the nav 180, the body at least 440 tall.
const PANEL_W = 760;
const NAV_W = 180;
const BODY_MIN_H = 440;
const CONFIRM_W = 440;
// A select's menu: at least this wide; its rows are 28 (--row-h).
const MENU_MIN_W = 160;
// A press outside an open menu closes it; its click on the same select must not reopen it.
const REOPEN_GUARD_MS = 400;
// Controls in one section, at most (New work has four).
const MAX_CONTROLS = 4;
// The repos folder's path: at most this wide before it truncates.
const FOLDER_W = 220;
const STAGE_KEY = "panel";

const DIALOG_CONTEXT = "DeskSet";
const NAV_CONTEXT = "DeskSetNav";
const MENU_CONTEXT = "DeskSetMenu";
const CONFIRM_CONTEXT = "DeskStop";
const KEYS = [
  { keystroke: "tab", action: "set-next", context: DIALOG_CONTEXT },
  { keystroke: "shift-tab", action: "set-prev", context: DIALOG_CONTEXT },
  { keystroke: "up", action: "set-nav-prev", context: NAV_CONTEXT },
  { keystroke: "down", action: "set-nav-next", context: NAV_CONTEXT },
  ...[
    { keystroke: "up", action: "set-menu-prev" },
    { keystroke: "down", action: "set-menu-next" },
    { keystroke: "enter", action: "set-menu-pick" },
    { keystroke: "space", action: "set-menu-pick" },
    { keystroke: "tab", action: "set-menu-pick" },
    { keystroke: "escape", action: "set-menu-close" },
  ].map((k) => ({ ...k, context: MENU_CONTEXT })),
  { keystroke: "enter", action: "stop-team", context: CONFIRM_CONTEXT },
  { keystroke: "tab", action: "stop-next", context: CONFIRM_CONTEXT },
  { keystroke: "shift-tab", action: "stop-next", context: CONFIRM_CONTEXT },
];

/**
 * The dialog's own state, on the view (one dialog per overlay copy).
 * @typedef {{ overlay: string | null, confirm: { lead: string, name: string } | null, handles: Record<string, any>,
 *   stages: Record<string, "from" | "to">, menu: string | null, menuIndex: number, closedMenu: string | null, closedAt: number,
 *   reposFolder: { status: "loading" } | { status: "success", value: string | null } }} SetState
 */

/** @param {any} view @returns {SetState | null} */
const stateOf = (view) => view.settingsUi ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "settings") return;
  const p = props() ?? {};
  const confirm = p.confirm === "stopTeam" && typeof p.lead === "string" ? { lead: p.lead, name: String(p.name ?? p.lead) } : null;
  const names = [...SETTINGS_NAV.map((n) => `nav-${n.id}`), ...Array.from({ length: MAX_CONTROLS }, (_, i) => `ctl-${i}`), "close", "menu", "keep", "stop"];
  /** @type {SetState} */
  const set = {
    overlay: typeof p.overlay === "string" ? p.overlay : null, confirm,
    handles: Object.fromEntries(names.map((n) => [n, cx.focus_handle()])),
    stages: {}, menu: null, menuIndex: 0, closedMenu: null, closedAt: 0, reposFolder: { status: "loading" },
  };
  view.settingsUi = set;
  cx.spawn(async (/** @type {any} */ cx) => {
    set.reposFolder = { status: "success", value: await loadReposFolder() };
    cx.notify();
  });
  cx.bind_keys(KEYS);
  const first = confirm ? set.handles.stop : set.handles[`nav-${readTab()}`];
  first?.focus();
  enter({ stages: set.stages, key: STAGE_KEY, cx, motion: view.motion });
};

// The dialog went (×, esc): forget its overlay id.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const set = stateOf(view);
  if (set) forgetSettings(set.overlay);
};

/** @returns {SettingsTab} */
const readTab = () => toSettingsTab(readStore("settingsTab"));

/** @param {SetState | null} set */
const closeDialog = (set) => {
  if (!set?.overlay) return;
  forgetSettings(set.overlay);
  closeOverlay(set.overlay);
};

// ── Handlers ──

/** @param {{ view: any, tab: SettingsTab, cx: any }} params */
const handleTab = ({ view, tab, cx }) => {
  const set = stateOf(view);
  writeStore({ name: "settingsTab", value: tab });
  if (set) {
    set.menu = null;
    set.handles[`nav-${tab}`]?.focus();
  }
  cx.notify();
};

/** @param {{ view: any, step: number, cx: any }} params */
const handleNavStep = ({ view, step, cx }) => {
  const at = SETTINGS_NAV.findIndex((n) => n.id === readTab());
  const next = SETTINGS_NAV[(at + step + SETTINGS_NAV.length) % SETTINGS_NAV.length];
  handleTab({ view, tab: next.id, cx });
};

// Tab and ⇧Tab: the shown section's nav button, its controls, then ×.
/** @param {{ view: any, step: number, cx: any }} params */
const handleFocusStep = ({ view, step, cx }) => {
  const set = stateOf(view);
  if (!set) return;
  const controls = getControlRows(readTab()).map((_, i) => `ctl-${i}`);
  const stops = [`nav-${readTab()}`, ...controls, "close"];
  const at = stops.findIndex((s) => set.handles[s]?.is_focused());
  const next = stops[((at < 0 ? 0 : at) + step + stops.length) % stops.length];
  set.menu = null;
  set.handles[next]?.focus();
  cx.notify();
};

/** @param {{ view: any, key: string, value: unknown, cx: any }} params */
const handleChange = ({ view, key, value, cx }) => {
  writeSetting({ key, value });
  const set = stateOf(view);
  if (set) set.menu = null;
  cx.notify();
};

// ── Selects ──

/** @param {SettingsTab} tab */
const getControlRows = (tab) => SETTINGS_SECTIONS[tab].rows.filter((r) => r.control.kind !== "kbd");

/** @param {{ view: any, key: string, options: SettingOption[], value: unknown, cx: any }} params */
const openMenu = ({ view, key, options, value, cx }) => {
  const set = stateOf(view);
  if (!set) return;
  set.menu = key;
  set.menuIndex = Math.max(0, options.findIndex((o) => o.value === value));
  set.handles.menu.focus();
  cx.notify();
};

/** @param {{ view: any, key: string, focus: string, value: string | null, cx: any }} params */
const closeMenu = ({ view, key, focus, value, cx }) => {
  const set = stateOf(view);
  if (!set) return;
  if (value !== null) writeSetting({ key, value });
  set.menu = null;
  set.handles[focus]?.focus();
  cx.notify();
};

// A select (desk.css .b-dlg select): the field look sized to its value, a 12px chevron; its menu
// pops under it with a check on the chosen row.
/** @param {{ view: any, ui: Ui, row: SettingRow, options: SettingOption[], value: unknown, stop: string }} params */
const selectControl = ({ view, ui, row, options, value, stop }) => {
  const { tokens, c } = ui;
  const set = stateOf(view);
  const key = row.key;
  const isOpen = set?.menu === key;
  const handle = set?.handles[stop];
  const id = `set-${key}`;
  const label = options.find((o) => o.value === value)?.label ?? options[0]?.label ?? "";
  let trigger = field({
    id, ui, isFocused: Boolean(handle?.is_focused()) && !isOpen,
    onClick: (cx) => {
      if (set?.closedMenu === key && Date.now() - set.closedAt < REOPEN_GUARD_MS) return;
      if (isOpen) closeMenu({ view, key, focus: stop, value: null, cx });
      else openMenu({ view, key, options, value, cx });
    },
    children: [
      div().whitespace_nowrap().child(label),
      icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted }),
    ],
  });
  if (handle) {
    trigger = trigger.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!["enter", "space", "down"].includes(e.key)) return;
      cx.stop_propagation();
      openMenu({ view, key, options, value, cx });
    });
  }
  return Popup.new(`${id}-popup`, trigger).anchor("top_right")
    .when(isOpen, (/** @type {any} */ el) => el.content(menu({ view, ui, key, options, value, stop })));
};

/** @param {{ view: any, ui: Ui, key: string, options: SettingOption[], value: unknown, stop: string }} params */
const menu = ({ view, ui, key, options, value, stop }) => {
  const { tokens, c } = ui;
  const set = /** @type {SetState} */ (stateOf(view));
  /** @param {number} step @param {any} cx */
  const move = (step, cx) => {
    set.menuIndex = (set.menuIndex + step + options.length) % options.length;
    cx.notify();
  };
  return v_flex().id(`set-menu-${key}`).mt(tokens.space.s2).min_w(MENU_MIN_W).p(tokens.space.s2)
    .bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .key_context(MENU_CONTEXT).track_focus(set.handles.menu)
    .on_action("set-menu-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => move(-1, cx))
    .on_action("set-menu-next", (/** @type {any} */ _e, /** @type {any} */ cx) => move(1, cx))
    .on_action("set-menu-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => closeMenu({ view, key, focus: stop, value: options[set.menuIndex]?.value ?? null, cx }))
    .on_action("set-menu-close", (/** @type {any} */ _e, /** @type {any} */ cx) => closeMenu({ view, key, focus: stop, value: null, cx }))
    .on_mouse_down_out((/** @type {any} */ _e, /** @type {any} */ cx) => {
      set.menu = null;
      set.closedMenu = key;
      set.closedAt = Date.now();
      cx.notify();
    })
    .children(options.map((option, index) => {
      const id = `set-menu-${key}-${index}`;
      const isChosen = option.value === value;
      const isLit = index === set.menuIndex || isHovered({ ui, id });
      return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4)
          .text_size(tokens.type.sm).text_color(c.text).when(isChosen, (/** @type {any} */ b) => b.font_weight(600))
          .child(div().size(tokens.size.icon).flex_none()
            .when(isChosen, (/** @type {any} */ b) => b.child(icon({ name: "check", size: tokens.size.icon, color: c.action }))))
          .child(div().whitespace_nowrap().child(option.label)))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => closeMenu({ view, key, focus: stop, value: option.value, cx })), { ui, id });
    }));
};

// The repos folder (hub/new-agent.json): its path in mono, and a button that picks another with the
// system's folder picker (↵ or space on it too).
/** @param {{ view: any, ui: Ui, stop: string }} params */
const folderControl = ({ view, ui, stop }) => {
  const { tokens, c } = ui;
  const set = stateOf(view);
  const handle = set?.handles[stop];
  const folder = set?.reposFolder.status === "success" ? set.reposFolder.value : null;
  const pick = (/** @type {any} */ cx) => {
    cx.spawn(async (/** @type {any} */ cx) => {
      const picked = await pickFolder({ prompt: "Use this repos folder" }).catch(() => null);
      if (!picked || !set) return;
      const result = await writeReposFolder(picked);
      if (result.status === "success") set.reposFolder = { status: "success", value: result.folder };
      cx.notify();
    });
  };
  let el = button({ id: "set-reposFolder", ui, label: folder ? "Change…" : "Pick folder…", size: "sm", isFocused: Boolean(handle?.is_focused()), onClick: pick });
  if (handle) {
    el = el.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (e.key !== "enter" && e.key !== "space") return;
      cx.stop_propagation();
      pick(cx);
    });
  }
  return h_flex().flex_none().items_center().gap(tokens.space.s4)
    .child(div().max_w(FOLDER_W).truncate().text_size(tokens.type.xs).text_color(folder ? c.textMuted : c.textSubtle)
      .when(Boolean(folder), (/** @type {any} */ b) => b.font_family(ui.mono))
      .child(folder ?? (set?.reposFolder.status === "loading" ? "" : NEW_WORK_COPY.reposFolderUnset)))
    .child(el);
};

// A switch (desk.css .switch, A7) that takes the keyboard: ↵ or space flips it.
/** @param {{ view: any, ui: Ui, row: SettingRow, isOn: boolean, stop: string }} params */
const switchRow = ({ view, ui, row, isOn, stop }) => {
  const { tokens } = ui;
  const handle = stateOf(view)?.handles[stop];
  const id = `set-${row.key}`;
  const flip = (/** @type {any} */ cx) => handleChange({ view, key: row.key, value: !isOn, cx });
  let el = div().id(`${id}-box`).relative().flex_none().rounded(tokens.size.ctlHSm / 2)
    .child(switchControl({ id, ui, isOn, onChange: (_next, cx) => flip(cx) }))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: Boolean(handle?.is_focused()), radius: tokens.size.ctlHSm / 2 }));
  if (handle) {
    el = el.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (e.key !== "enter" && e.key !== "space") return;
      cx.stop_propagation();
      flip(cx);
    });
  }
  return el;
};

// ── Pieces ──

// The nav (desk.css .set nav): 28px buttons, fg-muted; hover surface-hover; the shown one
// surface-active in fg; the keyboard ring inside.
/** @param {{ view: any, ui: Ui, tab: SettingsTab }} params */
const nav = ({ view, ui, tab }) => {
  const { tokens, c } = ui;
  const set = stateOf(view);
  const radius = tokens.radius.sm;
  return v_flex().id("set-nav").flex_none().w(NAV_W).p(tokens.space.s4).gap(tokens.space.s1).border_r(1).border_color(c.hairline)
    .key_context(NAV_CONTEXT)
    .on_action("set-nav-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleNavStep({ view, step: -1, cx }))
    .on_action("set-nav-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleNavStep({ view, step: 1, cx }))
    .children(SETTINGS_NAV.map((n) => {
      const id = `set-nav-${n.id}`;
      const isCurrent = n.id === tab;
      const isHover = isHovered({ ui, id });
      const handle = set?.handles[`nav-${n.id}`];
      let el = div().id(id).relative().h(tokens.size.rowH).w_full().flex_none().rounded(radius).cursor_pointer()
        .child(hoverLayer({ id: `${id}-sel`, ui, isOn: isCurrent, color: c.selected, radius }))
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover && !isCurrent, color: c.hover, radius }))
        .child(ringLayer({ id: `${id}-ring`, ui, isOn: Boolean(handle?.is_focused()), radius }))
        .child(h_flex().relative().size_full().items_center().px(tokens.space.s4)
          .text_size(tokens.type.sm).text_color(isCurrent || isHover ? c.text : c.textMuted).whitespace_nowrap().child(n.label))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleTab({ view, tab: n.id, cx }));
      if (handle) {
        el = el.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
          if (e.key !== "enter" && e.key !== "space") return;
          cx.stop_propagation();
          handleTab({ view, tab: n.id, cx });
        });
      }
      return trackHover(el, { ui, id });
    }));
};

// One row (desk.css .set-row): label and description on the left, the control on the right, a
// hairline under it.
/** @param {{ view: any, ui: Ui, row: SettingRow, stop: string | null }} params */
const settingRow = ({ view, ui, row, stop }) => {
  const { tokens, c } = ui;
  const value = getRowValue({ key: row.key, settings: readSettings(), side: readStore("side"), appearance: readAppearance() });
  /** @returns {any} */
  const control = () => {
    switch (row.control.kind) {
      case "select":
        return selectControl({ view, ui, row, options: row.control.options, value, stop: stop ?? "" });
      case "switch":
        return switchRow({ view, ui, row, isOn: value === true, stop: stop ?? "" });
      case "kbd":
        return kbd({ ui, text: row.control.keys, color: c.textMuted });
      case "folder":
        return folderControl({ view, ui, stop: stop ?? "" });
      default:
        throw new Error(`unknown settings control: ${JSON.stringify(row.control)}`);
    }
  };
  return h_flex().id(`set-row-${row.key}`).w_full().items_center().gap(tokens.space.s5).py(tokens.space.s4).border_b(1).border_color(c.hairline)
    .child(v_flex().flex_1().min_w(0)
      .child(div().text_size(tokens.type.base).text_color(c.text).child(row.label))
      .when(Boolean(row.description), (/** @type {any} */ el) => el.child(div().mt(2).text_size(tokens.type.xs).text_color(c.textMuted).child(row.description))))
    .child(control());
};

/** @param {{ view: any, ui: Ui, tab: SettingsTab }} params */
const section = ({ view, ui, tab }) => {
  const { tokens, c } = ui;
  const { title, rows } = SETTINGS_SECTIONS[tab];
  let n = 0;
  return v_flex().id(`set-section-${tab}`).flex_1().min_w(0).overflow_y_scroll().py(tokens.space.s6).px(tokens.space.s7)
    .child(div().mb(tokens.space.s4).text_size(tokens.type.md).font_weight(600).text_color(c.text).child(title))
    .children(rows.map((row) => {
      const stop = row.control.kind === "kbd" ? null : `ctl-${n++}`;
      return settingRow({ view, ui, row, stop });
    }));
};

// A 40px dialog head (desk.css .dlg-h).
/** @param {{ view: any, ui: Ui, title: string, note?: string | null, closeTip: string }} params */
const head = ({ view, ui, title, note = null, closeTip }) => {
  const { tokens, c } = ui;
  const set = stateOf(view);
  let close = iconButton({ id: "set-close", ui, iconName: "x", size: "sm", idleColor: c.textMuted, tooltip: `${closeTip}  esc`, isFocused: Boolean(set?.handles.close?.is_focused()), onClick: () => closeDialog(set) });
  if (set) {
    close = close.track_focus(set.handles.close).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (e.key !== "enter" && e.key !== "space") return;
      cx.stop_propagation();
      closeDialog(set);
    });
  }
  return h_flex().id("set-head").flex_none().h(tokens.size.headH).w_full().items_center().gap(tokens.space.s4).pl(tokens.space.s6).pr(tokens.space.s5)
    .border_b(1).border_color(c.hairline)
    .child(div().text_size(tokens.type.base).font_weight(600).text_color(c.text).whitespace_nowrap().child(title))
    .when(Boolean(note), (/** @type {any} */ el) => el.child(div().min_w(0).truncate().text_size(tokens.type.sm).text_color(c.textMuted).child(note ?? "")))
    .child(div().flex_1())
    .child(close);
};

/** @param {{ ui: Ui, width: number, children: any[] }} params */
const panelOf = ({ ui, width, children }) => v_flex().id("set-panel").relative().w(width).bg(ui.c.surface).border(1).border_color(ui.c.border)
  .rounded(ui.tokens.radius.lg).shadow_2xl().overflow_hidden().children(children);

// Closing a lead's tab with "Ask to stop the team": Keep running (esc) or Stop the team (↵).
/** @param {{ view: any, ui: Ui }} params */
const confirmPanel = ({ view, ui }) => {
  const { tokens, c } = ui;
  const set = /** @type {SetState} */ (stateOf(view));
  const { lead, name } = /** @type {{ lead: string, name: string }} */ (set.confirm);
  const world = readWorld();
  const n = world.members.filter((m) => m.root === lead && m.id !== lead).length;
  const keep = () => closeDialog(set);
  const stop = () => {
    stopTeam({ lead, name: getMember({ world, id: lead })?.name ?? name });
    closeDialog(set);
  };
  /** @param {string} stopName @param {any} el @param {() => void} onPress */
  const focusable = (stopName, el, onPress) => el.track_focus(set.handles[stopName]).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (e.key !== "enter" && e.key !== "space") return;
    cx.stop_propagation();
    onPress();
  });
  return panelOf({
    ui, width: CONFIRM_W,
    children: [
      head({ view, ui, title: STOP_COPY.title(name), closeTip: STOP_COPY.keep }),
      div().px(tokens.space.s6).py(tokens.space.s5).text_size(tokens.type.sm).line_height(1.55).text_color(c.textMuted).child(STOP_COPY.text({ name, n })),
      h_flex().id("stop-foot").w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s6).pr(tokens.space.s5).py(tokens.space.s4)
        .border_t(1).border_color(c.hairline)
        .child(div().flex_1())
        .child(focusable("keep", button({ id: "stop-keep", ui, label: STOP_COPY.keep, variant: "ghost", kbdText: "esc", isFocused: set.handles.keep.is_focused(), onClick: keep }), keep))
        .child(focusable("stop", button({ id: "stop-team", ui, label: STOP_COPY.stop, variant: "primary", kbdText: "↵", isFocused: set.handles.stop.is_focused(), onClick: stop }), stop)),
    ],
  });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const set = stateOf(view);
  const isIn = set ? isEntered({ stages: set.stages, key: STAGE_KEY }) : true;
  const root = div().id("set-root").size_full().flex().items_center().justify_center();
  if (set?.confirm) {
    const isKeep = set.handles.keep.is_focused();
    return root.key_context(CONFIRM_CONTEXT)
      .on_action("stop-team", () => {
        if (isKeep) closeDialog(set);
        else {
          stopTeam({ lead: /** @type {any} */ (set.confirm).lead, name: /** @type {any} */ (set.confirm).name });
          closeDialog(set);
        }
      })
      .on_action("stop-next", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        (isKeep ? set.handles.stop : set.handles.keep).focus();
        cx.notify();
      })
      .child(pop(div().id("set-pop").relative().child(confirmPanel({ view, ui })), { isIn, motion: ui.motion }));
  }
  const tab = readTab();
  const panel = panelOf({
    ui, width: PANEL_W,
    children: [
      head({ view, ui, title: SETTINGS_COPY.title, note: SETTINGS_COPY.saved, closeTip: SETTINGS_COPY.close }),
      h_flex().id("set-body").w_full().min_h(BODY_MIN_H).max_h(SETTINGS_BOX.height - ui.tokens.size.headH - 2).items_stretch()
        .child(nav({ view, ui, tab }))
        .child(section({ view, ui, tab })),
    ],
  });
  return root.key_context(DIALOG_CONTEXT)
    .on_action("set-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleFocusStep({ view, step: 1, cx }))
    .on_action("set-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleFocusStep({ view, step: -1, cx }))
    .child(pop(div().id("set-pop").relative().child(panel), { isIn, motion: ui.motion }));
};
