// The Settings dialog (slice 6.2, desk.js openSettings, 03 §4.12): a 40px head ("Settings", "Saved
// as you change them", ×), the section nav (180px, darker than the pane) and one section's rows in a
// card, each a label, a description and its control (select, switch, or a key in Keyboard). Every change saves at once
// (io/settings.js writeSetting). Choosing a section swaps only the pane, so the keyboard stays on
// the nav button. Opened with io/settings.js openSettings as a dialog overlay of gh44-desk
// ({ part: "settings" }); the panel pops in (A5) and esc closes it. GitHub, shown while its panel tab is
// on, has a second card: a skill picker per PR type (parts/githubSkillPicker.js), with a reset of those alone.
import { div } from "gpui-kit";
import { v_flex, h_flex, Popup } from "gpui-base";
import { props, closeOverlay, checking, pickFolder } from "herdr";
import {
  SETTINGS_COPY, SETTINGS_NAV, SETTINGS_SECTIONS, getRowDescription, getRowValue, getSectionRows, getShownNav, getShownSettingsTab,
} from "../model/settings.js";
import { iconButton, button, hoverLayer, ringLayer, field, kbd, radioMark, switchControl, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { readStore, writeStore } from "../io/shared.js";
import { setPanelTabOn } from "../io/panel.js";
import { PANEL_TABS, getPanelSettingKey } from "../model/panelTabs.js";
import { readSettings, readAppearance, writeSetting, forgetSettings, SETTINGS_BOX } from "../io/settings.js";
import { loadReposFolder, writeReposFolder } from "../io/newWork.js";
import { NEW_WORK_COPY } from "../model/newWork.js";
import { getChangedTypes } from "../model/githubPicker.js";
import { getGithubType } from "../model/githubTypes.js";
import { readGithubTypes, requestGithubSkills, setGithubChoice } from "../io/github.js";
import { getEscapeKeys } from "./dialogKeys.js";
import { createSkillPicker, skillPicker } from "./githubSkillPicker.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/settings.js").SettingRow} SettingRow */
/** @typedef {import("../model/settings.js").SettingOption} SettingOption */
/** @typedef {import("../model/settings.js").SettingsTab} SettingsTab */

// desk.css .set: the nav is 180 wide.
const NAV_W = 180;
const NAV_ROW_H = 32;
/** @type {Record<string, string>} */
const NAV_ICONS = { general: "gear", sidebar: "sidebar", panel: "panel", github: "github", newwork: "plus", keyboard: "keyboard", appearance: "contrast" };
// Every row of a section's card is at least this high, so rows with and without a description line up.
const CARD_ROW_MIN_H = 44;
// A select's menu: at least this wide; its rows are 28 (--row-h).
const MENU_MIN_W = 160;
// A press outside an open menu closes it; its click on the same select must not reopen it.
const REOPEN_GUARD_MS = 400;
// Controls in one section, at most: each needs a focus handle.
const MAX_CONTROLS = Math.max(...SETTINGS_NAV.map((n) => getSectionRows(n.id).filter((r) => r.control.kind !== "kbd").length));
// The repos folder's path: at most this wide before it truncates.
const FOLDER_W = 220;
const STAGE_KEY = "panel";

const DIALOG_CONTEXT = "DeskSet";
const NAV_CONTEXT = "DeskSetNav";
const MENU_CONTEXT = "DeskSetMenu";
const KEYS = [
  ...getEscapeKeys({ context: DIALOG_CONTEXT, action: "set-close" }),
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
];

/**
 * The dialog's own state, on the view (one dialog per overlay copy).
 * @typedef {{ overlay: string | null, handles: Record<string, any>,
 *   stages: Record<string, "from" | "to">, menu: string | null, menuIndex: number, closedMenu: string | null, closedAt: number,
 *   reposFolder: { status: "loading" } | { status: "success", value: string | null },
 *   skills: import("./githubSkillPicker.js").SkillPickerState }} SetState
 */

/** @param {any} view @returns {SetState | null} */
const stateOf = (view) => view.settingsUi ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "settings") return;
  const p = props() ?? {};
  const names = [...SETTINGS_NAV.map((n) => `nav-${n.id}`), ...Array.from({ length: MAX_CONTROLS }, (_, i) => `ctl-${i}`), "reset", "close", "menu", "root"];
  /** @type {SetState} */
  const set = {
    overlay: typeof p.overlay === "string" ? p.overlay : null,
    handles: Object.fromEntries(names.map((n) => [n, cx.focus_handle()])),
    stages: {}, menu: null, menuIndex: 0, closedMenu: null, closedAt: 0, reposFolder: { status: "loading" }, skills: createSkillPicker({ cx }),
  };
  view.settingsUi = set;
  cx.spawn(async (/** @type {any} */ cx) => {
    set.reposFolder = { status: "success", value: await loadReposFolder() };
    cx.notify();
  });
  cx.bind_keys(KEYS);
  requestGithubSkills();
  set.handles[`nav-${readTab()}`]?.focus();
  enter({ stages: set.stages, key: STAGE_KEY, cx, motion: view.motion });
};

// The dialog went (×, esc): forget its overlay id.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const set = stateOf(view);
  if (set) forgetSettings(set.overlay);
};

/** @returns {SettingsTab} */
const readTab = () => getShownSettingsTab({ tab: readStore("settingsTab"), settings: readStore("settings") });

/** @param {SetState | null} set */
const closeDialog = (set) => {
  if (!set?.overlay) return;
  forgetSettings(set.overlay);
  closeOverlay(set.overlay);
};

// esc: an open menu first, then the dialog.
/** @param {{ set: SetState | null, cx: any }} params */
const handleEscape = ({ set, cx }) => {
  if (!set) return;
  if (set.menu === null && set.skills.open === null) {
    closeDialog(set);
    return;
  }
  const rows = getControlRows(readTab());
  const at = rows.findIndex((r) => r.key === set.menu || (r.control.kind === "skill" && r.control.typeId === set.skills.open));
  set.menu = null;
  set.skills.open = null;
  set.handles[at < 0 ? `nav-${readTab()}` : `ctl-${at}`]?.focus();
  cx.notify();
};

// ── Handlers ──

/** @param {{ view: any, tab: SettingsTab, cx: any }} params */
const handleTab = ({ view, tab, cx }) => {
  const set = stateOf(view);
  writeStore({ name: "settingsTab", value: tab });
  if (set) {
    set.menu = null;
    set.skills.open = null;
    set.handles[`nav-${tab}`]?.focus();
  }
  cx.notify();
};

/** @param {{ view: any, step: number, cx: any }} params */
const handleNavStep = ({ view, step, cx }) => {
  const shown = getShownNav({ settings: readStore("settings") });
  const at = shown.findIndex((n) => n.id === readTab());
  const next = shown[(at + step + shown.length) % shown.length];
  handleTab({ view, tab: next.id, cx });
};

// Tab and ⇧Tab: the shown section's nav button, its controls (GitHub's reset before its skills), then ×.
/** @param {{ view: any, step: number, cx: any }} params */
const handleFocusStep = ({ view, step, cx }) => {
  const set = stateOf(view);
  if (!set) return;
  const controls = getControlRows(readTab()).map((_, i) => `ctl-${i}`);
  if (readTab() === "github") controls.splice(SETTINGS_SECTIONS.github.rows.length, 0, "reset");
  const stops = [`nav-${readTab()}`, ...controls, "close"];
  const at = stops.findIndex((s) => set.handles[s]?.is_focused());
  const next = stops[((at < 0 ? 0 : at) + step + stops.length) % stops.length];
  set.menu = null;
  set.skills.open = null;
  set.handles[next]?.focus();
  cx.notify();
};

/** @param {{ view: any, key: string, value: unknown, cx: any }} params */
const handleChange = ({ view, key, value, cx }) => {
  const panelTab = PANEL_TABS.find((t) => getPanelSettingKey(t.id) === key);
  if (panelTab) setPanelTabOn({ tab: panelTab.id, isOn: value === true });
  else writeSetting({ key, value });
  const set = stateOf(view);
  if (set) set.menu = null;
  cx.notify();
};

// ── Selects ──

/** @param {SettingsTab} tab */
const getControlRows = (tab) => getSectionRows(tab).filter((r) => r.control.kind !== "kbd");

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
// pops under it with a radio per row.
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
      // The keyboard would go with the menu; what the press lands on may still take it.
      set.handles[stop]?.focus();
      cx.notify();
    })
    .children(options.map((option, index) => {
      const id = `set-menu-${key}-${index}`;
      const isChosen = option.value === value;
      const isLit = index === set.menuIndex || isHovered({ ui, id });
      return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .role("menu_item_radio").accessibility_label(option.label).aria_selected(isChosen)
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4)
          .text_size(tokens.type.sm).text_color(c.text).when(isChosen, (/** @type {any} */ b) => b.font_weight(600))
          .child(radioMark({ ui, isOn: isChosen }))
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

// A PR type's skill: the picker of the PR details dialog.
/** @param {{ view: any, ui: Ui, row: SettingRow, typeId: import("../model/githubTypes.js").GithubTypeId, stop: string }} params */
const skillControl = ({ view, ui, row, typeId, stop }) => {
  const set = stateOf(view);
  const type = readGithubTypes().find((t) => t.id === typeId);
  return skillPicker({ id: `set-${row.key}`, ui, picker: set?.skills ?? null, handle: set?.handles[stop], typeId, choice: type?.choice ?? "", options: type?.options ?? [] });
};

// Every PR type back on its own skill; off while they all are.
/** @param {{ view: any, ui: Ui }} params */
const resetSkills = ({ view, ui }) => {
  const handle = stateOf(view)?.handles.reset;
  const changed = getChangedTypes(readGithubTypes());
  const reset = (/** @type {any} */ cx) => {
    for (const { id } of changed) setGithubChoice({ typeId: id, choice: getGithubType(id).defaultSkill });
    cx.notify();
  };
  const el = button({ id: "set-github-reset", ui, label: SETTINGS_COPY.reset, size: "sm", variant: "ghost", isDisabled: changed.length === 0, isFocused: Boolean(handle?.is_focused()), onClick: reset });
  if (!handle) return el;
  return el.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (e.key !== "enter" && e.key !== "space") return;
    cx.stop_propagation();
    reset(cx);
  });
};

// ── Pieces ──

// The nav: 32px buttons with an icon, on the island color so it stands apart from the pane; hover
// surface-hover; the shown one surface-active with a border, bold, its icon in the action color; the
// keyboard ring inside.
/** @param {{ view: any, ui: Ui, tab: SettingsTab }} params */
const nav = ({ view, ui, tab }) => {
  const { tokens, c } = ui;
  const set = stateOf(view);
  const radius = tokens.radius.md;
  return v_flex().id("set-nav").flex_none().w(NAV_W).p(tokens.space.s4).gap(tokens.space.s1).border_r(1).border_color(c.hairline)
    .bg(c.island).rounded_bl(tokens.radius.lg - 1)
    .key_context(NAV_CONTEXT)
    .on_action("set-nav-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleNavStep({ view, step: -1, cx }))
    .on_action("set-nav-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleNavStep({ view, step: 1, cx }))
    .children(getShownNav({ settings: readStore("settings") }).map((n) => {
      const id = `set-nav-${n.id}`;
      const isCurrent = n.id === tab;
      const isHover = isHovered({ ui, id });
      const handle = set?.handles[`nav-${n.id}`];
      let el = div().id(id).relative().h(NAV_ROW_H).w_full().flex_none().rounded(radius).cursor_pointer()
        .child(hoverLayer({ id: `${id}-sel`, ui, isOn: isCurrent, color: c.selected, radius }))
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover && !isCurrent, color: c.hover, radius }))
        .child(ringLayer({ id: `${id}-ring`, ui, isOn: Boolean(handle?.is_focused()), radius }))
        .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4).rounded(radius)
          .border(1).when(isCurrent, (/** @type {any} */ b) => b.border_color(c.border).font_weight(600))
          .text_size(tokens.type.sm).text_color(c.text).whitespace_nowrap()
          .child(icon({ name: NAV_ICONS[n.id], size: tokens.size.icon, color: isCurrent ? c.action : c.textMuted }))
          .child(n.label))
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
// hairline above every row but the card's first.
/** @param {{ view: any, ui: Ui, row: SettingRow, stop: string | null, isFirst: boolean }} params */
const settingRow = ({ view, ui, row, stop, isFirst }) => {
  const { tokens, c } = ui;
  const value = getRowValue({ key: row.key, settings: readSettings(), side: readStore("side"), appearance: readAppearance() });
  const description = getRowDescription({ row, value });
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
      case "skill":
        return skillControl({ view, ui, row, typeId: row.control.typeId, stop: stop ?? "" });
      default:
        throw new Error(`unknown settings control: ${JSON.stringify(row.control)}`);
    }
  };
  return h_flex().id(`set-row-${row.key}`).w_full().items_center().gap(tokens.space.s5).min_h(CARD_ROW_MIN_H).px(tokens.space.s5).py(tokens.space.s4)
    .when(!isFirst, (/** @type {any} */ el) => el.border_t(1).border_color(c.hairline))
    .when(Boolean(row.icon), (/** @type {any} */ el) => el.child(icon({ name: row.icon ?? "", size: tokens.size.iconLg, color: /** @type {Record<string, any>} */ (c)[row.tone ?? "textSubtle"] })))
    .child(v_flex().flex_1().min_w(0)
      .child(div().text_size(tokens.type.base).text_color(c.text).child(row.label))
      .when(Boolean(description), (/** @type {any} */ el) => el.child(div().mt(2).text_size(tokens.type.xs).text_color(c.textMuted).child(description))))
    .child(control());
};

/** @param {{ view: any, ui: Ui, tab: SettingsTab }} params */
const section = ({ view, ui, tab }) => {
  const { tokens, c } = ui;
  const { title, rows, group } = SETTINGS_SECTIONS[tab];
  let n = 0;
  /** @param {{ id: string, rows: SettingRow[] }} params */
  const card = ({ id, rows }) => v_flex().id(id).flex_none().w_full().rounded(tokens.radius.lg).border(1).border_color(c.hairline).bg(c.chrome)
    .children(rows.map((row, i) => {
      const stop = row.control.kind === "kbd" ? null : `ctl-${n++}`;
      return settingRow({ view, ui, row, stop, isFirst: i === 0 });
    }));
  const heading = (/** @type {string} */ text) => div().text_size(tokens.type.md).font_weight(600).text_color(c.text).child(text);
  return v_flex().id(`set-section-${tab}`).flex_1().min_w(0).h_full().overflow_y_scrollbar().py(tokens.space.s6).px(tokens.space.s7)
    .child(heading(title).flex_none().mb(tokens.space.s4))
    .child(card({ id: `set-card-${tab}`, rows }))
    .when(Boolean(group), (/** @type {any} */ el) => el
      .child(h_flex().flex_none().w_full().mt(tokens.space.s6).mb(tokens.space.s4).items_center().gap(tokens.space.s5)
        .child(v_flex().flex_1().min_w(0)
          .child(heading(group?.title ?? "").text_size(tokens.type.base))
          .child(div().mt(2).text_size(tokens.type.xs).text_color(c.textMuted).child(group?.description ?? "")))
        .when(tab === "github", (/** @type {any} */ b) => b.child(resetSkills({ view, ui }))))
      .child(card({ id: `set-card-${tab}-group`, rows: group?.rows ?? [] })));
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

// The panel keeps SETTINGS_BOX's size, whatever its section holds; a window shorter than it shrinks it.
/** @param {{ ui: Ui, children: any[] }} params */
const panelOf = ({ ui, children }) => v_flex().id("set-panel").relative().size_full().bg(ui.c.surface).border(1).border_color(ui.c.border)
  .rounded(ui.tokens.radius.lg).shadow_2xl().overflow_hidden().children(children);

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const set = stateOf(view);
  const isIn = set ? isEntered({ stages: set.stages, key: STAGE_KEY }) : true;
  const root = div().id("set-root").size_full().flex().items_center().justify_center();
  const tab = readTab();
  const panel = panelOf({
    ui,
    children: [
      head({ view, ui, title: SETTINGS_COPY.title, note: SETTINGS_COPY.saved, closeTip: SETTINGS_COPY.close }),
      h_flex().id("set-body").w_full().flex_1().min_h(0).items_stretch()
        .child(nav({ view, ui, tab }))
        .child(section({ view, ui, tab })),
    ],
  });
  return root.key_context(DIALOG_CONTEXT)
    .when(set !== null, (/** @type {any} */ el) => el.track_focus(set?.handles.root))
    .on_action("set-close", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEscape({ set, cx }))
    .on_action("set-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleFocusStep({ view, step: 1, cx }))
    .on_action("set-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleFocusStep({ view, step: -1, cx }))
    .child(pop(div().id("set-pop").relative().w(SETTINGS_BOX.width).h(SETTINGS_BOX.height).max_h_full().child(panel), { isIn, motion: ui.motion }));
};
