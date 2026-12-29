// Pure, so tests/ can load it.
// The sidebar's filters: the chips under its search field and the Filters dropdown, over the search
// state (model/search.js: rules, and the text of Name contains). They look and act as the GitHub
// tab's (model/githubFilters.js, model/githubMenus.js), so both take the same parts.
import { FIELD, STATUS_VALUES, CLOSED_STATUS, RULE_COPY, getLeads, getMachines, isSameRule, valueLabel } from "./rules.js";
import { STATE_WORDS } from "./states.js";
import { LOCAL_MACHINE } from "./world.js";
import { hasClosedFilter } from "./search.js";

/** @typedef {import("./rules.js").Rule} Rule */
/** @typedef {import("./rules.js").RuleWorld} RuleWorld */
/** @typedef {import("./search.js").SearchState} SearchState */
/** @typedef {import("../parts/newWorkSelect.js").NwOption} MenuOption */
/** @typedef {import("../parts/newWorkSelect.js").AccordionItem} AccordionItem */
/** @typedef {import("../parts/newWorkSelect.js").AccordionSection} AccordionSection */
/** @typedef {"status" | "space" | "lead" | "machine"} SideField */
/** @typedef {{ field: SideField, title: string, options: { value: string, label: string }[] }} SideFilterDef */

export const NAME_CHIP = "name";
export const SIDE_FILTER_ACTIONS = { clear: "clear", save: "save" };
export const SIDE_FILTER_COPY = {
  button: "Filter agents",
  /** @param {number} n */
  buttonOn: (n) => `Filter agents, ${n} on`,
  name: "Name contains…",
  nameLabel: "Name contains",
  nameChip: "Name",
  chips: "Filters",
  none: "No filters on",
  noMatch: "No matches",
  clear: "Clear filters",
  save: "Save as view…",
  any: "Any",
};
/** @type {Record<SideField, string>} */
const TITLES = { status: "Status", space: "Space", lead: "Lead", machine: "Machine" };
export const SIDE_FIELDS = /** @type {SideField[]} */ (Object.keys(TITLES));
// As the GitHub tab: a chip names this many picks, and a longer list than this has a search field.
const CHIP_VALUES_NAMED = 2;
const SEARCH_FROM = 7;

/** @param {{ tokens: Rule[], field: string }} params */
const rulesOf = ({ tokens, field }) => tokens.filter((t) => t.field === field);

// Each filter's options. What is picked is always one of them, also once its space or lead is gone.
/** @param {{ world: RuleWorld, tokens: Rule[] }} params @returns {SideFilterDef[]} */
export const getSideFilterDefs = ({ world, tokens }) => {
  /** @type {Record<SideField, { value: string, label: string }[]>} */
  const options = {
    status: [
      ...STATUS_VALUES.map((value) => ({ value, label: STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (value)] })),
      { value: CLOSED_STATUS, label: RULE_COPY.closedTitle },
    ],
    space: world.spaces.map((s) => ({ value: s.id, label: s.name })),
    lead: getLeads(world).map((m) => ({ value: m.id, label: m.name })),
    machine: getMachines(world).map((m) => ({ value: m, label: m === LOCAL_MACHINE ? RULE_COPY.thisComputerTitle : m })),
  };
  return SIDE_FIELDS.map((field) => {
    const known = new Set(options[field].map((o) => o.value));
    const gone = rulesOf({ tokens, field }).filter((r) => !known.has(r.value)).map((rule) => ({ value: rule.value, label: valueLabel({ rule, world }) }));
    return { field, title: TITLES[field], options: [...options[field], ...gone] };
  });
};

// "Needs you, Working", "any of 3"; a typed -is:done reads "not Done".
/** @param {{ def: SideFilterDef, rules: Rule[] }} params */
const getChipText = ({ def, rules }) => {
  if (rules.length === 0) return SIDE_FILTER_COPY.any;
  const nots = rules.filter((r) => r.op === "not").length;
  if (rules.length > CHIP_VALUES_NAMED) return nots === 0 ? `any of ${rules.length}` : nots === rules.length ? `none of ${nots}` : `${rules.length} rules`;
  return def.options.flatMap((o) => rules.filter((r) => r.value === o.value).map((r) => `${r.op === "not" ? "not " : ""}${o.label}`)).join(", ");
};

// The chips in the dropdown's order. openField: a chip whose last pick went stays while its menu is open.
/** @param {{ defs: SideFilterDef[], search: SearchState, openField?: string | null }} params @returns {{ field: string, title: string, text: string }[]} */
export const getSideChips = ({ defs, search, openField = null }) => [
  ...(search.query ? [{ field: NAME_CHIP, title: SIDE_FILTER_COPY.nameChip, text: search.query }] : []),
  ...defs.flatMap((def) => {
    const rules = rulesOf({ tokens: search.tokens, field: def.field });
    return rules.length > 0 || openField === def.field ? [{ field: def.field, title: def.title, text: getChipText({ def, rules }) }] : [];
  }),
];

/** @param {SearchState} search */
export const countSideFilters = ({ query, tokens }) => tokens.length + (query ? 1 : 0);

/** @param {{ tokens: Rule[], field: string }} params */
export const countPicks = ({ tokens, field }) => rulesOf({ tokens, field }).length;

// A click on an option: on, or off when it was on. One that was "not" turns into "is".
/** @param {{ tokens: Rule[], field: SideField, value: string }} params @returns {Rule[]} */
export const togglePick = ({ tokens, field, value }) => {
  /** @type {Rule} */
  const rule = { field, op: "is", value };
  const had = tokens.find((t) => isSameRule(t, rule));
  if (!had) return [...tokens, rule];
  return had.op === "is" ? tokens.filter((t) => t !== had) : tokens.map((t) => (t === had ? rule : t));
};

// One chip's ×, or Clear under its list.
/** @param {{ search: SearchState, field: string }} params @returns {SearchState} */
export const clearSideField = ({ search, field }) => (field === NAME_CHIP
  ? { ...search, query: "" }
  : { ...search, tokens: search.tokens.filter((t) => t.field !== field) });

/** @param {SideFilterDef} def */
export const hasSideSearch = (def) => def.options.length > SEARCH_FROM;

// A filter's options as checkbox rows, those with the typed text; what was picked as the menu
// opened (pinned) comes first, so a click moves nothing.
/** @param {{ def: SideFilterDef, tokens: Rule[], pinned: Rule[], query?: string }} params @returns {MenuOption[]} */
export const getSideOptions = ({ def, tokens, pinned, query = "" }) => {
  const typed = query.trim().toLowerCase();
  const isOn = (/** @type {Rule[]} */ list, /** @type {string} */ value) => list.some((t) => t.field === def.field && t.value === value && t.op === "is");
  const first = hasSideSearch(def) ? def.options.filter((o) => isOn(pinned, o.value)) : [];
  return [...first, ...def.options.filter((o) => !first.includes(o))].filter((o) => o.label.toLowerCase().includes(typed))
    .map((o) => ({ value: o.value, label: o.label, isChecked: isOn(tokens, o.value) }));
};

// What ↵ in Name contains opens: the first match as the tree draws them, also one in a folded group;
// a terminal only for a typed name, since rules leave every terminal in the list.
/** @param {{ results: Pick<import("./search.js").SearchResults, "agents" | "terminals">, rows: import("./sidebar.js").SidebarRow[], query: string }} params
 * @returns {{ kind: "agent" | "terminal", id: string } | null} */
export const getFirstMatch = ({ results, rows, query }) => {
  /** @param {"agent" | "terminal"} kind @param {{ id: string }[]} found */
  const firstOf = (kind, found) => {
    const ids = new Set(found.map((x) => x.id));
    const drawn = rows.find((r) => r.kind === kind && ids.has(r.id));
    const id = (drawn && "id" in drawn ? drawn.id : null) ?? found[0]?.id;
    return id ? { kind, id } : null;
  };
  return firstOf("agent", results.agents) ?? (query ? firstOf("terminal", results.terminals) : null);
};

// Save as view: views belong to Sections, and closed agents are not a view's.
/** @param {{ search: SearchState, isMerged: boolean }} params */
export const canSaveSearch = ({ search, isMerged }) => !isMerged && countSideFilters(search) > 0 && !hasClosedFilter(search.tokens);

/**
 * The Filters dropdown: a section per filter, one open at a time, then its buttons.
 * @param {{ defs: SideFilterDef[], search: SearchState, open: string | null, query: string, pinned: Rule[], isMerged: boolean }} params
 * @returns {{ sections: AccordionSection[], actions: { key: string, label: string }[], items: AccordionItem[] }}
 */
export const getSideFilterMenu = ({ defs, search, open, query, pinned, isMerged }) => {
  const { tokens } = search;
  /** @type {AccordionSection[]} */
  const sections = defs.map((def) => {
    const isOpen = def.field === open;
    return {
      key: def.field, title: def.title, count: countPicks({ tokens, field: def.field }), isOpen, hasSearch: isOpen && hasSideSearch(def), value: /** @type {string | null} */ (null),
      options: isOpen ? getSideOptions({ def, tokens, pinned, query }) : [],
    };
  });
  const actions = [
    ...(countSideFilters(search) > 0 ? [{ key: SIDE_FILTER_ACTIONS.clear, label: SIDE_FILTER_COPY.clear }] : []),
    ...(canSaveSearch({ search, isMerged }) ? [{ key: SIDE_FILTER_ACTIONS.save, label: SIDE_FILTER_COPY.save }] : []),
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

/** @param {string} field @returns {field is SideField} */
export const isSideField = (field) => field in TITLES && field in FIELD;
