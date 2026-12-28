// Pure, so tests/ can load it.
// The GitHub panel tab's menus (parts/githubMenus.js): the repo picker, the scope menu with its saved
// sets, and the Filters accordion, over io/github.js's GithubView.
import { NO_ASSIGNEE, countPicked } from "./githubFilters.js";

/** @typedef {import("./githubFilters.js").GithubFilterDef} GithubFilterDef */
/** @typedef {import("./githubFilters.js").GithubField} GithubField */
/** @typedef {import("./githubFilters.js").GithubFilters} GithubFilters */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("../parts/newWorkSelect.js").NwOption} MenuOption */
/** @typedef {import("../parts/newWorkSelect.js").AccordionItem} AccordionItem */
/** @typedef {import("../parts/newWorkSelect.js").AccordionSection} AccordionSection */

// A filter with more options than this gets a search field.
const SEARCH_FROM = 7;
// A row's menu starts with what is used most; it is searched only once it is really long.
const ROW_SEARCH_FROM = 12;
// A skill's description can be a page; a tip shows its start.
const TIP_MAX = 140;
const SCOPE_PREFIX = "scope:";
const SET_PREFIX = "set:";

/** @param {Pick<GithubView, "repos">} view @returns {{ title: string, options: MenuOption[] }[]} */
export const getRepoGroups = ({ repos }) => [{
  title: "Repo", options: repos.map((r) => ({ value: r.value, label: r.label, icon: "space", ...(r.isActive ? { hint: "active agent" } : {}) })),
}];

/** @param {Pick<GithubView, "scopes" | "sets">} view @returns {{ title: string, options: MenuOption[] }[]} */
export const getScopeGroups = ({ scopes, sets }) => [
  { title: "Show", options: scopes.map((s) => ({ value: `${SCOPE_PREFIX}${s.value}`, label: s.label })) },
  ...(sets.length > 0 ? [{ title: "Saved", options: sets.map((s) => ({ value: `${SET_PREFIX}${s.id}`, label: s.name, icon: "star", isRemovable: true, isRenamable: true })) }] : []),
];

// The scope menu's chosen option: the saved set in use, else the scope.
/** @param {Pick<GithubView, "scope" | "activeSet">} view */
export const getScopeValue = ({ scope, activeSet }) => (activeSet ? `${SET_PREFIX}${activeSet.id}` : `${SCOPE_PREFIX}${scope}`);

/** @param {string} value @returns {{ kind: "scope" | "set", id: string }} */
export const readScopeValue = (value) => (value.startsWith(SET_PREFIX) ? { kind: "set", id: value.slice(SET_PREFIX.length) } : { kind: "scope", id: value.slice(SCOPE_PREFIX.length) });

/** @typedef {{ id: string, title: string | null, items: { id: string, label: string, icon: string, tip: string | null, isDisabled: boolean }[] }} RowMenuSection */
/** @param {RowMenuSection[]} sections */
export const hasRowSearch = (sections) => sections.reduce((sum, s) => sum + s.items.length, 0) > ROW_SEARCH_FROM;
// A row's ▾ menu as groups, those items with the typed text; a line stands between two sections.
/** @param {{ sections: RowMenuSection[], query: string }} params */
export const getRowMenuGroups = ({ sections, query }) => {
  const typed = query.trim().toLowerCase();
  return sections.map((s) => ({
    title: s.title ?? "", options: s.items.filter((i) => i.label.toLowerCase().includes(typed)).map(({ id, tip, ...item }) => ({ value: id, tip: tip && tip.length > TIP_MAX ? `${tip.slice(0, TIP_MAX).trimEnd()}…` : tip, ...item })),
  })).filter((g) => g.options.length > 0).map((g, i) => ({ ...g, hasLine: i > 0 }));
};
// The next option the keyboard can be on, round the ends; from where it is when all are off.
/** @param {{ options: { isDisabled?: boolean }[], index: number, step: number }} params */
export const stepOption = ({ options, index, step }) => {
  for (let i = 1; i <= options.length; i += 1) {
    const next = (((index + step * i) % options.length) + options.length) % options.length;
    if (!options[next].isDisabled) return next;
  }
  return index;
};

/** @param {GithubFilterDef} def */
export const hasOptionSearch = (def) => def.options.length > SEARCH_FROM;

// A filter's options as menu rows, those with the typed text. A list has checkboxes, people a disc.
// pinned: the filters as the menu opened; a list shows what they pick first, and a click moves nothing.
/** @param {{ def: GithubFilterDef, filters: GithubFilters, pinned: GithubFilters, query: string }} params @returns {MenuOption[]} */
export const getFilterOptions = ({ def, filters, pinned, query }) => {
  const typed = query.trim().toLowerCase();
  const picked = filters[def.field];
  const first = def.isMulti ? pinned[def.field] : [];
  const options = [...def.options.filter((o) => first.includes(o.value)), ...def.options.filter((o) => !first.includes(o.value))];
  return options.filter((o) => `${o.label} ${o.value}`.toLowerCase().includes(typed)).map((o) => ({
    value: o.value, label: o.label,
    ...(def.isMulti ? { isChecked: picked.includes(o.value) } : {}),
    ...(def.hasAvatars && o.value !== NO_ASSIGNEE ? { avatar: (o.label[0] ?? "").toUpperCase(), avatarUrl: /** @type {{ avatarUrl?: string | null }} */ (o).avatarUrl ?? null } : {}),
  }));
};

/** @typedef {"loading" | "ready" | "error"} OptionsStatus */
/** @typedef {"retry" | "clear"} MenuFoot */
// What stands under a list where several can be picked: how many are, whether all its options are
// there, and the buttons Tab goes to after the list. Null for a choice of one.
/** @param {{ def: GithubFilterDef & { optionsStatus?: OptionsStatus }, filters: GithubFilters }} params @returns {{ count: number, note: { text: string, isError: boolean } | null, feet: MenuFoot[] } | null} */
export const getPickStrip = ({ def, filters }) => {
  if (!def.isMulti) return null;
  const count = countPicked({ filters, field: def.field });
  const isError = def.optionsStatus === "error";
  return {
    count, feet: [...(isError ? [/** @type {const} */ ("retry")] : []), ...(count > 0 ? [/** @type {const} */ ("clear")] : [])],
    note: isError ? { text: `Couldn't load all ${def.field}`, isError } : def.optionsStatus === "loading" ? { text: `Loading ${def.field}…`, isError } : null,
  };
};

// Where Tab goes from the list (foot null) or a button under it; undefined past either end.
/** @param {{ feet: MenuFoot[], foot: MenuFoot | null, step: 1 | -1 }} params @returns {MenuFoot | null | undefined} */
export const stepFoot = ({ feet, foot, step }) => {
  /** @type {(MenuFoot | null)[]} */
  const order = [null, ...feet];
  return order[order.indexOf(foot) + step];
};

// The chips to draw: a chip whose last pick went stays while its menu is open, or the menu would go with it.
/** @template {{ field: string, title: string, text: string }} T @param {{ chips: T[], defs: { field: string, title: string }[], open: string | null }} params */
export const getShownChips = ({ chips, defs, open }) => {
  const def = defs.find((d) => d.field === open);
  if (!def || chips.some((c) => c.field === open)) return chips;
  const place = defs.indexOf(def);
  const at = chips.filter((c) => defs.findIndex((d) => d.field === c.field) < place).length;
  return /** @type {T[]} */ ([...chips.slice(0, at), { field: def.field, title: def.title, text: "Any" }, ...chips.slice(at)]);
};

// A choice's picked value, for its radio; a list marks its own.
/** @param {{ def: GithubFilterDef, filters: GithubFilters }} params @returns {string | null} */
export const getChosenValue = ({ def, filters }) => (def.isMulti ? null : String(filters[def.field]));

export const FILTER_ACTIONS = { clear: "clear", name: "name", save: "save", update: "update" };

// The Filters menu: its sections, its buttons, and what ↑ ↓ step through.
/**
 * @param {{ view: Pick<GithubView, "filterDefs" | "filters" | "isNarrowed" | "canSaveSet">, open: GithubField | null, query: string, isNaming: boolean, pinned: GithubFilters, changedSet: { name: string } | null }} params changedSet: the saved set in use before the last changes.
 * @returns {{ sections: AccordionSection[], actions: { key: string, label: string, isWide?: boolean }[], items: AccordionItem[] }}
 */
export const getFilterMenu = ({ view, open, query, isNaming, pinned, changedSet }) => {
  const { filterDefs, filters, isNarrowed, canSaveSet } = view;
  const sections = filterDefs.map((def) => {
    const isOpen = def.field === open;
    return {
      key: def.field, title: def.title, count: countPicked({ filters, field: def.field }), isOpen, hasSearch: isOpen && hasOptionSearch(def),
      options: isOpen ? getFilterOptions({ def, filters, pinned, query }) : [], value: getChosenValue({ def, filters }),
    };
  });
  const actions = isNaming
    ? [{ key: FILTER_ACTIONS.save, label: "Save" }]
    : [
      ...(canSaveSet && changedSet ? [{ key: FILTER_ACTIONS.update, label: `Update "${changedSet.name}"`, isWide: true }] : []),
      ...(isNarrowed ? [{ key: FILTER_ACTIONS.clear, label: "Clear filters" }] : []),
      ...(canSaveSet ? [{ key: FILTER_ACTIONS.name, label: "Save as set…" }] : []),
    ];
  return {
    sections, actions,
    items: [
      ...sections.flatMap((s) => [
        { kind: /** @type {const} */ ("section"), key: s.key },
        ...s.options.map((o) => ({ kind: /** @type {const} */ ("option"), key: s.key, value: o.value })),
      ]),
      ...actions.map((a) => ({ kind: /** @type {const} */ ("action"), key: a.key })),
    ],
  };
};

// Where the highlight goes once a section opened or its search changed: its first option, else its head.
/** @param {{ items: AccordionItem[], open: string | null }} params */
export const getFirstIndex = ({ items, open }) => Math.max(0, items.findIndex((i) => i.kind === "option"), items.findIndex((i) => i.kind === "section" && i.key === open));
