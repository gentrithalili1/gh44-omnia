// The sidebar's filters: the button's dropdown (Name contains, then Status, Space, Lead and Machine,
// one open at a time) and the chips of what is on, each opening its own list. The menus and chips are
// the GitHub tab's (parts/newWorkSelect.js, parts/filterChips.js); model/sideFilters.js says what is in them.
import { div } from "gpui-kit";
import { h_flex, Input, InputState, Popup, ScrollHandle } from "gpui-base";
import { checking } from "herdr";
import { icon } from "../ui/icons.js";
import { iconButton } from "../ui/kit.js";
import { readStore } from "../io/shared.js";
import { readInput, readWorld } from "../io/live.js";
import { putOnStage } from "../io/stage.js";
import { openShellTab } from "../io/tabs.js";
import { openNewWork } from "../io/newWork.js";
import { readSearchState, writeSearchState, clearSearch } from "../io/search.js";
import { saveSearchAsView } from "../io/views.js";
import { writeTreeFocus } from "../io/tree.js";
import { takeTokens } from "../model/rules.js";
import { getSearchResults } from "../model/search.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { getFirstIndex, stepFoot, stepOption } from "../model/githubMenus.js";
import {
  NAME_CHIP, SIDE_FILTER_ACTIONS, SIDE_FILTER_COPY, clearSideField, countPicks, countSideFilters, getFirstMatch, getSideChips, getSideFilterDefs, getSideFilterMenu,
  getSideOptions, hasSideSearch, isSideField, togglePick,
} from "../model/sideFilters.js";
import { accordionMenu, selectMenu } from "./newWorkSelect.js";
import { chipLine, filterChip } from "./filterChips.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/search.js").SearchState} SearchState */
/** @typedef {import("../model/sideFilters.js").SideField} SideField */
/** @typedef {import("../model/sideFilters.js").SideFilterDef} SideFilterDef */
/**
 * The open menu. kind "chip": one filter's own list. field: that filter, or the open section. index:
 * the highlight, -1 while the keyboard is in Name contains. pinned: the rules as it opened. foot: Clear
 * has the keyboard.
 * @typedef {{ kind: "filters" | "chip", field: SideField | null, index: number, pinned: import("../model/rules.js").Rule[], foot: "clear" | null }} SideMenu
 */
/**
 * name: the Name contains field; options: the open list's search; ask: the last searchAsk handled;
 * closedKey, closedAt: the menu a press beside it closed; rows, ports: the tree's rows and the terminals' ports, for ↵.
 * @typedef {{ name: any, options: any, handle: any, scroll: any, chipScroll: any, isNameFocused: boolean, ask: number, menu: SideMenu | null,
 *   closedKey: string | null, closedAt: number, chipsDrawn: string, isSyncing: boolean, rows: import("../model/sidebar.js").SidebarRow[], ports: Record<string, number[]> }} SideFilterState
 */

const MENU_W = { filters: 260, chip: 240 };
// A press outside an open menu closes it; its click on the same button must not reopen it.
const REOPEN_GUARD_MS = 400;
// An ask (omnia.desk.searchAsk) older than this is history.
const ASK_FRESH_MS = 3000;

/** @returns {SideFilterState} */
export const emptySideFilters = () => ({
  name: null, options: null, handle: null, scroll: null, chipScroll: null, isNameFocused: false, ask: 0, menu: null, closedKey: null, closedAt: 0, chipsDrawn: "",
  isSyncing: false, rows: [], ports: {},
});

/** @param {{ sf: SideFilterState, cx: any }} params */
export const initSideFilters = ({ sf, cx }) => {
  sf.name = InputState.new({ value: readSearchState().query });
  sf.options = InputState.new({ value: "" });
  sf.handle = cx.focus_handle();
  sf.scroll = ScrollHandle.new();
  sf.chipScroll = ScrollHandle.new();
  sf.name.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => handleNameChange({ sf, cx }));
  sf.name.on("focus", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    sf.isNameFocused = true;
    if (sf.menu) sf.menu.index = -1;
    // The keyboard left the tree: ⌥↑ ⌥↓ step rows again (06 change 134).
    if (readStore("treeFocus") !== null) writeTreeFocus(null);
    cx.notify();
  });
  sf.name.on("blur", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    sf.isNameFocused = false;
    cx.notify();
  });
  sf.options.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => handleOptionSearch({ sf, cx }));
};

/** @param {SideFilterState} sf */
export const isSideFiltersOpen = (sf) => sf.menu !== null;

/** @param {{ kind: SideMenu["kind"], field?: string | null }} params */
const keyOf = ({ kind, field = null }) => (kind === "chip" ? `chip:${field}` : kind);

const readDefs = () => getSideFilterDefs({ world: readWorld(), tokens: readSearchState().tokens });

/** @param {{ sf: SideFilterState, menu: SideMenu }} params */
const readMenu = ({ sf, menu }) => getSideFilterMenu({
  defs: readDefs(), search: readSearchState(), open: menu.field, query: sf.options.value(), pinned: menu.pinned, isMerged: String(readStore("side")) === "merged",
});

/** @param {{ sf: SideFilterState, def: SideFilterDef, menu: SideMenu }} params */
const readOptions = ({ sf, def, menu }) => getSideOptions({ def, tokens: readSearchState().tokens, pinned: menu.pinned, query: sf.options.value() });

// ── Name contains ──

// Typing: a token followed by a space (is:needs) becomes a pick; the rest is the name.
/** @param {{ sf: SideFilterState, cx: any, isAll?: boolean }} params @returns {boolean} whether a token was taken */
const handleNameChange = ({ sf, cx, isAll = false }) => {
  const taken = takeTokens({ text: sf.name.value(), tokens: readSearchState().tokens, isAll, world: readWorld() });
  if (taken.isChanged) sf.name.set_value(taken.text);
  writeSearchState({ query: taken.text.trim(), tokens: taken.tokens });
  if (sf.menu) sf.menu.index = -1;
  cx.notify();
  return taken.isChanged;
};

// ↵ in it: a typed token becomes a pick, else the first result opens; with none, plain text starts New work.
/** @param {{ sf: SideFilterState, cx: any }} params */
const handleNameEnter = ({ sf, cx }) => {
  if (handleNameChange({ sf, cx, isAll: true })) return;
  const { query, tokens } = readSearchState();
  if (!query && tokens.length === 0) return;
  const results = getSearchResults({ world: readWorld(), terminals: getDeskTerminals(readInput()), ports: sf.ports, search: { query, tokens } });
  const first = getFirstMatch({ results, rows: sf.rows, query });
  if (!first && (!query || tokens.length > 0)) return;
  sf.menu = null;
  sf.name.set_value("");
  sf.name.blur();
  clearSearch();
  if (first?.kind === "agent") putOnStage({ id: first.id });
  else if (first) openShellTab({ term: first.id });
  else openNewWork({ text: query });
  cx.notify();
};

// ── Opening and closing ──

// The keyboard on the open list: in its search, when it has one.
/** @param {{ sf: SideFilterState, menu: SideMenu }} params */
const focusList = ({ sf, menu }) => {
  const def = readDefs().find((d) => d.field === menu.field);
  menu.foot = null;
  if (def && hasSideSearch(def)) sf.options.focus();
  else sf.handle.focus();
};

/** @param {{ sf: SideFilterState, kind: SideMenu["kind"], field?: SideField | null, isSelect?: boolean, cx: any }} params */
const openMenu = ({ sf, kind, field = null, isSelect = false, cx }) => {
  /** @type {SideMenu} */
  const menu = { kind, field, index: -1, pinned: readSearchState().tokens, foot: null };
  sf.menu = menu;
  sf.options.set_value("");
  sf.scroll.scroll_to_item(0);
  if (field) {
    menu.index = kind === "chip" ? 0 : getFirstIndex({ items: readMenu({ sf, menu }).items, open: field });
    focusList({ sf, menu });
  } else {
    sf.name.focus();
    if (isSelect) sf.name.set_selected_range({ start: 0, end: sf.name.value().length });
  }
  cx.notify();
};

/** @param {{ sf: SideFilterState, cx: any }} params */
const closeMenu = ({ sf, cx }) => {
  sf.menu = null;
  sf.name.blur();
  sf.options.blur();
  cx.notify();
};

/** @param {{ sf: SideFilterState, kind: SideMenu["kind"], field?: SideField | null, cx: any }} params */
const toggleMenu = ({ sf, kind, field = null, cx }) => {
  if (!sf.handle) return;
  const key = keyOf({ kind, field });
  if (sf.closedKey === key && Date.now() - sf.closedAt < REOPEN_GUARD_MS) return;
  if (sf.menu && keyOf(sf.menu) === key) closeMenu({ sf, cx });
  else openMenu({ sf, kind, field, cx });
};

/** @param {{ sf: SideFilterState, menu: SideMenu, cx: any }} params */
const handleMouseDownOut = ({ sf, menu, cx }) => {
  sf.menu = null;
  // Its field goes with it, and may send no blur.
  sf.isNameFocused = false;
  sf.closedKey = keyOf(menu);
  sf.closedAt = Date.now();
  cx.notify();
};

// The list's search changed: the highlight goes to the first match.
/** @param {{ sf: SideFilterState, cx: any }} params */
const handleOptionSearch = ({ sf, cx }) => {
  const { menu } = sf;
  if (!menu?.field) return;
  menu.foot = null;
  menu.index = menu.kind === "chip" ? 0 : getFirstIndex({ items: readMenu({ sf, menu }).items, open: menu.field });
  sf.scroll.scroll_to_item(0);
  cx.notify();
};

// What the store asks for (⌘K, the rail's search, New view from a filter), a filter set elsewhere,
// and the chips' fade, known only once they are laid out. On a timer: focus never moves from render.
/** @param {{ view: any, sf: SideFilterState, search: SearchState }} params */
export const syncSideFilters = ({ view, sf, search }) => {
  if (!sf.name || checking() || !view.asyncCx) return;
  const later = (/** @type {(cx: any) => void} */ run) => view.asyncCx.timer.after(0, run);
  if (!sf.isNameFocused && !sf.isSyncing && sf.name.value().trim() !== search.query) {
    sf.isSyncing = true;
    later((cx) => {
      sf.isSyncing = false;
      const { query } = readSearchState();
      if (!sf.isNameFocused && sf.name.value().trim() !== query) sf.name.set_value(query);
      cx.notify();
    });
  }
  const chipsDrawn = JSON.stringify([search, sf.menu?.kind === "chip" ? sf.menu.field : null]);
  if (chipsDrawn !== sf.chipsDrawn) {
    sf.chipsDrawn = chipsDrawn;
    later((cx) => cx.notify());
  }
  const ask = /** @type {{ at?: number, isSelect?: boolean, field?: string | null, isChip?: boolean } | null} */ (readStore("searchAsk"));
  const at = Number(ask?.at ?? 0);
  if (at <= sf.ask) return;
  sf.ask = at;
  if (Date.now() - at >= ASK_FRESH_MS) return;
  const field = ask?.field && isSideField(ask.field) ? ask.field : null;
  later((cx) => {
    const chips = getSideChips({ defs: readDefs(), search: readSearchState() });
    if (field && ask?.isChip) sf.chipScroll.scroll_to_item(Math.max(0, chips.findIndex((c) => c.field === field)));
    openMenu({ sf, kind: field && ask?.isChip ? "chip" : "filters", field, isSelect: ask?.isSelect === true, cx });
  });
};

// ── Picks ──

/** @param {{ field: SideField, value: string }} params */
const pick = ({ field, value }) => {
  const search = readSearchState();
  writeSearchState({ ...search, tokens: togglePick({ tokens: search.tokens, field, value }) });
};

/** @param {{ sf: SideFilterState, field: string }} params */
const clearField = ({ sf, field }) => {
  if (field === NAME_CHIP) sf.name?.set_value("");
  writeSearchState(clearSideField({ search: readSearchState(), field }));
};

/** @param {{ sf: SideFilterState, menu: SideMenu, item: import("./newWorkSelect.js").AccordionItem, cx: any }} params */
const handleItem = ({ sf, menu, item, cx }) => {
  switch (item.kind) {
    case "section": {
      const field = /** @type {SideField} */ (item.key);
      const isOpening = menu.field !== field;
      sf.options.set_value("");
      menu.field = isOpening ? field : null;
      const { items } = readMenu({ sf, menu });
      menu.index = isOpening ? getFirstIndex({ items, open: field }) : items.findIndex((i) => i.kind === "section" && i.key === field);
      sf.scroll.scroll_to_item(0);
      focusList({ sf, menu });
      break;
    }
    case "option":
      pick({ field: /** @type {SideField} */ (item.key), value: item.value });
      menu.foot = null;
      menu.index = Math.max(0, readMenu({ sf, menu }).items.findIndex((i) => i.kind === "option" && i.value === item.value));
      break;
    case "action":
      closeMenu({ sf, cx });
      // The view takes the name typed, so the field empties after.
      if (item.key === SIDE_FILTER_ACTIONS.save) saveSearchAsView();
      else clearSearch();
      sf.name.set_value("");
      return;
    default: {
      /** @type {never} */
      const unknownItem = item;
      throw new Error(`unknown filter item: ${JSON.stringify(unknownItem)}`);
    }
  }
  cx.notify();
};

// The strip under a list: how many are picked, and Clear, which Tab goes to.
/** @param {{ sf: SideFilterState, menu: SideMenu }} params @returns {import("./newWorkSelect.js").PickStrip | null} */
const readStrip = ({ sf, menu }) => {
  const { field } = menu;
  if (!field) return null;
  return {
    count: countPicks({ tokens: readSearchState().tokens, field }), note: null, foot: menu.foot,
    onFoot: (_foot, cx) => {
      clearField({ sf, field });
      focusList({ sf, menu });
      cx.notify();
    },
  };
};

// Tab goes from the list to Clear, then out.
/** @param {{ sf: SideFilterState, menu: SideMenu, cx: any }} params */
const handleTab = ({ sf, menu, cx }) => {
  const count = menu.field ? countPicks({ tokens: readSearchState().tokens, field: menu.field }) : 0;
  const foot = stepFoot({ feet: count > 0 ? ["clear"] : [], foot: menu.foot, step: 1 });
  if (foot !== "clear") {
    closeMenu({ sf, cx });
    return;
  }
  menu.foot = foot;
  sf.handle.focus();
  cx.notify();
};

// ── Drawing ──

/** @param {{ sf: SideFilterState, ui: Ui }} params */
const nameField = ({ sf, ui }) => {
  const { tokens, c } = ui;
  const { ctlH, icon: iconSize } = tokens.size;
  return h_flex().id("side-filter-name").flex_none().w_full().h(ctlH).px(tokens.space.s4).gap(tokens.space.s3).mb(tokens.space.s2).items_center()
    .rounded(tokens.radius.md).bg(c.island).border(1).border_color(sf.isNameFocused ? c.fieldFocus : c.border).cursor_text().accessibility_label(SIDE_FILTER_COPY.nameLabel)
    .child(icon({ name: "search", size: iconSize, color: c.textSubtle }))
    .child(div().relative().flex_1().min_w(0)
      .when(sf.name.value() === "", (/** @type {any} */ el) => el.child(div().absolute().top(0).left(0).text_size(tokens.type.sm).text_color(c.textSubtle).whitespace_nowrap().child(SIDE_FILTER_COPY.name)))
      .child(Input.new(sf.name).w_full().text_size(tokens.type.sm).text_color(c.text)))
    .on_click(() => sf.name.focus());
};

/** @param {{ sf: SideFilterState, ui: Ui, menu: SideMenu }} params */
const filtersMenu = ({ sf, ui, menu }) => {
  const { sections, actions, items } = readMenu({ sf, menu });
  const strip = readStrip({ sf, menu });
  const index = Math.min(menu.index, items.length - 1);
  return accordionMenu({
    id: "side-filters", ui, sections, actions, items, index, note: SIDE_FILTER_COPY.none, emptyText: SIDE_FILTER_COPY.noMatch, strip, naming: null, top: nameField({ sf, ui }),
    search: sf.options, searchPlaceholder: `Search ${sections.find((s) => s.isOpen)?.title.toLowerCase() ?? ""}`, focus: sf.handle, scroll: sf.scroll, width: MENU_W.filters,
    onMove: (step, cx) => {
      if (menu.foot) focusList({ sf, menu });
      // Up from the first row goes back to Name contains.
      if (index === 0 && step < 0) {
        sf.name.focus();
        menu.index = -1;
      } else {
        menu.index = index < 0 ? (step > 0 ? 0 : items.length - 1) : (index + step) % items.length;
        const item = items[menu.index];
        if (item.kind === "option") sf.scroll.scroll_to_item(Math.max(0, (sections.find((s) => s.isOpen)?.options ?? []).findIndex((o) => o.value === item.value)));
      }
      cx.notify();
    },
    onPick: (item, cx) => handleItem({ sf, menu, item, cx }),
    onEnter: (cx) => {
      if (menu.foot) strip?.onFoot(menu.foot, cx);
      else if (index < 0) handleNameEnter({ sf, cx });
      else handleItem({ sf, menu, item: items[index], cx });
    },
    onTab: (cx) => handleTab({ sf, menu, cx }),
    onClose: (cx) => closeMenu({ sf, cx }),
    onMouseDownOut: (cx) => handleMouseDownOut({ sf, menu, cx }),
  });
};

/** @param {{ sf: SideFilterState, ui: Ui, menu: SideMenu, def: SideFilterDef }} params */
const chipMenu = ({ sf, ui, menu, def }) => {
  const options = readOptions({ sf, def, menu });
  return selectMenu({
    id: "side-chip-menu", ui, groups: options.length > 0 ? [{ title: "", options }] : [], value: null, index: menu.index, hasIconColumn: false,
    search: hasSideSearch(def) ? sf.options : null, searchPlaceholder: `Search ${def.title.toLowerCase()}`, emptyText: SIDE_FILTER_COPY.noMatch,
    focus: sf.handle, scroll: sf.scroll, width: MENU_W.chip, strip: readStrip({ sf, menu }),
    onMove: (step, cx) => {
      if (menu.foot) focusList({ sf, menu });
      if (options.length === 0) return;
      menu.index = stepOption({ options, index: Math.min(menu.index, options.length - 1), step });
      sf.scroll.scroll_to_item(menu.index);
      cx.notify();
    },
    onPick: (value, cx) => {
      pick({ field: def.field, value });
      menu.foot = null;
      cx.notify();
    },
    onTab: (_value, cx) => handleTab({ sf, menu, cx }),
    onClose: (cx) => closeMenu({ sf, cx }),
    onMouseDownOut: (cx) => handleMouseDownOut({ sf, menu, cx }),
  });
};

// The head's filter button, lavender while a filter is on, with the dropdown under it.
/** @param {{ sf: SideFilterState, ui: Ui, search: SearchState }} params */
export const sideFilterButton = ({ sf, ui, search }) => {
  const count = countSideFilters(search);
  const menu = sf.menu?.kind === "filters" ? sf.menu : null;
  const trigger = iconButton({
    id: "side-filter", ui, iconName: "filter-lines", size: "sm", isPressed: menu !== null, idleColor: count > 0 ? ui.c.action : null,
    tooltip: menu ? null : SIDE_FILTER_COPY.button, ariaLabel: count > 0 ? SIDE_FILTER_COPY.buttonOn(count) : SIDE_FILTER_COPY.button,
    onClick: (cx) => toggleMenu({ sf, kind: "filters", cx }),
  });
  const popup = Popup.new("side-popup-filters", trigger).anchor("top_right");
  return menu ? popup.content(filtersMenu({ sf, ui, menu })) : popup;
};

// The chips under the head, or null with no filter on.
/** @param {{ sf: SideFilterState, ui: Ui, search: SearchState }} params */
export const sideChips = ({ sf, ui, search }) => {
  const menu = sf.menu?.kind === "chip" ? sf.menu : null;
  const defs = getSideFilterDefs({ world: readWorld(), tokens: search.tokens });
  const chips = getSideChips({ defs, search, openField: menu?.field ?? null });
  if (chips.length === 0) return null;
  return div().w_full().accessibility_label(SIDE_FILTER_COPY.chips).child(chipLine({
    id: "side-chips", ui, scroll: sf.chipScroll, behind: ui.c.chrome,
    chips: chips.map(({ field, title, text }, n) => {
      const def = defs.find((d) => d.field === field) ?? null;
      const isOpen = menu !== null && menu.field === field;
      return filterChip({
        id: `side-chip-${field}`, ui, title, text, isOpen,
        onOpen: (cx) => {
          sf.chipScroll?.scroll_to_item(n);
          // The name is typed in the dropdown.
          if (def) toggleMenu({ sf, kind: "chip", field: def.field, cx });
          else toggleMenu({ sf, kind: "filters", cx });
        },
        onClear: (cx) => {
          if (isOpen) sf.menu = null;
          clearField({ sf, field });
          cx.notify();
        },
        withMenu: (trigger) => {
          if (!def) return trigger;
          const popup = Popup.new(`side-popup-${field}`, trigger).anchor("top_left");
          return isOpen && menu ? popup.content(chipMenu({ sf, ui, menu, def })) : popup;
        },
      });
    }),
  }));
};
