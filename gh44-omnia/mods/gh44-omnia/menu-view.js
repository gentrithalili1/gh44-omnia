// The Omnia panel's dropdown menus: the same mod opened as a popup (props().menu) draws a filter's
// options, the Filters popover, a row's ▾ menu and a ticket's "where" step. openMenu opens one under
// the button just pressed. MenuViewMethods is taken as Hub's own in main.js.
import { div, svg } from "gpui-kit";
import { Input, h_flex, v_flex } from "gpui-base";
import { closeOverlay, notify, openOverlay, props, run, setShared, shared, spaces, theme } from "herdr";
import { CLEAR_FILTERS, MONO_FONT, SPINNER_ICON, SPINNER_PERIOD_MS, icon, toAnchor } from "./ui.js";
import { NO_ASSIGNEE } from "./filters.js";
import { ONCALL_MENU_ITEMS, runOncallAction, runSkillOnIssue } from "./oncall/view.js";
import { SAVED_FILTERS_STORE, findActiveSet, getFilterChips, removeFilterSet, suggestSetName } from "./saved-filters.js";
import { SAVE_POPUP_SIZE } from "./filter-save-popup.js";
import { SHARED_KEYS } from "./stores.js";
import { avatarChip } from "./avatars.js";
import { button, optionMark } from "./controls.js";
import { countPicked, currentTab, defaultsFor, getFilters, getRole, getRowSkills, getSavedSets, patchFilters, tabOfStore } from "./panel-data.js";
import { focusAgent } from "./actions.js";
import { getReviewSkills, shortSkill } from "./settings.js";
import { getRowMenu } from "./row-action.js";
import { getRunFor, openRowBox, pending } from "./commands.js";
import { toMessage } from "./guards.js";

const NO_MENU_ROW = -1;
// The menu's search field: ↑↓ move the highlight (wrapping), ↵ picks, Esc closes; typing still searches.
export const PICK_KEYS = [
  { keystroke: "up", action: "pick-prev" },
  { keystroke: "down", action: "pick-next" },
  { keystroke: "enter", action: "pick-enter" },
  { keystroke: "escape", action: "pick-close" },
].map((k) => ({ ...k, context: `${SHARED_KEYS.pickContext} > Input` }));
const MENU_ROW_HEIGHT = 30;
const MENU_PADDING = 12;
// The search field, and its space with the gap under it.
const MENU_SEARCH_FIELD_HEIGHT = 28;
const MENU_SEARCH_HEIGHT = MENU_SEARCH_FIELD_HEIGHT + 8;
const MENU_MAX_HEIGHT = 420;
// A menu separator line: 1px plus 3px above and below.
const MENU_SEPARATOR_HEIGHT = 7;
const MENU_TITLE_HEIGHT = 26;
const MENU_SECTION_TITLE_HEIGHT = 22;
// A multiselect's "3 picked · Clear" line under its options, and with the separator above it.
const MENU_FOOTER_HEIGHT = 30;
const MULTI_FOOTER_HEIGHT = MENU_FOOTER_HEIGHT + MENU_SEPARATOR_HEIGHT;
// A menu row's side padding, and its icons.
const MENU_ROW_PADDING = 8;
const MENU_ICON_SIZE = 13;
// The ✎ and ✕ on a row: a small icon button.
const ROW_BUTTON_SIZE = 18;
const ROW_BUTTON_ICON_SIZE = 11;
// Where a ticket's first run goes, asked until the ticket has a worktree.
const WHERE_OPTIONS = [
  { id: "worktree", label: "New worktree", icon: "branch", isWorktree: true },
  { id: "here", label: "This space", icon: "play", isWorktree: false },
];
const MENU_WIDTH = 240;
const MENU_CENTERED_EXTRA_WIDTH = 120;
// The Filters popover is frameless and this big; its visible box grows with the open section.
const FILTER_POPOVER_WIDTH = 260;
const FILTER_POPOVER_HEIGHT = 580;
const FILTER_OPTIONS_VISIBLE = 7;
// Filters whose options are people, shown with their avatars.
const PEOPLE_FIELDS = ["authors", "assignees"];

// The scope picker's extra group: the saved sets. Saving is in the Filters popover.
export const SAVED_FIELD = "__saved";
// Puts a saved set's scope and filters in place; the search text stays.
/** @param {{ store: string, id: string }} params */
const applySavedSet = ({ store, id }) => {
  const set = getSavedSets(store).find((s) => s.id === id);
  if (set) setShared(store, { ...defaultsFor(store), ...set.filters });
};
/** @param {{ store: string, scopeLabel: string, defs: any[] }} params */
const openSaveFilters = ({ store, scopeLabel, defs }) => {
  const filters = getFilters(store);
  const name = suggestSetName({ scopeLabel, chips: getFilterChips({ defs, filters, defaults: defaultsFor(store) }) });
  openOverlay({ mod: "gh44-omnia", kind: "popup", ...SAVE_POPUP_SIZE, at: "pointer", props: { saveFilters: { tab: tabOfStore(store), filters, name } } });
};

// The panel's select with search, for a setting: the pick (a list when isMulti) lands in
// shared(store).value, where the setting reads it back.
// isPlain: no checkboxes, a check after the picked option; an option's mark (a color dot, a glyph) leads it.
/**
 * @param {{ store: string, title: string, value: string | string[],
 *   options: { value: string, label: string, mark?: import("./controls.js").OptionMark }[], isMulti?: boolean, isPlain?: boolean,
 *   anchor?: import("./ui.js").Anchor | null }} params
 */
export const openSelect = ({ store, title, value, options, isMulti = false, isPlain = false, anchor = null }) => {
  setShared(store, { value });
  openMenu({ store, groups: [{ title, field: "value", isMulti, isPlain, options }], anchor, align: "left" });
};

// Menus open MENU_GAP below the button pressed to open them: its left edge (align "left") or its
// right edge (align "right", for buttons at the panel's right side). Without a box: at the pointer.
const MENU_GAP = 5;
// The menu button pressed last, kept from its mouse down for the click that opens the menu. A
// press with no menu after it (or a menu opened from the keyboard later) goes stale.
const PRESS_FRESH_MS = 1_000;
/** @type {{ anchor: import("./ui.js").Anchor | null, at: number } | null} */
let pressed = null;
/** @param {import("gpui-kit").MouseButtonEvent} e @param {import("gpui-kit").Context} cx */
export const pressMenuButton = (e, cx) => {
  pressed = { anchor: toAnchor(e), at: Date.now() };
  cx.stop_propagation();
};
/** @param {{ anchor: import("./ui.js").Anchor | null, align: "left" | "right", width: number }} params @returns {{ x: number, y: number } | "pointer"} */
const menuSpot = ({ anchor, align, width }) => {
  if (!anchor) return "pointer";
  const x = align === "right" ? anchor.left + anchor.width - width : anchor.left;
  return { x: Math.max(0, x), y: anchor.top + anchor.height + MENU_GAP };
};

// A menu of one multiselect (a filter, a setting): its footer counts the picks and clears them.
/** @param {Record<string, any>} menu */
const isMultiSelect = (menu) => !menu.isFilterList && !menu.skills && (menu.groups ?? []).length === 1 && Boolean(menu.groups[0].isMulti);

export function openMenu(menu) {
  // The box it opens under: its own (a reopened menu keeps it), else the button just pressed.
  const anchor = menu.anchor ?? (pressed && Date.now() - pressed.at < PRESS_FRESH_MS ? pressed.anchor : null);
  pressed = null;
  const align = menu.align ?? "right";
  const groups = menu.groups ?? [];
  const groupRows = groups.reduce((sum, g) => sum + g.options.length + (groups.length > 1 ? 1 : 0), 0);
  const hasSearch = !menu.skills && !menu.isFilterList;
  /** @type {import("./row-action.js").RowMenuSection[]} */
  const sections = menu.sections ?? [];
  const sectionRows = sections.reduce((sum, section) => sum + section.items.length, 0);
  const rows = menu.isFilterList ? groups.length + 1 : sectionRows + groupRows;
  // A row's menu: a line between sections, and their titles.
  const sectionHeight = Math.max(0, sections.length - 1) * MENU_SEPARATOR_HEIGHT + sections.filter((section) => section.title).length * MENU_SECTION_TITLE_HEIGHT;
  const listHeight = Math.max(1, rows) * MENU_ROW_HEIGHT + sectionHeight;
  // A ticket's "where" step (title, the options, Back) opens as its own popup, sized to it.
  const askHeight = MENU_TITLE_HEIGHT + (WHERE_OPTIONS.length + 1) * MENU_ROW_HEIGHT + MENU_SEPARATOR_HEIGHT;
  const footerHeight = isMultiSelect(menu) ? MULTI_FOOTER_HEIGHT : 0;
  const height = menu.askSkill ? askHeight + MENU_PADDING
    : Math.min(MENU_MAX_HEIGHT, listHeight + MENU_PADDING + (hasSearch ? MENU_SEARCH_HEIGHT : 0) + footerHeight);
  if (menu.isFilterList) {
    openOverlay({
      mod: "gh44-omnia", kind: "popup", frame: "none", width: FILTER_POPOVER_WIDTH, height: FILTER_POPOVER_HEIGHT,
      at: menuSpot({ anchor, align, width: FILTER_POPOVER_WIDTH }), props: { menu: { ...menu, anchor } },
    });
    return;
  }
  // A menu opened from the command palette has no button to open under: it opens centered.
  if (menu.isCentered) {
    openOverlay({ mod: "gh44-omnia", kind: "dialog", width: MENU_WIDTH + MENU_CENTERED_EXTRA_WIDTH, height, props: { menu: { ...menu, height } } });
    return;
  }
  openOverlay({ mod: "gh44-omnia", kind: "popup", width: MENU_WIDTH, height, at: menuSpot({ anchor, align, width: MENU_WIDTH }), props: { menu: { ...menu, anchor, height } } });
}

export class MenuViewMethods {
  // Every pickable row registers here, in order, so ↑/↓ and ↵ can reach it.
  registerMenuItem({ onClick, scroll = null }) {
    const index = this.menuItems.length;
    this.menuItems.push({ onClick, scroll });
    return index === this.menuIndex;
  }

  // An action row gets a leading `actionIcon`; a choice row (`isChecked` set) gets a leading checkbox.
  // isDisabled: dimmed, not clickable and skipped by ↑/↓. isLoading: a spinner in place of the icon.
  // onEdit, onRemove: a trailing ✎ and ✕, like a saved filter set's rename and delete. trailingCheck: a ✓ after the label.
  /**
   * @param {{ id: string, label: string, actionIcon?: string | null, iconColor?: string | null, isChecked?: boolean | null,
   *   onClick: (cx: import("gpui-kit").Context) => void, scroll?: { handle: any, index: number } | null, isDisabled?: boolean, isLoading?: boolean,
   *   onRemove?: (() => void) | null, onEdit?: (() => void) | null, hint?: string | null, avatarLogin?: string | null,
   *   optionIcon?: string | null, trailingCheck?: boolean | null, mark?: import("./controls.js").OptionMark | null }} params
   */
  menuRow({ id, label, mark = null, actionIcon = null, optionIcon = null, iconColor = null, isChecked = null, onClick, scroll = null, isDisabled = false, isLoading = false, onRemove = null, onEdit = null, hint = null, avatarLogin = null, trailingCheck = null }) {
    const t = theme();
    if (isDisabled) {
      return h_flex().id(id).h(MENU_ROW_HEIGHT).flex_none().px(MENU_ROW_PADDING).gap(8).items_center().rounded(6).bg(t.popover).text_color(t.dim)
        .child(isLoading
          ? svg(SPINNER_ICON).size(MENU_ICON_SIZE).flex_none().text_color(t.working).spin(SPINNER_PERIOD_MS)
          : svg(icon(actionIcon ?? "x")).size(MENU_ICON_SIZE).flex_none().text_color(t.dim))
        .child(div().flex_1().truncate().child(label));
    }
    const isActive = this.registerMenuItem({ onClick, scroll });
    return h_flex().id(id).h(MENU_ROW_HEIGHT).flex_none().px(MENU_ROW_PADDING).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(isActive ? t.selected : t.popover).text_color(t.foreground).hover((s) => s.bg(t.selected)).on_click((_e, cx) => onClick(cx))
      .when(isChecked !== null, (el) => el.child(svg(icon(isChecked ? "checkbox-checked" : "checkbox")).size(MENU_ICON_SIZE).flex_none().text_color(isChecked ? t.accent : t.dim)))
      .when(Boolean(actionIcon), (el) => el.child(svg(icon(actionIcon)).size(MENU_ICON_SIZE).flex_none().text_color(iconColor ?? t.accent)))
      // An option's own icon (a path from the mod that opened the menu), as its picker part shows it.
      .when(Boolean(optionIcon), (el) => el.child(svg(optionIcon ?? "").size(MENU_ICON_SIZE).flex_none().text_color(iconColor ?? t.dim)))
      .when(mark !== null, (el) => el.child(optionMark(mark ?? { kind: "dot", color: t.input })))
      .when(avatarLogin !== null, (el) => el.child(avatarChip({ id: `${id}-avatar`, login: avatarLogin ?? "", tip: label })))
      .child(div().flex_1().truncate().child(label))
      .when(trailingCheck === true, (el) => el.child(svg(icon("check")).size(MENU_ICON_SIZE).flex_none().text_color(t.accent)))
      // The key that starts it on the selected row.
      .when(Boolean(hint), (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.dim).child(hint)))
      .when(Boolean(onEdit), (el) => el.child(div().id(`${id}-edit`).size(ROW_BUTTON_SIZE).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Rename")
        .on_click((_e, cx) => { cx.stop_propagation(); onEdit?.(); })
        .child(svg(icon("pencil")).size(ROW_BUTTON_ICON_SIZE))))
      .when(Boolean(onRemove), (el) => el.child(div().id(`${id}-remove`).size(ROW_BUTTON_SIZE).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Delete")
        .on_click((_e, cx) => { cx.stop_propagation(); onRemove?.(); cx.notify(); })
        .child(svg(icon("x")).size(ROW_BUTTON_ICON_SIZE))));
  }

  handleMenuKey(e, cx) {
    if (e.key !== "down" && e.key !== "up" && e.key !== "enter" && e.key !== "escape") return;
    cx.stop_propagation();
    this.handleMenuStep(e.key, cx);
  }

  // ↑↓ move the highlight and wrap at the ends (no row yet: ↓ the first, ↑ the last); only
  // pickable rows are registered, so headers and disabled rows are skipped. ↵ picks, Esc closes.
  /** @param {"up" | "down" | "enter" | "escape"} key @param {import("gpui-kit").Context} cx */
  handleMenuStep(key, cx) {
    if (key === "escape") {
      this.closeMenu();
      return;
    }
    const count = this.menuItems.length;
    if (count === 0) return;
    if (key === "enter") {
      this.menuItems[this.menuIndex]?.onClick(cx);
      cx.notify();
      return;
    }
    const step = key === "down" ? 1 : -1;
    const from = this.menuIndex;
    this.menuIndex = from < 0 || from >= count ? (step > 0 ? 0 : count - 1) : (from + step + count) % count;
    const scroll = this.menuItems[this.menuIndex]?.scroll;
    if (scroll) scroll.handle.scroll_to_item(scroll.index);
    cx.notify();
  }

  // Closes the menu after a pick or Esc and says so: a box that opened it from the keyboard takes it back.
  closeMenu() {
    setShared(SHARED_KEYS.pickClosed, { store: props().menu?.store ?? null, at: Date.now() });
    closeOverlay(props().overlay);
  }

  matchesMenuSearch(label) {
    return String(label).toLowerCase().includes(this.menuSearch.value().trim().toLowerCase());
  }

  optionRows({ store, def, scrollHandle }) {
    if (def.field === SAVED_FIELD) return this.savedSetRows({ store });
    const value = getFilters(store)[def.field];
    const isPinned = (o) => def.isMulti && this.pinned.has(`${def.field}:${o.value}`);
    const options = def.options.filter((o) => this.matchesMenuSearch(o.label))
      .sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)));
    if (options.length === 0) return [div().flex_none().px(MENU_ROW_PADDING).py(6).text_color(theme().dim).child(def.options.length ? "No matches" : "No options yet")];
    const firstIndex = this.menuItems.length;
    return options.map((o, i) => {
      const isChecked = def.isMulti ? value.includes(o.value) : value === o.value;
      // A plain list (the repo picker): names only, a check after the picked one.
      if (def.isPlain) {
        return this.menuRow({
          id: `opt-${def.field}-${o.value}`, label: o.label, trailingCheck: isChecked, mark: o.mark ?? null,
          scroll: scrollHandle ? { handle: scrollHandle, index: firstIndex - this.menuListOffset + i } : null,
          onClick: () => { patchFilters({ store, patch: { [def.field]: o.value } }); this.closeMenu(); },
        });
      }
      return this.menuRow({
        // The list's own children: a group title (in a combined menu) may sit before them.
        id: `opt-${def.field}-${o.value}`, label: o.label, isChecked, optionIcon: o.icon ?? null, iconColor: o.iconColor ?? null, 
        avatarLogin: PEOPLE_FIELDS.includes(def.field) && o.value !== NO_ASSIGNEE ? o.value : null,
        scroll: scrollHandle ? { handle: scrollHandle, index: firstIndex - this.menuListOffset + i } : null,
        onClick: () => {
          const next = def.isMulti ? (isChecked ? value.filter((v) => v !== o.value) : [...value, o.value]) : o.value;
          patchFilters({ store, patch: { [def.field]: next } });
          if (!def.isMulti && !props().menu.isFilterList) this.closeMenu();
        },
      });
    });
  }

  // "3 picked · Clear" under a multiselect's options; it stays open while picking.
  /** @param {{ store: string, def: { field: string } }} params */
  multiFooter({ store, def }) {
    const t = theme();
    const count = getFilters(store)[def.field].length;
    return h_flex().id(`multi-footer-${def.field}`).h(MENU_FOOTER_HEIGHT - 4).flex_none().px(MENU_ROW_PADDING).gap(6).items_center().text_size(12)
      .child(div().flex_1().text_color(t.dim).child(count > 0 ? `${count} picked` : "None picked"))
      .when(count > 0, (el) => el.child(div().id(`multi-clear-${def.field}`).px(6).py(2).text_color(t.foreground).cursor_pointer().hover((s) => s.underline())
        .on_click((_e, cx) => { patchFilters({ store, patch: { [def.field]: [] } }); cx.notify(); })
        .child("Clear")));
  }

  // The scope picker's saved sets: ✓ on the one in use, ✎ to rename, ✕ to delete.
  savedSetRows({ store }) {
    // Read fresh, not from the menu's props: a set deleted here leaves the list at once.
    const sets = getSavedSets(store);
    const active = findActiveSet({ sets, filters: getFilters(store), defaults: defaultsFor(store) });
    if (sets.length === 0) return [div().flex_none().px(MENU_ROW_PADDING).py(6).text_color(theme().dim).child("No saved filters")];
    return sets.filter((set) => this.matchesMenuSearch(set.name)).map((set) => this.menuRow({
      id: `saved-${set.id}`, label: `★ ${set.name}`, isChecked: active?.id === set.id,
      onClick: () => { applySavedSet({ store, id: set.id }); closeOverlay(props().overlay); },
      onRemove: () => setShared(SAVED_FILTERS_STORE, removeFilterSet({ saved: shared(SAVED_FILTERS_STORE), tab: tabOfStore(store), id: set.id })),
      onEdit: () => {
        closeOverlay(props().overlay);
        openOverlay({ mod: "gh44-omnia", kind: "popup", ...SAVE_POPUP_SIZE, at: "pointer", props: { saveFilters: { tab: tabOfStore(store), filters: set.filters, name: set.name, editId: set.id } } });
      },
    }));
  }

  // A row's ▾ menu (row-action.js getRowMenu): its sections, a line between them.
  /** @param {Record<string, any>} menu */
  skillRows(menu) {
    const t = theme();
    /** @param {{ skill: string, place: import("./row-action.js").RunPlace, isBackground: boolean }} params */
    const handleSkill = ({ skill, place, isBackground }) => {
      if (openRowBox({ skill, target: menu.target, place, isBackground })) {
        closeOverlay(props().overlay);
        return;
      }
      if (place === "ask") {
        this.switchMenuStep(skill);
        return;
      }
      this.queueStart({ skill, target: menu.target, role: getRole(skill), isWorktree: place === "worktree", isBackground });
    };
    const close = () => closeOverlay(props().overlay);
    // The panel tab the row is on: the panel finds the row there to run on it.
    /** @type {import("./settings.js").PanelTab} */
    const listTab = menu.listTab ?? menu.tab;
    /** @param {string} skill */
    const startOnRow = (skill) => {
      pending.rowStart = { tab: listTab, rowId: menu.rowId, skill };
      close();
      run("gh44-omnia.row-start");
    };
    /** @param {{ label: string, reason?: string | null }} params */
    const withReason = ({ label, reason }) => (reason ? `${label} · ${reason}` : label);
    /** @param {import("./row-action.js").RowMenuItem} item */
    const itemRow = (item) => {
      switch (item.kind) {
        case "skill": {
          // An On-call row's skill runs on its issue, from here.
          if (menu.tab === "oncall") {
            return this.menuRow({
              id: `skill-${item.skill}`, label: shortSkill(item.skill), actionIcon: "play", hint: item.key,
              onClick: () => { runSkillOnIssue({ skill: item.skill, ...menu.oncall }); close(); },
            });
          }
          // An Overview row's skill goes to its agent: no worktree, tab or where to ask about.
          if (menu.isInAgent) {
            return this.menuRow({
              id: `skill-${item.skill}`, label: withReason({ label: shortSkill(item.skill), reason: item.reason }), actionIcon: "play", hint: item.key,
              onClick: () => startOnRow(item.skill),
            });
          }
          const { place, isBackground } = getRunFor({ tab: menu.tab, situation: menu.situation, skill: item.skill, target: menu.target });
          return this.menuRow({
            id: `skill-${item.skill}`, label: withReason({ label: shortSkill(item.skill), reason: item.reason }), actionIcon: place === "worktree" ? "branch" : "play", hint: item.key,
            onClick: () => handleSkill({ skill: item.skill, place, isBackground }),
          });
        }
        case "link": return this.menuRow({
          id: `link-${item.label}`, label: item.label, actionIcon: item.icon, iconColor: t.muted,
          onClick: (cx) => { cx.open_url(item.url); close(); },
        });
        case "copy": return this.menuRow({
          id: `copy-${item.text}`, label: item.label, actionIcon: item.icon, iconColor: t.muted, hint: item.text,
          onClick: (cx) => { cx.write_to_clipboard(item.text); close(); },
        });
        // A page opens from here; the nudge runs gh, so the panel runs it on the row (`gh44-omnia.row-start`).
        case "linkEntry": return this.menuRow({
          id: `entry-${item.entry}`, label: withReason({ label: item.label, reason: item.reason }), actionIcon: item.icon, iconColor: t.muted, hint: item.key,
          onClick: (cx) => {
            if (item.url) {
              cx.open_url(item.url);
              close();
              return;
            }
            startOnRow(item.entry);
          },
        });
        // A re-run writes a file first: the popup stays until it is written, or closing would cancel it.
        // While one is pending (or the AI is on the issue), Re-run spins and can't be clicked again.
        case "oncall": {
          const isTriaging = item.id === "rerun" && Boolean(menu.oncall.isTriaging);
          return this.menuRow({
            id: `oncall-${item.id}`, label: isTriaging ? "Triaging…" : ONCALL_MENU_ITEMS[item.id].label, actionIcon: ONCALL_MENU_ITEMS[item.id].icon,
            iconColor: t.muted, hint: item.key, isDisabled: isTriaging, isLoading: isTriaging,
            onClick: (cx) => {
              cx.spawn(async () => {
                try {
                  await runOncallAction({ action: item.id, decision: menu.oncall.decision, config: menu.oncall.config });
                } catch (error) {
                  notify({ title: `Could not ${ONCALL_MENU_ITEMS[item.id].label.toLowerCase()}`, body: toMessage(error), level: "error" });
                } finally {
                  close();
                }
              });
            },
          });
        }
        case "agent": return this.menuRow({
          id: "agent", label: "Go to agent", actionIcon: "resume", iconColor: t.muted,
          onClick: () => { focusAgent(menu.agent); close(); },
        });
        case "details": return this.menuRow({
          id: "details", label: "Details", actionIcon: "chevron-right", iconColor: t.muted, hint: "space",
          onClick: () => { pending.details = { tab: listTab, rowId: menu.rowId }; close(); run("gh44-omnia.details"); },
        });
        case "editCase": return this.menuRow({
          id: "edit-case", label: "Edit this case", actionIcon: "settings", iconColor: t.muted,
          onClick: () => { pending.caseEdit = { tab: menu.tab, situation: menu.situation }; close(); run("gh44-omnia.edit-case"); },
        });
        // A panel command (`gh44-omnia.oncall-triage`), for a menu that is not a row's.
        case "command": return this.menuRow({
          id: `command-${item.id}`, label: item.label, actionIcon: item.icon, iconColor: t.muted,
          onClick: () => { close(); run(item.command); },
        });
        // An Overview link row's own action (open in its app, copy the link): the panel runs it on the row.
        case "rowAction": return this.menuRow({
          id: `row-action-${item.id}`, label: item.label, actionIcon: item.icon, iconColor: t.muted,
          onClick: () => { pending.rowAction = { tab: listTab, rowId: menu.rowId, action: item.id }; close(); run("gh44-omnia.row-action"); },
        });
        default: {
          /** @type {never} */
          const unknownItem = item;
          return unknownItem;
        }
      }
    };
    /** @type {import("./row-action.js").RowMenuSection[]} */
    const sections = menu.sections ?? [];
    return sections.flatMap((section, index) => [
      ...(index > 0 ? [this.menuSeparator(section.id)] : []),
      ...(section.title ? [div().h(MENU_SECTION_TITLE_HEIGHT).flex_none().px(MENU_ROW_PADDING).pt(4).flex().items_center().text_size(11).font_semibold().text_color(t.dim)
        .child(section.title)] : []),
      ...section.items.map(itemRow),
    ]);
  }

  // A row's ▾ menu: its case's actions first, then the tab's other skills, links, Details and Edit this case.
  // listTab: the shown tab, where the panel finds the row (Overview shows GitHub and Linear rows too).
  // isInAgent: an Overview row with an agent: its skills go to that agent, which is shown already.
  /**
   * @param {{ tab: "github" | "linear", situation: import("./settings.js").Situation, suggested: string[], target: Record<string, any>,
   *   links: ReturnType<typeof import("./github-view.js").toGithubLink>[], agent: ReturnType<typeof import("./data.js").findAgentFor>, pullRequest: import("./settings.js").PullRequestOwner,
   *   rowId: string, entryLinks?: import("./row-action.js").RowLinkEntry[], reason?: string | null, isInAgent?: boolean }} params
   */
  rowMenu({ tab, situation, suggested, target, links, agent, pullRequest, rowId, entryLinks = [], reason = null, isInAgent = false }) {
    const skills = getRowSkills();
    const menuAgent = isInAgent ? null : agent;
    const sections = getRowMenu({
      suggested, list: skills[tab].list, links, hasAgent: Boolean(menuAgent), reviewSkills: getReviewSkills({ skills, tab }), pullRequest, entryLinks, reason,
    });
    return { skills: suggested, sections, target, tab, listTab: currentTab(), isInAgent, situation, rowId, agent: menuAgent ? { space: menuAgent.space, tab: menuAgent.tab } : null };
  }

  // A ticket's first run: "WEB-123 · where should plan run?": New worktree (its branch) / This space
  // (the shown space), then Back.
  askRows({ skill, target }) {
    const t = theme();
    const title = div().h(MENU_TITLE_HEIGHT).flex_none().px(MENU_ROW_PADDING).flex().items_center().text_size(11).text_color(t.muted).truncate()
      .child(`${target.label} · where should ${shortSkill(skill)} run?`);
    const back = this.menuRow({
      id: "where-back", label: "Back", actionIcon: "chevron-left", iconColor: t.muted,
      onClick: () => this.switchMenuStep(null),
    });
    /** @type {Record<string, string | null>} */
    const hints = { worktree: target.folderName ?? target.branch ?? null, here: spaces().find((sp) => sp.active)?.name ?? null };
    return [title, ...WHERE_OPTIONS.map((o) => this.menuRow({
      id: `where-${o.id}`, label: o.label, actionIcon: o.icon, hint: hints[o.id],
      onClick: () => this.queueStart({ skill, target, role: getRole(skill), isWorktree: o.isWorktree }),
    })), this.menuSeparator("back"), back];
  }

  // A popup cannot resize, so the skill list and "where" reopen as their own popup, each sized to fit.
  /** @param {string | null} askSkill */
  switchMenuStep(askSkill) {
    const menu = props().menu;
    closeOverlay(props().overlay);
    openMenu({ ...menu, askSkill });
  }

  menuSeparator(id) {
    return div().id(`sep-${id}`).h(1).flex_none().my(3).bg(theme().border);
  }

  // The panel runs the start (`gh44-omnia.start`): this popup closes, which would cancel its async work.
  queueStart(start) {
    pending.start = start;
    closeOverlay(props().overlay);
    run("gh44-omnia.start");
  }

  // A search shrinks the list, so it scrolls back to the top; a kept offset would show it empty.
  handleMenuSearchChange() {
    this.menuIndex = this.expanded ? this.firstOptionIndex ?? 0 : 0;
    this.optionScroll.scroll_to_item(0);
    this.menuScroll.scroll_to_item(0);
  }

  menuSearchBox() {
    const t = theme();
    return h_flex().h(MENU_SEARCH_FIELD_HEIGHT).flex_none().px(8).gap(6).items_center().rounded(6).border(1).border_color(t.input).bg(t.background)
      .child(svg(icon("search")).size(13).text_color(t.dim))
      .child(Input.new(this.menuSearch).flex_1().text_size(12).text_color(t.foreground))
      .child(this.clearButton({ id: "clear-menu", state: this.menuSearch, onClear: () => this.handleMenuSearchChange() }));
  }

  // The Filters popover: one row per filter; clicking a row opens its options in place (one at a time).
  filterListRows(menu) {
    const t = theme();
    const { store, groups } = menu;
    const total = groups.reduce((sum, def) => sum + countPicked({ store, def }), 0);
    const rows = groups.flatMap((def) => {
      const count = countPicked({ store, def });
      const isOpen = this.expanded === def.field;
      const handleToggle = (cx) => {
        this.expanded = isOpen ? null : def.field;
        this.menuSearch.set_value("");
        this.shouldSelectFirstOption = !isOpen;
        if (!isOpen) this.menuSearch.focus();
        cx.notify();
      };
      const isActive = this.registerMenuItem({ onClick: handleToggle });
      const header = h_flex().id(`fl-${def.field}`).h(MENU_ROW_HEIGHT).flex_none().px(MENU_ROW_PADDING).gap(6).items_center().rounded(6).cursor_pointer()
        .bg(isOpen || isActive ? t.selected : t.popover).text_color(count > 0 || isOpen ? t.foreground : t.muted)
        .hover((s) => s.bg(t.selected).text_color(t.foreground))
        .on_click((_e, cx) => handleToggle(cx))
        .child(h_flex().flex_1().gap(6).items_baseline()
          .child(div().child(def.title))
          .when(count > 0, (el) => el.child(div().font_family(MONO_FONT).text_size(11).text_color(t.dim).child(String(count)))))
        .child(svg(icon(isOpen ? "chevron-up" : "chevron")).size(12));
      if (!isOpen) return [header];
      this.firstOptionIndex = this.menuItems.length;
      if (this.shouldSelectFirstOption) { this.menuIndex = this.firstOptionIndex; this.shouldSelectFirstOption = false; }
      this.menuListOffset = this.firstOptionIndex;
      const options = this.optionRows({ store, def, scrollHandle: this.optionScroll });
      return [header, v_flex().flex_none().pl(8).pt(4).pb(4).gap(4)
        .child(this.menuSearchBox())
        .child(v_flex().id(`fl-list-${def.field}`).h(Math.min(options.length, FILTER_OPTIONS_VISIBLE) * MENU_ROW_HEIGHT).overflow_y_scrollbar().track_scroll(this.optionScroll).children(options))
        .when(Boolean(def.isMulti), (el) => el.child(this.multiFooter({ store, def })))];
    });
    const handleSave = () => {
      closeOverlay(props().overlay);
      openSaveFilters({ store, scopeLabel: menu.saveContext?.scopeLabel ?? "", defs: menu.saveContext?.defs ?? groups });
    };
    // [Clear filters        Save as set…]: Save keeps the filters as a set in the scope picker.
    return [...rows, this.menuSeparator("fl-footer"),
      h_flex().flex_none().h(MENU_FOOTER_HEIGHT).px(4).gap(4).items_center().text_size(12)
        .child(h_flex().id("fl-clear").h(MENU_ROW_HEIGHT - 6).px(6).items_center().rounded(6).text_color(total > 0 ? t.foreground : t.dim)
          .when(total > 0, (el) => el.cursor_pointer().hover((s) => s.bg(t.selected))
            .on_click(() => patchFilters({ store, patch: Object.fromEntries(groups.map((def) => [def.field, defaultsFor(store)[def.field]])) })))
          .child(total > 0 ? CLEAR_FILTERS : "No filters on"))
        .child(div().flex_1())
        .when(total > 0, (el) => el.child(button({ id: "fl-save", label: "Save as set…", onClick: handleSave })))];
  }

  // A ticket's skill without a worktree first asks where to run. The popup view can outlive one
  // opening, so each new overlay starts on its own step (the skill list, or "where" via askSkill).
  resetMenuStep() {
    this.menuOverlay = props().overlay;
    this.askSkill = props().menu.askSkill ?? null;
    // A skill menu opens with no active row, so nothing looks preselected; ↑/↓ picks one.
    this.menuIndex = props().menu.skills && !this.askSkill ? NO_MENU_ROW : 0;
  }

  menuView() {
    const t = theme();
    const menu = props().menu;
    if (props().overlay !== this.menuOverlay) this.resetMenuStep();
    const groups = menu.groups ?? [];
    this.menuItems = [];
    this.menuListOffset = 0;
    if (menu.isFilterList) {
      // Frameless popup: draw the box ourselves, sized to its content.
      return v_flex().id("hub-filters").size_full().text_size(12)
        .track_focus(this.menuHandle).on_key_down((e, cx) => this.handleMenuKey(e, cx))
        .child(v_flex().w_full().flex_none().p(6).gap(1).rounded(8).border(1).border_color(t.border).bg(t.popover).shadow_lg()
          .children(this.filterListRows(menu)));
    }
    const hasSearch = !menu.skills;
    const rows = this.askSkill ? this.askRows({ skill: this.askSkill, target: menu.target })
      : menu.skills ? this.skillRows(menu)
      : groups.filter((def) => groups.length === 1 || def.options.some((o) => this.matchesMenuSearch(o.label))).flatMap((def) => [
        ...(groups.length > 1 && def.title ? [div().flex_none().px(MENU_ROW_PADDING).pt(8).pb(2).text_size(11).font_semibold().text_color(t.dim).child(def.title)] : []),
        ...(groups.length > 1 && !def.title ? [this.menuSeparator(`group-${def.field}`)] : []),
        ...this.optionRows({ store: menu.store, def, scrollHandle: groups.length === 1 ? this.menuScroll : null }),
      ]);
    this.menuIndex = Math.min(this.menuIndex, Math.max(0, this.menuItems.length - 1));
    const isMulti = !this.askSkill && isMultiSelect(menu);
    const listHeight = menu.height - MENU_PADDING - (hasSearch ? MENU_SEARCH_HEIGHT : 0) - (isMulti ? MULTI_FOOTER_HEIGHT : 0);
    return v_flex().id("hub-menu").w_full().bg(t.popover).p(6).gap(4).text_size(12)
      .track_focus(this.menuHandle).on_key_down((e, cx) => this.handleMenuKey(e, cx))
      .key_context(SHARED_KEYS.pickContext)
      .on_action("pick-prev", (_e, cx) => this.handleMenuStep("up", cx))
      .on_action("pick-next", (_e, cx) => this.handleMenuStep("down", cx))
      .on_action("pick-enter", (_e, cx) => this.handleMenuStep("enter", cx))
      .on_action("pick-close", (_e, cx) => this.handleMenuStep("escape", cx))
      .when(hasSearch, (el) => el.child(this.menuSearchBox()))
      .child(v_flex().id("hub-menu-list").h(listHeight).overflow_y_scrollbar().track_scroll(this.menuScroll).children(rows))
      .when(isMulti, (el) => el.child(this.menuSeparator("multi-footer")).child(this.multiFooter({ store: menu.store, def: groups[0] })));
  }
}
