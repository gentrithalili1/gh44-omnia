// The GitHub panel tab's menus: the repo picker, the scope menu with the saved sets, the Filters
// accordion and a chip's own options. All are New work's select menu (parts/newWorkSelect.js) in a
// Popup under what opened them; one is open at a time and holds the keyboard until it closes.
import { Popup } from "gpui-base";
import { FILTER_ACTIONS, getChosenValue, getFilterMenu, getFilterOptions, getFirstIndex, getRepoGroups, getScopeGroups, getScopeValue, hasOptionSearch, readScopeValue } from "../model/githubMenus.js";
import { countPicked } from "../model/githubFilters.js";
import { clearGithubFilters, pickGithubFilter, pickGithubRepo, pickGithubScope, readGithub, removeGithubSet, renameGithubSet, saveGithubSet, updateGithubSet, useGithubSet } from "../io/github.js";
import { chipStop } from "../model/githubFocus.js";
import { focusStop } from "./githubFocus.js";
import { accordionMenu, getMenuChild, getMenuItems, selectMenu } from "./newWorkSelect.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("../model/githubFilters.js").GithubField} GithubField */
/** @typedef {import("./github.js").GithubState} GithubState */
// field: a chip's filter, or the open section of Filters. index: the highlight. pinned: the filters as it
// opened, whose picks go first. renaming: the saved set whose name is edited in its row.
/** @typedef {{ kind: "repo" | "scope" | "filters" | "chip", field: GithubField | null, index: number, isNaming: boolean, pinned: GithubView["filters"], renaming: { value: string, error: string | null } | null }} GithubMenu */

const MENU_W = { repo: 240, scope: 228, filters: 260, chip: 240 };
// A press outside an open menu closes it; its click on the same button must not reopen it.
const REOPEN_GUARD_MS = 400;
const NO_MATCH = "No matches";
const SET_NAME = "Name this set";
const RENAME_ERROR = { empty: "Give it a name", taken: "Another set has that name", missing: "That set is gone" };

/** @param {{ kind: GithubMenu["kind"], field?: GithubField | null }} params */
const keyOf = ({ kind, field = null }) => (kind === "chip" ? `chip:${field}` : kind);

/** @param {{ gh: GithubState | null, kind: GithubMenu["kind"], field?: GithubField | null }} params */
export const isGithubMenuOpen = ({ gh, kind, field = null }) => Boolean(gh?.menu) && keyOf(/** @type {GithubMenu} */ (gh?.menu)) === keyOf({ kind, field });

/** @param {{ view: GithubView, field: GithubField | null }} params */
const findDef = ({ view, field }) => view.filterDefs.find((d) => d.field === field) ?? null;

// The list menus' groups and checked value; Filters has its own (getFilterMenu).
/** @param {{ gh: GithubState, view: GithubView, menu: GithubMenu }} params */
const readList = ({ gh, view, menu }) => {
  switch (menu.kind) {
    case "repo": return { groups: getRepoGroups(view), value: view.repo?.repo ?? null, hasSearch: false };
    case "scope": return { groups: getScopeGroups(view), value: getScopeValue(view), hasSearch: false };
    default: {
      const def = findDef({ view, field: menu.field });
      if (!def) return { groups: [], value: null, hasSearch: false };
      return {
        groups: [{ title: def.title, options: getFilterOptions({ def, filters: view.filters, pinned: menu.pinned, query: gh.menuSearch.value() }) }],
        value: getChosenValue({ def, filters: view.filters }), hasSearch: hasOptionSearch(def),
      };
    }
  }
};

/** @param {{ gh: GithubState, view: GithubView, menu: GithubMenu }} params */
const readFilterMenu = ({ gh, view, menu }) => getFilterMenu({
  view, open: menu.field, query: gh.menuSearch.value(), isNaming: menu.isNaming, pinned: menu.pinned, changedSet: getChangedSet({ gh, view }),
});

// The set the list came from, once something on screen is no longer as it says.
/** @param {{ gh: GithubState, view: GithubView }} params */
const getChangedSet = ({ gh, view }) => (view.activeSet || gh.usedSet?.repo !== view.repo?.repo ? null : view.sets.find((s) => s.id === gh.usedSet?.id) ?? null);

// The keyboard goes back to what opened it.
/** @param {{ gh: GithubState, cx: any }} params */
export const closeGithubMenu = ({ gh, cx }) => {
  const { menu } = gh;
  gh.menu = null;
  if (menu) focusStop({ gh, name: menu.kind === "chip" ? chipStop(menu.field ?? "") : menu.kind });
  cx.notify();
};

// The press beside the menu: it closes, and the keyboard goes where the press put it.
/** @param {{ gh: GithubState, menu: GithubMenu, cx: any }} params */
const handleMouseDownOut = ({ gh, menu, cx }) => {
  gh.menu = null;
  gh.closedMenu = keyOf(menu);
  gh.closedAt = Date.now();
  cx.notify();
};

/** @param {{ gh: GithubState, kind: GithubMenu["kind"], field?: GithubField | null }} params @returns {GithubMenu} */
export const makeGithubMenu = ({ gh, kind, field = null }) => {
  /** @type {GithubMenu} */
  const menu = { kind, field, index: 0, isNaming: false, pinned: readGithub().filters, renaming: null };
  gh.menuSearch.set_value("");
  if (kind === "filters") return menu;
  const { groups, value } = readList({ gh, view: readGithub(), menu });
  const { options } = getMenuItems(groups);
  menu.index = Math.max(0, options.findIndex((o) => o.value === value || o.isChecked));
  gh.menuScroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: menu.index })));
  return menu;
};

/** @param {{ gh: GithubState | null, kind: GithubMenu["kind"], field?: GithubField | null, cx: any }} params */
export const toggleGithubMenu = ({ gh, kind, field = null, cx }) => {
  if (!gh) return;
  const key = keyOf({ kind, field });
  if (gh.closedMenu === key && Date.now() - gh.closedAt < REOPEN_GUARD_MS) return;
  if (isGithubMenuOpen({ gh, kind, field })) {
    closeGithubMenu({ gh, cx });
    return;
  }
  gh.menu = makeGithubMenu({ gh, kind, field });
  const def = kind === "chip" ? findDef({ view: readGithub(), field }) : null;
  if (def && hasOptionSearch(def)) gh.menuSearch.focus();
  else gh.menuHandle.focus();
  cx.notify();
};

// The menu's search changed: the highlight goes to the first match.
/** @param {{ gh: GithubState, cx: any }} params */
export const handleMenuSearch = ({ gh, cx }) => {
  const { menu } = gh;
  if (!menu) return;
  menu.index = menu.kind === "filters" ? getFirstIndex({ items: readFilterMenu({ gh, view: readGithub(), menu }).items, open: menu.field }) : 0;
  gh.menuScroll.scroll_to_item(0);
  cx.notify();
};

// ── Picks ──

/** @param {{ gh: GithubState, menu: GithubMenu, value: string, cx: any }} params */
const handlePick = ({ gh, menu, value, cx }) => {
  switch (menu.kind) {
    case "repo":
      pickGithubRepo(value);
      gh.at = null;
      closeGithubMenu({ gh, cx });
      return;
    case "scope": {
      const { kind, id } = readScopeValue(value);
      if (kind === "set") useGithubSet(id);
      else {
        pickGithubScope(id);
        gh.usedSet = null;
      }
      closeGithubMenu({ gh, cx });
      return;
    }
    case "chip": {
      const { field } = menu;
      if (!field) return;
      pickGithubFilter({ field, value });
      const view = readGithub();
      // A list stays open for the next pick, until its last pick, and its chip with it, is gone.
      if (!findDef({ view, field })?.isMulti || countPicked({ filters: view.filters, field }) === 0) closeGithubMenu({ gh, cx });
      else cx.notify();
      return;
    }
    default:
      throw new Error(`no list menu: ${menu.kind}`);
  }
};

/** @param {{ gh: GithubState, menu: GithubMenu, cx: any }} params */
const handleSave = ({ gh, menu, cx }) => {
  if (!saveGithubSet(gh.name.value())) {
    gh.name.focus();
    return;
  }
  menu.isNaming = false;
  closeGithubMenu({ gh, cx });
};

/** @param {{ gh: GithubState, menu: GithubMenu, item: import("./newWorkSelect.js").AccordionItem, cx: any }} params */
const handleFilterItem = ({ gh, menu, item, cx }) => {
  /** @param {GithubField | null} open */
  const readItems = (open) => {
    menu.field = open;
    return readFilterMenu({ gh, view: readGithub(), menu }).items;
  };
  switch (item.kind) {
    case "section": {
      const field = /** @type {GithubField} */ (item.key);
      gh.menuSearch.set_value("");
      menu.isNaming = false;
      const isOpening = menu.field !== field;
      const items = readItems(isOpening ? field : null);
      menu.index = isOpening ? getFirstIndex({ items, open: field }) : items.findIndex((i) => i.kind === "section" && i.key === field);
      gh.menuScroll.scroll_to_item(0);
      const def = findDef({ view: readGithub(), field });
      if (isOpening && def && hasOptionSearch(def)) gh.menuSearch.focus();
      else gh.menuHandle.focus();
      break;
    }
    case "option":
      pickGithubFilter({ field: /** @type {GithubField} */ (item.key), value: item.value });
      menu.index = Math.max(0, readItems(menu.field).findIndex((i) => i.kind === "option" && i.value === item.value));
      break;
    case "action":
      if (item.key === FILTER_ACTIONS.save) {
        handleSave({ gh, menu, cx });
        return;
      }
      if (item.key === FILTER_ACTIONS.clear) {
        clearGithubFilters();
        gh.usedSet = null;
        gh.search.set_value("");
        closeGithubMenu({ gh, cx });
        return;
      }
      if (item.key === FILTER_ACTIONS.update) {
        const set = getChangedSet({ gh, view: readGithub() });
        if (set) updateGithubSet(set.id);
        closeGithubMenu({ gh, cx });
        return;
      }
      menu.isNaming = true;
      menu.field = null;
      gh.name.set_value("");
      gh.name.focus();
      break;
    default: {
      /** @type {never} */
      const unknownItem = item;
      throw new Error(`unknown filter item: ${JSON.stringify(unknownItem)}`);
    }
  }
  cx.notify();
};

/** @param {{ gh: GithubState, menu: GithubMenu, value: string, cx: any }} params */
const handleRename = ({ gh, menu, value, cx }) => {
  const set = readGithub().sets.find((s) => s.id === readScopeValue(value).id);
  if (!set) return;
  menu.renaming = { value, error: null };
  menu.index = getMenuItems(getScopeGroups(readGithub())).options.findIndex((o) => o.value === value);
  gh.name.set_value(set.name);
  gh.name.focus();
  gh.name.set_selected_range({ start: 0, end: set.name.length });
  cx.notify();
};

/** @param {{ gh: GithubState, menu: GithubMenu, isSaving: boolean, cx: any }} params */
const handleRenameEnd = ({ gh, menu, isSaving, cx }) => {
  const { renaming } = menu;
  if (!renaming) return;
  const reason = isSaving ? renameGithubSet({ id: readScopeValue(renaming.value).id, name: gh.name.value() }) : null;
  if (reason) renaming.error = RENAME_ERROR[reason];
  else {
    menu.renaming = null;
    gh.menuHandle.focus();
  }
  cx.notify();
};

// ── Drawing ──

/** @param {{ gh: GithubState, ui: Ui, view: GithubView, menu: GithubMenu }} params */
const filtersMenu = ({ gh, ui, view, menu }) => {
  const { sections, actions, items } = readFilterMenu({ gh, view, menu });
  const index = Math.min(menu.index, items.length - 1);
  const title = findDef({ view, field: menu.field })?.title.toLowerCase() ?? "";
  return accordionMenu({
    id: "gh-menu-filters", ui, sections, actions, items, index, note: "No filters on", emptyText: NO_MATCH,
    search: gh.menuSearch, searchPlaceholder: `Search ${title}`, naming: menu.isNaming ? { input: gh.name, placeholder: SET_NAME } : null,
    focus: gh.menuHandle, scroll: gh.menuScroll, width: MENU_W.filters,
    onMove: (step, cx) => {
      if (menu.isNaming) return;
      menu.index = (index + step + items.length) % items.length;
      const item = items[menu.index];
      const options = sections.find((s) => s.isOpen)?.options ?? [];
      if (item.kind === "option") gh.menuScroll.scroll_to_item(Math.max(0, options.findIndex((o) => o.value === item.value)));
      cx.notify();
    },
    onPick: (item, cx) => handleFilterItem({ gh, menu, item, cx }),
    onEnter: (cx) => (menu.isNaming ? handleSave({ gh, menu, cx }) : handleFilterItem({ gh, menu, item: items[index], cx })),
    onTab: (cx) => (menu.isNaming ? undefined : closeGithubMenu({ gh, cx })),
    onClose: (cx) => {
      if (!menu.isNaming) {
        closeGithubMenu({ gh, cx });
        return;
      }
      menu.isNaming = false;
      menu.index = 0;
      gh.menuHandle.focus();
      cx.notify();
    },
    onMouseDownOut: (cx) => handleMouseDownOut({ gh, menu, cx }),
  });
};

/** @param {{ gh: GithubState, ui: Ui, view: GithubView, menu: GithubMenu }} params */
const listMenu = ({ gh, ui, view, menu }) => {
  const { groups, value, hasSearch } = readList({ gh, view, menu });
  const count = getMenuItems(groups).options.length;
  return selectMenu({
    id: `gh-menu-${menu.kind}`, ui, groups: count > 0 ? groups : [], value, index: menu.index, hasIconColumn: menu.kind === "repo",
    search: hasSearch ? gh.menuSearch : null, searchPlaceholder: `Search ${findDef({ view, field: menu.field })?.title.toLowerCase() ?? ""}`,
    emptyText: NO_MATCH, focus: gh.menuHandle, scroll: gh.menuScroll, width: MENU_W[menu.kind],
    rename: menu.renaming ? { ...menu.renaming, input: gh.name } : null,
    onMove: (step, cx) => {
      if (count === 0 || menu.renaming) return;
      menu.index = (Math.min(menu.index, count - 1) + step + count) % count;
      gh.menuScroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: menu.index })));
      cx.notify();
    },
    onPick: (picked, cx) => {
      // ↵ in the name's field picks the row it is on; a click on another row leaves the name as it was.
      if (menu.renaming?.value === picked) handleRenameEnd({ gh, menu, isSaving: true, cx });
      else handlePick({ gh, menu, value: picked, cx });
    },
    // Tab leaves a filter's options as they are; elsewhere it picks, as in New work.
    onTab: menu.kind === "chip" ? (_value, cx) => closeGithubMenu({ gh, cx }) : null,
    onClose: (cx) => (menu.renaming ? handleRenameEnd({ gh, menu, isSaving: false, cx }) : closeGithubMenu({ gh, cx })),
    onRename: (picked, cx) => handleRename({ gh, menu, value: picked, cx }),
    onMouseDownOut: (cx) => handleMouseDownOut({ gh, menu, cx }),
    onRemove: (picked, cx) => {
      removeGithubSet(readScopeValue(picked).id);
      menu.renaming = null;
      // On the set that took its place, else the row before.
      menu.index = Math.max(0, Math.min(menu.index, count - 2));
      cx.notify();
    },
  });
};

// A button with its menu under it, on the button's left or right edge.
/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, kind: GithubMenu["kind"], field?: GithubField | null, trigger: any, isRight?: boolean }} params */
export const withGithubMenu = ({ gh, ui, view, kind, field = null, trigger, isRight = false }) => {
  const popup = Popup.new(`gh-popup-${keyOf({ kind, field })}`, trigger).anchor(isRight ? "top_right" : "top_left");
  const menu = gh?.menu ?? null;
  if (!gh || !menu || !isGithubMenuOpen({ gh, kind, field })) return popup;
  return popup.content(kind === "filters" ? filtersMenu({ gh, ui, view, menu }) : listMenu({ gh, ui, view, menu }));
};
