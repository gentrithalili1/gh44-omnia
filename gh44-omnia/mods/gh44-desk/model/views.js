// Pure, so tests/ can load it.
// Custom views (slice 2.8, 04 V1; desk.js treeView, openViewEditor, saveView, deleteView, indent,
// fileInto, moveBetweenSections, addRule): the views in the hc doc omnia.views, a team's section in
// a view as the omnia.section.<view> label on its root, the view editor's draft and its edits, and
// moving teams between sections. Every function returns new values; inputs are never changed.
import { readRules, getSectionOrder, getClaims, isSameRule, ruleText, valueLabel, RULE_COPY } from "./rules.js";
import { STATE_WORDS } from "./states.js";
import { readAgentViews } from "../lib/agents/views.js";

/**
 * @typedef {import("./rules.js").Rule} Rule
 * @typedef {import("./rules.js").ViewSection} ViewSection
 * @typedef {import("./rules.js").RuleWorld} RuleWorld
 * @typedef {"show" | "hide"} ViewRest
 * @typedef {{ id: string, name: string, rest: ViewRest, temp?: boolean, sections: ViewSection[] }} DeskView
 * @typedef {DeskView} ViewDraft
 */

// desk.js SECTION_COLORS: a new section's color in turn, and what the color button cycles through.
export const SECTION_COLORS = ["seafoam", "sky", "sage", "ochre", "clay", "rose"];
// Sections nest three levels deep (a section, its subsection, and theirs).
const MAX_SECTION_DEPTH = 3;
const SECTION_LABEL_PREFIX = "omnia.section.";
const REST = { show: "show", hide: "hide" };
// gh44-agents' sections are colored with theme ansi names: the nearest Desk hue.
const ANSI_HUE = { ansi1: "clay", ansi2: "sage", ansi3: "ochre", ansi4: "sky", ansi5: "rose", ansi6: "seafoam" };
const HUES = [...SECTION_COLORS, "lavender", "red"];
// A doc write retries this often when another writer got there first.
const DOC_WRITE_TRIES = 4;

// Copy from comps/b/desk.js, verbatim.
export const VIEW_COPY = {
  editTitle: "Edit view",
  sub: "Sections group agents your way. Leads bring their sub agents.",
  name: "Name",
  namePlaceholder: "Sprint 42",
  sections: "Sections",
  sectionsHint: "⌥↑↓ move · ⌘] ⌘[ nest",
  sectionPlaceholder: "Section name",
  addSection: "Add section",
  addSubsection: "Add subsection",
  gripTip: "Drag to move · sideways to nest",
  rest: "Teams in no section",
  restShow: "Show in Unsorted",
  restHide: "Hide",
  note: "Drag teams from the sidebar onto a section, or give it rules and matching teams join and leave on their own. A team shows once: where you dragged it, else in the first section that matches. Sections nest three levels deep.",
  deleteView: "Delete view",
  cancel: "Cancel",
  confirmDelete: "Delete",
  done: "Done",
  footHint: "tab next field · esc close",
  colorTip: "Color · ← → to change",
  /** @param {string} color */
  colorLabel: (color) => `Color: ${color}`,
  ruleAddLabel: "Add a rule to this section",
  ruleAddTip: "Add a rule: matching teams join on their own",
  deleteSection: "Delete section",
  opTip: "Switch between is and is not",
  nameContains: "name contains",
  nameContainsLabel: "Name contains",
  nameContainsItem: "Name contains…",
  textPlaceholder: "text",
  /** @param {string} rule */
  removeRule: (rule) => `Remove rule ${rule}`,
  untitled: "Untitled",
  untitledView: "Untitled view",
  unsorted: "Unsorted",
  /** @param {number} n */
  otherTeams: (n) => `${n}${n > 1 ? " other teams" : " other team"}`,
  show: "Show",
  /** @param {string} said */
  noMatch: (said) => `No team matches ${said} right now.`,
  noMatchShort: "No team matches right now.",
  dragHere: "Drag agents here.",
  nothingHere: "Nothing here right now.",
  /** @param {{ name: string, said: string }} p */
  fillsItself: ({ name, said }) => `${name} fills itself: ${said}`,
  /** @param {string} said */
  fillsLabel: (said) => `Fills itself: ${said}`,
  /** @param {string} name */
  fillHead: (name) => `Fill ${name || "this section"} with agents where`,
  quickView: " · quick view",
};

// Toasts from comps/b/desk.js, verbatim.
export const VIEW_TOASTS = {
  /** @param {string} name */
  deleted: (name) => `Deleted “${name}”. Agents keep running.`,
  tooDeep: "Sections nest three levels deep.",
  /** @param {{ section: string, rule: string }} p */
  ruleAdded: ({ section, rule }) => `${section || "The section"} now fills itself: ${rule}.`,
  /** @param {string} section */
  rulesRemoved: (section) => `${section} no longer fills itself. Teams you dragged in stay.`,
  /** @param {{ name: string, hasTeam: boolean, section: string }} p */
  filed: ({ name, hasTeam, section }) => `Filed ${name}${hasTeam ? " and its team" : ""} under ${section}.`,
  /** @param {{ name: string, section: string }} p */
  moved: ({ name, section }) => `Moved ${name} to ${section}.`,
  /** @param {{ n: number, section: string }} p */
  movedMany: ({ n, section }) => `Moved ${n} teams to ${section}.`,
  /** @param {string} name */
  alreadyUnsorted: (name) => `${name} is already in Unsorted.`,
  /** @param {{ name: string, section: string }} p */
  stays: ({ name, section }) => `${name} matches the rules of ${section}, so it stays there.`,
  /** @param {string} reason */
  writeFailed: (reason) => `Could not save the views: ${reason}`,
  // Slice 2.10 (desk.js saveFilterAsView, keepQuick, viewFromDrop).
  savedFilter: "Saved as a view. Teams join and leave it as they match.",
  /** @param {{ name: string, n: number }} p */
  kept: ({ name, n }) => `Kept “${name}” as a view. ⌥${n} opens it.`,
  /** @param {{ name: string, hasTeam: boolean }} p */
  fromDrop: ({ name, hasTeam }) => `New view with ${name}${hasTeam ? "'s team" : ""}. Name it, then drag more teams in.`,
};

// Copy of the faster views (slice 2.10; desk.js quickBar, newViewPill, secHead naming), verbatim.
export const QUICK_COPY = {
  bar: "Quick view, not saved",
  barLabel: "Quick view",
  keep: "Keep",
  discard: "Discard",
  newView: "New view",
  nameLabel: "Name the view",
};

/** @param {unknown} x @returns {x is Record<string, any>} */
const isRecord = (x) => typeof x === "object" && x !== null;

/** @param {unknown} x */
const text = (x) => (typeof x === "string" ? x : "");

/** @param {string} color */
const toHue = (color) => (HUES.includes(color) ? color : ANSI_HUE[/** @type {keyof typeof ANSI_HUE} */ (color)] ?? SECTION_COLORS[1]);

// Each section's depth, or null when its parents do not lead to the top (one is gone, or they loop).
/** @param {ViewSection[]} sections @returns {Map<string, number | null>} */
const getDepths = (sections) => {
  const byId = new Map(sections.map((s) => [s.id, s]));
  return new Map(sections.map((s) => {
    const seen = new Set([s.id]);
    let depth = 0;
    for (let id = s.parentId; id !== null; id = byId.get(id)?.parentId ?? null) {
      if (!byId.has(id) || seen.has(id)) return [s.id, null];
      seen.add(id);
      depth += 1;
    }
    return [s.id, depth];
  }));
};

// A parent that is gone, a loop or a level too deep: the section goes to the top level.
// Fixed from the top down, so a section under a fixed one keeps its parent.
/** @param {ViewSection[]} sections @returns {ViewSection[]} */
const withValidParents = (sections) => {
  let list = sections;
  for (let round = 0; round <= sections.length; round += 1) {
    const depths = getDepths(list);
    const bad = list.find((s) => {
      const depth = depths.get(s.id);
      return s.parentId !== null && (depth === null || depth === undefined || depth >= MAX_SECTION_DEPTH);
    });
    if (!bad) return list;
    // A broken parent first: fixing it can mend what sits under it.
    const broken = list.find((s) => s.parentId !== null && !list.some((p) => p.id === s.parentId)) ?? bad;
    list = list.map((s) => (s.id === broken.id ? { ...s, parentId: null } : s));
  }
  return list;
};

/** @param {unknown} x @returns {ViewSection | null} */
const readSection = (x) => {
  if (!isRecord(x) || typeof x.id !== "string" || !x.id) return null;
  const rules = readRules(x.rules);
  return {
    id: x.id, name: text(x.name), color: toHue(text(x.color)), parentId: text(x.parentId) || null,
    ...(rules.length > 0 ? { rules } : {}),
  };
};

/** @param {unknown} x @returns {DeskView | null} */
const readView = (x) => {
  if (!isRecord(x) || typeof x.id !== "string" || !x.id) return null;
  const sections = (Array.isArray(x.sections) ? x.sections : []).map(readSection).filter((s) => s !== null);
  return {
    id: x.id, name: text(x.name), rest: x.rest === REST.hide ? "hide" : "show",
    ...(x.temp === true ? { temp: true } : {}),
    sections: withValidParents(/** @type {ViewSection[]} */ (sections)),
  };
};

// The views a doc or store holds ({ views: [...] } or the array); anything malformed is dropped,
// and an id met twice keeps its first view.
/** @param {unknown} raw @returns {DeskView[]} */
export const readViews = (raw) => {
  const list = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.views) ? raw.views : [];
  const seen = new Set();
  return list.map(readView).filter((v) => {
    if (!v || seen.has(v.id)) return false;
    seen.add(v.id);
    return true;
  });
};

// The doc's stored shape.
/** @param {DeskView[]} views */
export const toViewsDoc = (views) => ({ views: views.filter((v) => !v.temp) });

// omnia.views is seeded once from gh44-agents' shared("agents.views") (its sections, names and
// nesting; colors to the nearest hue).
/** @param {unknown} shared @returns {DeskView[]} */
export const seedViews = (shared) => readViews(readAgentViews(shared).map((v) => ({ ...v, rest: "show" })));

/** @param {{ views: DeskView[], id: string | null | undefined }} params */
export const getView = ({ views, id }) => (id ? views.find((v) => v.id === id) ?? null : null);

// The view the selection bar's Move uses: the shown one, else the first.
/** @param {{ views: DeskView[], lens: string }} params */
export const getMoveView = ({ views, lens }) => getView({ views, id: lens }) ?? views[0] ?? null;

// A team's section in each view (the omnia.section.<view> label on its root): root → section.
/** @param {{ members: { id: string, root?: string, labels?: Record<string, string> }[], viewId: string }} params @returns {Record<string, string>} */
export const getMembership = ({ members, viewId }) => Object.fromEntries(members
  .filter((m) => (m.root ?? m.id) === m.id)
  .map((m) => [m.id, m.labels?.[`${SECTION_LABEL_PREFIX}${viewId}`] ?? ""])
  .filter(([, s]) => s));

// The label that files a team (null: Unsorted, an empty value takes it off).
/** @param {{ viewId: string, sectionId: string | null }} params @returns {Record<string, string>} */
export const getSectionLabel = ({ viewId, sectionId }) => ({ [`${SECTION_LABEL_PREFIX}${viewId}`]: sectionId ?? "" });

// Every team of a world as getClaims takes them: a root and every agent under it.
/** @param {{ members: { id: string, root: string }[] }} world */
export const getTeams = (world) => world.members.filter((m) => m.root === m.id)
  .map((r) => ({ root: r.id, members: world.members.filter((m) => m.root === r.id) }));

// A view's claims over the world (model/rules.js getClaims with the membership from labels).
/** @param {{ view: DeskView, world: RuleWorld & { members: any[] }, unseen?: ReadonlySet<string> | null }} params */
export const getViewClaims = ({ view, world, unseen = null }) => getClaims({
  view, teams: getTeams(/** @type {any} */ (world)), membership: getMembership({ members: world.members, viewId: view.id }), world, unseen,
});

// "status is needs you, space is gh44-theme": a section's rules in words.
/** @param {{ section: ViewSection, world: RuleWorld }} params */
export const getRulesText = ({ section, world }) => (section.rules ?? []).map((rule) => ruleText({ rule, world })).join(", ");

// ── The view editor (gh44-agents' Edit view sheet): every edit is saved at once ──

/** @param {ViewDraft} draft @param {(sections: ViewSection[]) => ViewSection[]} change @returns {ViewDraft} */
const withSections = (draft, change) => ({ ...draft, sections: change(draft.sections) });

/** @param {ViewDraft} draft @param {string} id @param {(s: ViewSection) => ViewSection} change @returns {ViewDraft} */
const withSection = (draft, id, change) => withSections(draft, (list) => list.map((s) => (s.id === id ? change(s) : s)));

// A view's name as menus and the sidebar show it: an unnamed one is Untitled view.
/** @param {{ name: string }} view */
export const getViewName = (view) => view.name.trim() || VIEW_COPY.untitledView;

// A new section's color: the first no section has yet, then they repeat.
/** @param {ViewSection[]} sections */
export const getNextSectionColor = (sections) => {
  const used = new Set(sections.map((s) => s.color));
  return SECTION_COLORS.find((c) => !used.has(c)) ?? SECTION_COLORS[sections.length % SECTION_COLORS.length];
};

// New view…: made and shown at once, no name and one empty section the editor opens on.
/** @param {{ viewId: string, sectionId: string }} params @returns {DeskView} */
export const getNewView = ({ viewId, sectionId }) => ({
  id: viewId, name: "", rest: "show", sections: [{ id: sectionId, name: "", color: getNextSectionColor([]), parentId: null }],
});

// A view nobody filled in: no name and no named section. A new view closed like this goes again.
/** @param {DeskView} view */
export const isEmptyView = (view) => !view.name.trim() && view.sections.every((s) => !s.name.trim() && (s.rules?.length ?? 0) === 0);

// The editor's copy of a view. nameRuleFor: a new "name contains" rule on that section (the group
// menu's Name contains…). A quick view edited becomes a view (desk.js saveView deletes temp).
/**
 * @param {{ view: DeskView, nameRuleFor?: string | null }} params
 * @returns {ViewDraft}
 */
export const getEditorDraft = ({ view, nameRuleFor = null }) => {
  const { temp: _temp, ...copy } = /** @type {DeskView} */ (JSON.parse(JSON.stringify(view)));
  /** @type {ViewDraft} */
  const draft = copy;
  if (!nameRuleFor || !draft.sections.some((s) => s.id === nameRuleFor)) return draft;
  return withSection(draft, nameRuleFor, (s) => ({ ...s, rules: [...(s.rules ?? []), { field: "name", op: "is", value: "" }] }));
};

// What is saved after each edit: names trimmed, a "name contains" still empty matches nothing so
// it stays out (the editor keeps it until its text comes).
/** @param {{ draft: ViewDraft }} params @returns {DeskView} */
export const toSavedView = ({ draft }) => ({
  id: draft.id, name: draft.name.trim(), rest: draft.rest,
  sections: draft.sections.map((s) => {
    const { rules: raw, ...rest } = s;
    const rules = (raw ?? []).map((r) => ({ ...r, value: r.value.trim() })).filter((r) => r.field !== "name" || r.value);
    return { ...rest, name: s.name.trim(), ...(rules.length > 0 ? { rules } : {}) };
  }),
});

/** @param {{ draft: ViewDraft, name: string }} params */
export const setDraftName = ({ draft, name }) => ({ ...draft, name });

/** @param {{ draft: ViewDraft, rest: ViewRest }} params */
export const setDraftRest = ({ draft, rest }) => ({ ...draft, rest });

/** @param {{ draft: ViewDraft, id: string, name: string }} params */
export const setSectionName = ({ draft, id, name }) => withSection(draft, id, (s) => ({ ...s, name }));

/** @param {{ draft: ViewDraft, id: string, color: string }} params */
export const setSectionColor = ({ draft, id, color }) => withSection(draft, id, (s) => ({ ...s, color }));

// ← / → on a section's color button: the color before or after it, round and round.
/** @param {{ color: string, step: -1 | 1 }} params */
export const getSectionColorStep = ({ color, step }) => {
  const at = SECTION_COLORS.indexOf(color);
  if (at < 0) return SECTION_COLORS[0];
  return SECTION_COLORS[(at + step + SECTION_COLORS.length) % SECTION_COLORS.length];
};

// ── The section tree ──

// A section and every section inside it, at any depth.
/** @param {{ sections: ViewSection[], id: string }} params @returns {string[]} */
export const getSubtreeIds = ({ sections, id }) => [id, ...sections.filter((s) => s.parentId === id).flatMap((s) => getSubtreeIds({ sections, id: s.id }))];

// How many levels a section takes with what is in it: 1 alone, 2 with subsections, ...
/** @param {ViewSection[]} sections @param {string} id @returns {number} */
const getLevels = (sections, id) => 1 + Math.max(0, ...sections.filter((s) => s.parentId === id).map((s) => getLevels(sections, s.id)));

/** @param {ViewSection[]} sections @param {string | null} id @returns {number} */
const getDepthOf = (sections, id) => (id === null ? -1 : getDepths(sections).get(id) ?? 0);

// Whether a section can have a new subsection.
/** @param {{ sections: ViewSection[], id: string }} params */
export const canAddSubsection = ({ sections, id }) => getDepthOf(sections, id) + 1 < MAX_SECTION_DEPTH;

// Whether a section (and what is in it) may go into parentId (null: the top level): never into
// itself or a section inside it, and never past three levels.
/** @param {{ sections: ViewSection[], id: string, parentId: string | null }} params */
export const canNestSection = ({ sections, id, parentId }) => {
  if (parentId !== null && !sections.some((s) => s.id === parentId)) return false;
  if (parentId !== null && getSubtreeIds({ sections, id }).includes(parentId)) return false;
  return getDepthOf(sections, parentId) + 1 + getLevels(sections, id) <= MAX_SECTION_DEPTH;
};

// Add section: last at the top level; with parentId last in that section (the row's +), none past
// the deepest level.
/** @param {{ draft: ViewDraft, id: string, parentId?: string | null }} params @returns {ViewDraft} */
export const addSection = ({ draft, id, parentId = null }) => {
  if (parentId !== null && !canAddSubsection({ sections: draft.sections, id: parentId })) return draft;
  return withSections(draft, (list) => [...list, { id, name: "", color: getNextSectionColor(list), parentId }]);
};

// Delete section: it and everything nested in it go.
/** @param {{ draft: ViewDraft, id: string }} params @returns {ViewDraft} */
export const deleteSection = ({ draft, id }) => {
  const gone = new Set(getSubtreeIds({ sections: draft.sections, id }));
  return withSections(draft, (list) => list.filter((s) => !gone.has(s.id)));
};

// A section (with what is in it) into parentId (null: the top level) at index `to` among its new
// siblings. Into itself, a section inside it or past three levels: no change.
/** @param {{ draft: ViewDraft, id: string, parentId: string | null, to: number }} params @returns {ViewDraft} */
export const nestSection = ({ draft, id, parentId, to }) => {
  const section = draft.sections.find((s) => s.id === id);
  if (!section || !canNestSection({ sections: draft.sections, id, parentId })) return draft;
  const rest = draft.sections.filter((s) => s.id !== id);
  const before = rest.filter((s) => s.parentId === parentId)[Math.max(0, to)];
  const at = before ? rest.indexOf(before) : rest.length;
  return { ...draft, sections: [...rest.slice(0, at), { ...section, parentId }, ...rest.slice(at)] };
};

// ⌥↑ / ⌥↓: a section one place up or down among its siblings.
/** @param {{ draft: ViewDraft, id: string, step: -1 | 1 }} params @returns {ViewDraft} */
export const moveSection = ({ draft, id, step }) => {
  const section = draft.sections.find((s) => s.id === id);
  if (!section) return draft;
  const index = draft.sections.filter((s) => s.parentId === section.parentId).indexOf(section);
  if (index + step < 0) return draft;
  return nestSection({ draft, id, parentId: section.parentId, to: index + step });
};

/**
 * ⌘] puts a section last into the sibling above it; ⌘[ takes it out of its parent, right after it.
 * Nesting past three levels (what is in it counted) refuses with the comp's toast.
 * @param {{ draft: ViewDraft, id: string, dir: 1 | -1 }} params
 * @returns {{ status: "moved", draft: ViewDraft } | { status: "unchanged" } | { status: "tooDeep", toast: string }}
 */
export const indentSection = ({ draft, id, dir }) => {
  const sections = draft.sections;
  const section = sections.find((s) => s.id === id);
  if (!section) return { status: "unchanged" };
  const siblings = sections.filter((s) => s.parentId === section.parentId);
  if (dir > 0) {
    const above = siblings[siblings.indexOf(section) - 1];
    if (!above) return { status: "unchanged" };
    if (!canNestSection({ sections, id, parentId: above.id })) return { status: "tooDeep", toast: VIEW_TOASTS.tooDeep };
    return { status: "moved", draft: nestSection({ draft, id, parentId: above.id, to: sections.filter((s) => s.parentId === above.id).length }) };
  }
  const parent = sections.find((s) => s.id === section.parentId);
  if (!parent) return { status: "unchanged" };
  const parentAt = sections.filter((s) => s.parentId === parent.parentId).indexOf(parent);
  return { status: "moved", draft: nestSection({ draft, id, parentId: parent.parentId, to: parentAt + 1 }) };
};

// Dragging a section's grip: the pointer starts at the dragged row's middle and has moved dy.
// slot: one past each row whose middle the pointer has passed (where the drop line shows).
/** @param {{ heights: number[], gap: number, from: number, dy: number }} params @returns {number} */
const getDropSlot = ({ heights, gap, from, dy }) => {
  const tops = heights.map((_, i) => heights.slice(0, i).reduce((sum, h) => sum + h + gap, 0));
  const middles = heights.map((h, i) => tops[i] + h / 2);
  const pointer = (middles[from] ?? 0) + dy;
  return middles.filter((m) => m < pointer).length;
};

/**
 * Dragging a section's grip across the outline (each section, then what is in it): it moves with
 * what is in it. Up and down picks the slot; sideways, one `indent` a level, the depth within what
 * the rows around the slot allow. slot: before which outline row the drop line shows; depth: its
 * level; parentId and to: what nestSection gets. null: no place there (too deep).
 * @param {{ outline: { section: ViewSection, depth: number }[], heights: number[], gap: number, from: number, dy: number, dx: number, indent: number }} params
 * @returns {{ slot: number, depth: number, parentId: string | null, to: number, isMoved: boolean } | null}
 */
export const getSectionTreeDrop = ({ outline, heights, gap, from, dy, dx, indent }) => {
  const dragged = outline[from];
  if (!dragged) return null;
  const sections = outline.map((l) => l.section);
  const size = getSubtreeIds({ sections, id: dragged.section.id }).length;
  const slot = getDropSlot({ heights, gap, from, dy });
  // The rows without the dragged ones, and the slot among them; a slot inside the dragged ones stays put.
  const rest = [...outline.slice(0, from), ...outline.slice(from + size)];
  const at = slot <= from ? slot : slot > from + size ? slot - size : from;
  const above = rest[at - 1];
  const below = rest[at];
  const levels = getLevels(sections, dragged.section.id);
  const deepest = Math.min(above ? above.depth + 1 : 0, MAX_SECTION_DEPTH - levels);
  const shallowest = below ? below.depth : 0;
  if (shallowest > deepest) return null;
  const depth = Math.max(shallowest, Math.min(deepest, dragged.depth + Math.round(dx / indent)));
  const parentId = depth === 0 ? null : rest.slice(0, at).findLast((l) => l.depth === depth - 1)?.section.id ?? null;
  const to = rest.slice(0, at).filter((l) => l.section.parentId === parentId).length;
  const siblings = sections.filter((s) => s.parentId === dragged.section.parentId);
  const isMoved = parentId !== dragged.section.parentId || to !== siblings.indexOf(dragged.section);
  return { slot: at <= from ? at : at + size, depth, parentId, to, isMoved };
};

// ── Rules (Desk's own: a section fills itself) ──

// A rule picked for a section joins unless the same field and value is there.
/** @param {{ draft: ViewDraft, id: string, rule: Rule }} params */
export const addDraftRule = ({ draft, id, rule }) => withSection(draft, id, (s) => ((s.rules ?? []).some((r) => isSameRule(r, rule))
  ? s
  : { ...s, rules: [...(s.rules ?? []), rule] }));

// A new "name contains" rule, its text typed next.
/** @param {{ draft: ViewDraft, id: string }} params */
export const addNameRule = ({ draft, id }) => withSection(draft, id, (s) => ({ ...s, rules: [...(s.rules ?? []), { field: "name", op: "is", value: "" }] }));

/** @param {{ draft: ViewDraft, id: string, index: number }} params */
export const removeDraftRule = ({ draft, id, index }) => withSection(draft, id, (s) => {
  const rules = (s.rules ?? []).filter((_r, i) => i !== index);
  const { rules: _old, ...rest } = s;
  return rules.length > 0 ? { ...rest, rules } : rest;
});

// The rule's "status is" button flips it to "is not" and back.
/** @param {{ draft: ViewDraft, id: string, index: number }} params */
export const flipDraftRule = ({ draft, id, index }) => withSection(draft, id, (s) => ({
  ...s, rules: (s.rules ?? []).map((r, i) => (i === index ? { ...r, op: r.op === "not" ? "is" : "not" } : r)),
}));

/** @param {{ draft: ViewDraft, id: string, index: number, value: string }} params */
export const setRuleText = ({ draft, id, index, value }) => withSection(draft, id, (s) => ({
  ...s, rules: (s.rules ?? []).map((r, i) => (i === index ? { ...r, value } : r)),
}));

// ── Deleting asks first (the editor's footer) ──

// The teams a view files (sectionIds null), or files in some of its sections: their roots.
/** @param {{ membership: Record<string, string>, sectionIds: string[] | null }} params @returns {string[]} */
export const getFiledRoots = ({ membership, sectionIds }) => Object.entries(membership)
  .filter(([, s]) => sectionIds === null || sectionIds.includes(s)).map(([root]) => root);

/** @param {number} n */
const teams = (n) => `${n} ${n === 1 ? "team" : "teams"}`;

// Delete view's question: how many teams lose their place in the view.
/** @param {{ teamCount: number }} params */
export const getDeleteViewPrompt = ({ teamCount }) => (teamCount === 0
  ? "Delete this view?"
  : `Delete this view? ${teams(teamCount)} ${teamCount === 1 ? "leaves" : "leave"} its sections.`);

// Deleting a section with subsections asks: how many go with it, how many teams go to Unsorted.
/** @param {{ subsectionCount: number, teamCount: number }} params */
export const getDeleteSectionPrompt = ({ subsectionCount, teamCount }) => {
  const moved = teamCount === 0 ? "" : ` ${teams(teamCount)} ${teamCount === 1 ? "goes" : "go"} to Unsorted.`;
  if (subsectionCount === 0) return `Delete this section?${moved}`;
  return `Delete with ${subsectionCount} ${subsectionCount === 1 ? "subsection" : "subsections"}?${moved}`;
};

// The saved view replaces its old self, or goes last when new.
/** @param {{ views: DeskView[], view: DeskView }} params @returns {DeskView[]} */
export const putView = ({ views, view }) => (views.some((v) => v.id === view.id) ? views.map((v) => (v.id === view.id ? view : v)) : [...views, view]);

// Delete view: it goes, with where it was for Undo.
/** @param {{ views: DeskView[], id: string }} params @returns {{ views: DeskView[], gone: DeskView | null, index: number }} */
export const removeView = ({ views, id }) => {
  const index = views.findIndex((v) => v.id === id);
  return { views: views.filter((v) => v.id !== id), gone: index >= 0 ? views[index] : null, index };
};

// A section's rules set from the sidebar (Add a rule…, Remove the rule, their Undo); null takes them off.
/** @param {{ views: DeskView[], viewId: string, sectionId: string, rules: Rule[] | null }} params @returns {DeskView[]} */
export const setSectionRules = ({ views, viewId, sectionId, rules }) => views.map((v) => (v.id !== viewId ? v : {
  ...v,
  sections: v.sections.map((s) => {
    if (s.id !== sectionId) return s;
    const { rules: _old, ...rest } = s;
    return rules && rules.length > 0 ? { ...rest, rules } : rest;
  }),
}));

// Add a rule… from a section's menu: the rule joins unless it is there already.
/** @param {{ views: DeskView[], viewId: string, sectionId: string, rule: Rule }} params */
export const addSectionRule = ({ views, viewId, sectionId, rule }) => {
  const section = getView({ views, id: viewId })?.sections.find((s) => s.id === sectionId);
  const prev = section?.rules ?? [];
  return setSectionRules({ views, viewId, sectionId, rules: prev.some((r) => isSameRule(r, rule)) ? prev : [...prev, rule] });
};

// Show or hide the teams in no section (the rest row's Show, Unsorted's Hide teams in no section).
/** @param {{ views: DeskView[], viewId: string, rest: ViewRest }} params */
export const setViewRest = ({ views, viewId, rest }) => views.map((v) => (v.id === viewId ? { ...v, rest } : v));

// ── Moving teams (desk.js fileInto, moveBetweenSections) ──

/**
 * ⌥↑ ⌥↓ on a row: the team goes to the section above or below in the view's order, or to Unsorted
 * past either end. A team in Unsorted goes up into the last section; down it is already there. A
 * team a rule still claims cannot drop to Unsorted.
 * @param {{ view: DeskView, root: { id: string, name: string }, dir: 1 | -1, claims: Record<string, string>,
 *   reclaim: (membership: Record<string, string>) => Record<string, string>, membership: Record<string, string> }} params
 * @returns {{ status: "toast", toast: string } | { status: "move", sectionId: string | null, name: string, prev: string | null }}
 */
export const getSectionStep = ({ view, root, dir, claims, reclaim, membership }) => {
  const order = getSectionOrder(view).map((x) => x.section);
  const at = order.findIndex((s) => s.id === claims[root.id]);
  if (at < 0 && dir > 0) return { status: "toast", toast: VIEW_TOASTS.alreadyUnsorted(root.name) };
  const next = at < 0 ? order[order.length - 1] ?? null : order[at + dir] ?? null;
  const prev = membership[root.id] ?? null;
  if (!next) {
    const { [root.id]: _gone, ...without } = membership;
    const still = reclaim(without)[root.id];
    if (still) return { status: "toast", toast: VIEW_TOASTS.stays({ name: root.name, section: order.find((s) => s.id === still)?.name ?? "" }) };
  }
  return { status: "move", sectionId: next?.id ?? null, name: next?.name ?? VIEW_COPY.unsorted, prev };
};

// The top agents of a selection, each once (desk.js selAction move: rootOf).
/** @param {{ ids: string[], members: { id: string, root: string }[] }} params */
export const getSelectedRoots = ({ ids, members }) => [...new Set(ids.map((id) => members.find((m) => m.id === id)?.root).filter((r) => typeof r === "string"))];

// ── The doc write (compare-and-set, spike C3) ──

/**
 * Change a doc and write it with its version; when another writer got there first (a conflict),
 * read it again and redo the change, up to `tries` times. `call` is the JSON-RPC call (io/hc.js
 * rpc), so tests pass a fake. Returns the written value and version.
 * @param {{ name: string, change: (value: unknown) => unknown, call: (method: string, params: Record<string, unknown>) => Promise<any>, tries?: number }} params
 * @returns {Promise<{ value: unknown, version: number }>}
 */
export const updateDoc = async ({ name, change, call, tries = DOC_WRITE_TRIES }) => {
  /** @type {unknown} */
  let last = null;
  for (let i = 0; i < tries; i += 1) {
    const read = await call("doc.get", { name });
    const version = Number(read?.version ?? 0);
    const value = change(read?.value ?? null);
    try {
      const written = await call("doc.set", { name, value, version });
      return { value, version: Number(written?.version ?? version + 1) };
    } catch (error) {
      last = error;
      if (!/conflict|is at version/i.test(String(error instanceof Error ? error.message : error))) throw error;
    }
  }
  throw last instanceof Error ? last : new Error(`doc ${name}: too many conflicting writes`);
};

// ── Demo mode (omnia.desk.viewsDemo): the comp's views and sections, never hc ──

/**
 * @typedef {{ views: DeskView[] | null, member: Record<string, Record<string, string>> }} ViewsDemo
 */

/** @param {unknown} value @returns {ViewsDemo} */
export const readViewsDemo = (value) => {
  const v = isRecord(value) ? value : {};
  return {
    views: Array.isArray(v.views) ? readViews(v.views) : null,
    member: isRecord(v.member) ? /** @type {Record<string, Record<string, string>>} */ (v.member) : {},
  };
};

// The demo world with each root's omnia.section.<view> label: the comp's membership (desk-data.js),
// then what demo mode filed since ("" takes a label off), so membership reads labels as live does.
/**
 * @param {{ input: import("./world.js").LiveInput, base: Record<string, Record<string, string>>, demo: unknown }} params
 * @returns {import("./world.js").LiveInput}
 */
export const withDemoViews = ({ input, base, demo }) => {
  const own = readViewsDemo(demo).member;
  const viewIds = [...new Set([...Object.keys(base), ...Object.keys(own)])];
  if (viewIds.length === 0) return input;
  const terminals = input.terminals.map((t) => {
    /** @type {Record<string, string>} */
    const labels = {};
    for (const viewId of viewIds) {
      const mine = own[viewId] ?? {};
      const sectionId = t.address in mine ? mine[t.address] : base[viewId]?.[t.address] ?? "";
      if (sectionId) labels[`${SECTION_LABEL_PREFIX}${viewId}`] = sectionId;
    }
    return Object.keys(labels).length > 0 ? { ...t, labels: { ...(t.labels ?? {}), ...labels } } : t;
  });
  return { ...input, terminals };
};

// Demo filing: each root's section in a view ("" or null: Unsorted).
/** @param {{ demo: unknown, viewId: string, sections: Record<string, string | null> }} params @returns {ViewsDemo} */
export const fileDemoTeams = ({ demo, viewId, sections }) => {
  const d = readViewsDemo(demo);
  const mine = { ...(d.member[viewId] ?? {}) };
  for (const [root, sectionId] of Object.entries(sections)) mine[root] = sectionId ?? "";
  return { ...d, member: { ...d.member, [viewId]: mine } };
};

// ── Faster views (slice 2.10, 04 V2 V3 V4; desk.js saveFilterAsView, quickView, keepQuick,
// discardQuick, viewFromDrop, finishViewName, showNewView) ──

/**
 * A quick view is temporary: it lives in omnia.desk.quick, never in the doc, and shows only while
 * it is the lens. prevLens: where Discard goes back to.
 * @typedef {{ view: DeskView, prevLens: string }} QuickView
 */

/** @param {{ id: string, space?: string | null }[]} members @param {string} id */
const memberOf = (members, id) => members.find((m) => m.id === id) ?? null;

/** @param {{ spaces: { id: string, hue?: string }[] }} world @param {string | null | undefined} space */
const spaceHue = (world, space) => (space ? world.spaces.find((s) => s.id === space)?.hue ?? null : null);

// "Needs you · not Done · “clean”": a filter's rules as a view name (desk.js saveFilterAsView).
/** @param {{ rules: Rule[], world: RuleWorld }} params */
export const getFilterViewName = ({ rules, world }) => rules.map((rule) => {
  const label = rule.field === "status"
    ? (rule.value === "unseen" ? RULE_COPY.notSeenTitle : STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (rule.value)] ?? rule.value)
    : valueLabel({ rule, world });
  return `${rule.op === "not" ? "not " : ""}${label}`;
}).join(" · ");

/**
 * Save as view (V2): the search's tokens, plus "name contains" for its plain text, become a view of
 * one section with those rules. Named from the rules, colored by a space rule (else the next section
 * color), and teams in no section hidden. Null when nothing is filtered.
 * @param {{ tokens: Rule[], query: string, world: RuleWorld & { spaces: { id: string, hue?: string }[] }, viewId: string, sectionId: string, viewCount: number }} params
 * @returns {DeskView | null}
 */
export const getFilterView = ({ tokens, query, world, viewId, sectionId, viewCount }) => {
  const text = query.trim();
  /** @type {Rule[]} */
  const rules = [...tokens, ...(text ? [{ field: /** @type {const} */ ("name"), op: /** @type {const} */ ("is"), value: text }] : [])];
  if (rules.length === 0) return null;
  const name = getFilterViewName({ rules, world });
  const spaceRule = rules.find((r) => r.field === "space" && r.op !== "not");
  const color = toHue(spaceHue(world, spaceRule?.value) ?? SECTION_COLORS[viewCount % SECTION_COLORS.length]);
  return { id: viewId, name, rest: "hide", sections: [{ id: sectionId, name, color, parentId: null, rules }] };
};

/**
 * Quick view (V3) of a team (its lead's name, a lead rule) or a space (its name, a space rule): a
 * temporary view of one section, its rows shown without a section head. Null for an unknown id.
 * @param {{ scope: "team" | "space", id: string, world: { spaces: { id: string, name: string, hue?: string }[], members: { id: string, name: string, space?: string | null }[] },
 *   viewId: string, sectionId: string }} params
 * @returns {DeskView | null}
 */
export const getQuickView = ({ scope, id, world, viewId, sectionId }) => {
  const member = scope === "team" ? memberOf(world.members, id) : null;
  const space = scope === "space" ? world.spaces.find((s) => s.id === id) ?? null : null;
  if (!member && !space) return null;
  const name = member?.name ?? space?.name ?? "";
  const color = toHue(spaceHue(world, member ? member.space : id) ?? SECTION_COLORS[1]);
  /** @type {Rule} */
  const rule = { field: scope === "team" ? "lead" : "space", op: "is", value: id };
  return { id: viewId, name, temp: true, rest: "hide", sections: [{ id: sectionId, name, color, parentId: null, rules: [rule] }] };
};

/** @param {unknown} raw @returns {QuickView | null} */
export const readQuick = (raw) => {
  if (!isRecord(raw)) return null;
  const [view] = readViews([raw.view]);
  return view ? { view: { ...view, temp: true }, prevLens: text(raw.prevLens) } : null;
};

// The views with the quick view last, while it is the lens and no saved view took its id.
/** @param {{ views: DeskView[], quick: QuickView | null, lens: string }} params @returns {DeskView[]} */
export const withQuickView = ({ views, quick, lens }) => (quick && quick.view.id === lens && !views.some((v) => v.id === quick.view.id)
  ? [...views, quick.view]
  : views);

// Where a new view's Discard or Undo goes back to: the lens before, unless it was a quick view.
/** @param {{ lens: string, quick: QuickView | null }} params */
export const getPrevLens = ({ lens, quick }) => (quick && quick.view.id === lens ? quick.prevLens : lens);

// Keep: the quick view becomes a saved one, last, and ⌥n opens it (n counts By space and By status).
/** @param {{ views: DeskView[], quick: QuickView }} params @returns {{ views: DeskView[], view: DeskView, toast: string }} */
export const keepQuick = ({ views, quick }) => {
  const { temp: _temp, ...view } = quick.view;
  const saved = putView({ views: views.filter((v) => !v.temp), view });
  return { views: saved, view, toast: VIEW_TOASTS.kept({ name: view.name, n: saved.findIndex((v) => v.id === view.id) + 3 }) };
};

/**
 * A new view from an agent dropped on the Agents header (V4): one section named and colored after
 * the agent's team, the team filed in it. Null for an unknown agent.
 * @param {{ id: string, world: { spaces: { id: string, hue?: string }[], members: { id: string, name: string, root?: string, lead?: string | null, space?: string | null }[] },
 *   viewId: string, sectionId: string }} params
 * @returns {{ view: DeskView, root: string, toast: string } | null}
 */
export const getDropView = ({ id, world, viewId, sectionId }) => {
  const agent = memberOf(world.members, id);
  if (!agent) return null;
  const root = memberOf(world.members, agent.root ?? agent.id) ?? agent;
  const color = toHue(spaceHue(world, root.space) ?? SECTION_COLORS[1]);
  const hasTeam = world.members.some((m) => m.lead === root.id);
  return {
    view: { id: viewId, name: root.name, rest: "show", sections: [{ id: sectionId, name: root.name, color, parentId: null }] },
    root: root.id,
    toast: VIEW_TOASTS.fromDrop({ name: root.name, hasTeam }),
  };
};

/**
 * Naming a new view in the Agents header (desk.js finishViewName): ↵ or leaving keeps a new name,
 * esc keeps the old one. A view of one section named like the view takes the name there too.
 * @param {{ views: DeskView[], id: string, name: string, isKeep: boolean }} params
 * @returns {{ status: "renamed", views: DeskView[] } | { status: "unchanged" }}
 */
export const renameView = ({ views, id, name, isKeep }) => {
  const view = getView({ views, id });
  const next = name.trim();
  if (!view || !isKeep || !next || next === view.name) return { status: "unchanged" };
  const only = view.sections.length === 1 && view.sections[0].name === view.name;
  const renamed = { ...view, name: next, sections: only ? [{ ...view.sections[0], name: next }] : view.sections };
  return { status: "renamed", views: views.map((v) => (v.id === id ? renamed : v)) };
};
