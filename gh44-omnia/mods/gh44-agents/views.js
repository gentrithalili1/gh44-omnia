// Custom views: named views whose sections (name, color, manual order) group agents; the view
// menu picks one as shared("agents.layout") = "custom:<viewId>". The views live in
// shared("agents.views"). An agent's section in a view is the omnia.section.<viewId> label on
// its terminal, its place in the section the omnia.rank.<viewId> label (a number, fractional so
// a move rewrites one terminal only). Like omnia.name, labels survive restarts and work on other
// machines; an empty value (`key=`) takes a label off. Pure, so tests/ can load it without Herdr.
// Sections nest: parentId names the section a section sits in (null: the top level), up to
// MAX_SECTION_DEPTH levels. The array stays flat; siblings show in array order.

/** @typedef {{ id: string, name: string, color: string, parentId: string | null }} AgentSection */
// color: a theme token name, like "ansi4".
/** @typedef {{ section: AgentSection, depth: number }} SectionLine */
/** @typedef {{ id: string, name: string, sections: AgentSection[] }} AgentView */
/** @typedef {import("./names.js").LabelChange} LabelChange */

export const AGENT_VIEWS_STORE = "agents.views";
export const CUSTOM_LAYOUT_PREFIX = "custom:";
const SECTION_LABEL_PREFIX = "omnia.section.";
const RANK_LABEL_PREFIX = "omnia.rank.";
const DEFAULT_SECTION_COLOR = "ansi4";
// Levels of sections: a section, its subsection, and theirs.
export const MAX_SECTION_DEPTH = 3;

/** @param {unknown} x @returns {x is Record<string, unknown>} */
const isRecord = (x) => typeof x === "object" && x !== null;
/** @param {unknown} x */
const text = (x) => (typeof x === "string" ? x : "");

/** @param {unknown} x @returns {AgentSection | null} */
const readSection = (x) => (isRecord(x) && typeof x.id === "string"
  ? { id: x.id, name: text(x.name), color: text(x.color) || DEFAULT_SECTION_COLOR, parentId: text(x.parentId) || null }
  : null);

// A section's depth (0: the top level), or null when its parents don't lead to the top: one is
// gone, or they loop.
/** @param {{ byId: Map<string, AgentSection>, section: AgentSection }} params */
const getDepth = ({ byId, section }) => {
  const seen = new Set([section.id]);
  let depth = 0;
  for (let id = section.parentId; id !== null; id = byId.get(id)?.parentId ?? null) {
    if (!byId.has(id) || seen.has(id)) return null;
    seen.add(id);
    depth += 1;
  }
  return depth;
};

// Saved before nesting (no parentId), a parent that's gone, a loop or one level too deep: the
// section goes to the top level.
/** @param {AgentSection[]} sections @returns {AgentSection[]} */
const withValidParents = (sections) => {
  const byId = new Map(sections.map((s) => [s.id, s]));
  return sections.map((section) => {
    const depth = getDepth({ byId, section });
    return depth === null || depth >= MAX_SECTION_DEPTH ? { ...section, parentId: null } : section;
  });
};

/** @param {unknown} x @returns {AgentView | null} */
const readView = (x) => (isRecord(x) && typeof x.id === "string"
  ? { id: x.id, name: text(x.name), sections: withValidParents((Array.isArray(x.sections) ? x.sections : []).map(readSection).filter((s) => s !== null)) }
  : null);

// The saved views; anything malformed is dropped.
/** @param {unknown} saved @returns {AgentView[]} */
export const readAgentViews = (saved) => (isRecord(saved) && Array.isArray(saved.views) ? saved.views.map(readView).filter((v) => v !== null) : []);

// Moves an agent into a section of a view at a rank; sectionId null (Unsorted) takes both labels off.
/** @param {{ terminal: string, viewId: string, sectionId: string | null, rank: number | null }} params @returns {LabelChange[]} */
export const getSectionLabels = ({ terminal, viewId, sectionId, rank }) => [{
  terminal,
  labels: [`${SECTION_LABEL_PREFIX}${viewId}=${sectionId ?? ""}`, `${RANK_LABEL_PREFIX}${viewId}=${sectionId === null || rank === null ? "" : rank}`],
}];

/** @param {{ labels: Record<string, string> | undefined, viewId: string }} params @returns {{ sectionId: string | null, rank: number | null }} */
export const getAgentSection = ({ labels, viewId }) => {
  const sectionId = labels?.[`${SECTION_LABEL_PREFIX}${viewId}`] || null;
  const rank = Number.parseFloat(labels?.[`${RANK_LABEL_PREFIX}${viewId}`] ?? "");
  return { sectionId, rank: Number.isFinite(rank) ? rank : null };
};

// ── The section tree ──

// The sections top to bottom as the list and the sheet show them: each one, then what's in it.
/** @param {AgentSection[]} sections @returns {SectionLine[]} */
export const getSectionOutline = (sections) => {
  /** @param {string | null} parentId @param {number} depth @returns {SectionLine[]} */
  const walk = (parentId, depth) => sections.filter((s) => s.parentId === parentId)
    .flatMap((section) => [{ section, depth }, ...walk(section.id, depth + 1)]);
  return walk(null, 0);
};

// A section and every section inside it, at any depth.
/** @param {{ sections: AgentSection[], sectionId: string }} params @returns {string[]} */
export const getSectionSubtreeIds = ({ sections, sectionId }) => [
  sectionId, ...sections.filter((s) => s.parentId === sectionId).flatMap((s) => getSectionSubtreeIds({ sections, sectionId: s.id })),
];

// How many levels a section takes with what's in it: 1 alone, 2 with subsections, ...
/** @param {{ sections: AgentSection[], sectionId: string }} params @returns {number} */
const getSubtreeLevels = ({ sections, sectionId }) => 1 + Math.max(0, ...sections.filter((s) => s.parentId === sectionId).map((s) => getSubtreeLevels({ sections, sectionId: s.id })));

/** @param {{ sections: AgentSection[], sectionId: string | null }} params @returns {number} */
const getSectionDepth = ({ sections, sectionId }) => {
  const section = sections.find((s) => s.id === sectionId);
  return section ? getDepth({ byId: new Map(sections.map((s) => [s.id, s])), section }) ?? 0 : -1;
};

// Whether a section (and what's in it) may go into parentId (null: the top level): never into
// itself or a section inside it, and never deeper than MAX_SECTION_DEPTH.
/** @param {{ sections: AgentSection[], sectionId: string, parentId: string | null }} params */
export const canNestSection = ({ sections, sectionId, parentId }) => {
  if (parentId !== null && !sections.some((s) => s.id === parentId)) return false;
  if (parentId !== null && getSectionSubtreeIds({ sections, sectionId }).includes(parentId)) return false;
  return getSectionDepth({ sections, sectionId: parentId }) + 1 + getSubtreeLevels({ sections, sectionId }) <= MAX_SECTION_DEPTH;
};

// Whether a section can have a new subsection.
/** @param {{ sections: AgentSection[], sectionId: string }} params */
export const canAddSubsection = ({ sections, sectionId }) => getSectionDepth({ sections, sectionId }) + 1 < MAX_SECTION_DEPTH;

// ── Editing (the Edit view sheet): each takes the views and returns them changed ──

// A new section's colors, in turn: the first one no section has yet, then they repeat.
export const SECTION_COLORS = ["ansi4", "ansi2", "ansi3", "ansi5", "ansi6", "ansi1"];

/** @param {AgentSection[]} sections */
export const getNextSectionColor = (sections) => {
  const used = new Set(sections.map((s) => s.color));
  return SECTION_COLORS.find((c) => !used.has(c)) ?? SECTION_COLORS[sections.length % SECTION_COLORS.length];
};

/** @param {{ views: AgentView[], viewId: string, change: (view: AgentView) => AgentView }} params @returns {AgentView[]} */
const withView = ({ views, viewId, change }) => views.map((v) => (v.id === viewId ? change(v) : v));

// A new view, last, with one empty section.
/** @param {{ views: AgentView[], viewId: string, sectionId: string }} params @returns {AgentView[]} */
export const addView = ({ views, viewId, sectionId }) => [...views, { id: viewId, name: "", sections: [{ id: sectionId, name: "", color: getNextSectionColor([]), parentId: null }] }];

/** @param {{ views: AgentView[], viewId: string, name: string }} params @returns {AgentView[]} */
export const renameView = ({ views, viewId, name }) => withView({ views, viewId, change: (v) => ({ ...v, name }) });

/** @param {{ views: AgentView[], viewId: string }} params @returns {AgentView[]} */
export const deleteView = ({ views, viewId }) => views.filter((v) => v.id !== viewId);

// A view nobody filled in: no name and no named section. A new view closed like this is dropped.
/** @param {AgentView} view */
export const isEmptyView = (view) => !view.name.trim() && view.sections.every((s) => !s.name.trim());

// What Delete view asks before it runs: how many agents lose their place in the view.
/** @param {{ agentCount: number }} params */
export const getDeleteViewPrompt = ({ agentCount }) => {
  if (agentCount === 0) return "Delete this view?";
  return `Delete this view? ${agentCount} ${agentCount === 1 ? "agent leaves" : "agents leave"} its sections.`;
};

// A new empty section, last in parentId (null: the top level), in the next color. A parent
// already at the deepest level takes none.
/** @param {{ views: AgentView[], viewId: string, sectionId: string, parentId?: string | null }} params @returns {AgentView[]} */
export const addSection = ({ views, viewId, sectionId, parentId = null }) => withView({
  views, viewId, change: (v) => (parentId !== null && !canAddSubsection({ sections: v.sections, sectionId: parentId }) ? v
    : { ...v, sections: [...v.sections, { id: sectionId, name: "", color: getNextSectionColor(v.sections), parentId }] }),
});

// A section's new name or color.
/** @param {{ views: AgentView[], viewId: string, sectionId: string, change: Partial<Omit<AgentSection, "id">> }} params @returns {AgentView[]} */
export const updateSection = ({ views, viewId, sectionId, change }) => withView({
  views, viewId, change: (v) => ({ ...v, sections: v.sections.map((s) => (s.id === sectionId ? { ...s, ...change } : s)) }),
});

// A section (with what's in it) into parentId (null: the top level) at index `to` among its new
// siblings, kept inside them. Into itself, a section inside it or past MAX_SECTION_DEPTH: no change.
/** @param {{ views: AgentView[], viewId: string, sectionId: string, parentId: string | null, to: number }} params @returns {AgentView[]} */
export const nestSection = ({ views, viewId, sectionId, parentId, to }) => withView({
  views, viewId, change: (v) => {
    const section = v.sections.find((s) => s.id === sectionId);
    if (!section || !canNestSection({ sections: v.sections, sectionId, parentId })) return v;
    const rest = v.sections.filter((s) => s.id !== sectionId);
    const siblings = rest.filter((s) => s.parentId === parentId);
    const before = siblings[Math.max(0, to)];
    const at = before ? rest.indexOf(before) : rest.length;
    return { ...v, sections: [...rest.slice(0, at), { ...section, parentId }, ...rest.slice(at)] };
  },
});

// A section at index `to` among its siblings, kept inside them.
/** @param {{ views: AgentView[], viewId: string, sectionId: string, to: number }} params @returns {AgentView[]} */
export const moveSection = ({ views, viewId, sectionId, to }) => {
  const parentId = views.find((v) => v.id === viewId)?.sections.find((s) => s.id === sectionId)?.parentId ?? null;
  return nestSection({ views, viewId, sectionId, parentId, to });
};

// ⌘]: a section goes last into the sibling above it. ⌘[: out of its parent, right after it.
/** @param {{ views: AgentView[], viewId: string, sectionId: string, step: -1 | 1 }} params @returns {AgentView[]} */
export const indentSection = ({ views, viewId, sectionId, step }) => {
  const sections = views.find((v) => v.id === viewId)?.sections ?? [];
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return views;
  const siblings = sections.filter((s) => s.parentId === section.parentId);
  if (step === 1) {
    const above = siblings[siblings.indexOf(section) - 1];
    if (!above) return views;
    return nestSection({ views, viewId, sectionId, parentId: above.id, to: sections.filter((s) => s.parentId === above.id).length });
  }
  const parent = sections.find((s) => s.id === section.parentId);
  if (!parent) return views;
  const parentAt = sections.filter((s) => s.parentId === parent.parentId).indexOf(parent);
  return nestSection({ views, viewId, sectionId, parentId: parent.parentId, to: parentAt + 1 });
};

// A section goes with every section inside it.
/** @param {{ views: AgentView[], viewId: string, sectionId: string }} params @returns {AgentView[]} */
export const deleteSection = ({ views, viewId, sectionId }) => withView({
  views, viewId, change: (v) => {
    const gone = new Set(getSectionSubtreeIds({ sections: v.sections, sectionId }));
    return { ...v, sections: v.sections.filter((s) => !gone.has(s.id)) };
  },
});

// What deleting a section with subsections asks first: how many go with it, and how many agents
// leave for Unsorted. A section without subsections goes without asking.
/** @param {{ subsectionCount: number, agentCount: number }} params */
export const getDeleteSectionPrompt = ({ subsectionCount, agentCount }) => {
  // Its subsections were deleted while it asked.
  if (subsectionCount === 0) return agentCount === 0 ? "Delete this section?" : `Delete this section? ${agentCount} ${agentCount === 1 ? "agent goes" : "agents go"} to Unsorted.`;
  const subsections = `${subsectionCount} ${subsectionCount === 1 ? "subsection" : "subsections"}`;
  if (agentCount === 0) return `Delete with ${subsections}?`;
  return `Delete with ${subsections}? ${agentCount} ${agentCount === 1 ? "agent goes" : "agents go"} to Unsorted.`;
};

// Takes the section and rank labels of a view off the agents in some of its sections (a deleted
// section and those inside it); sectionIds null: off every agent with either label of the view
// (the view is deleted).
/**
 * @param {{ terminals: { address: string, labels?: Record<string, string> }[], viewId: string, sectionIds: string[] | null }} params
 * @returns {LabelChange[]}
 */
export const getClearSectionLabels = ({ terminals, viewId, sectionIds }) => terminals
  .filter(({ labels = {} }) => {
    const section = labels[`${SECTION_LABEL_PREFIX}${viewId}`];
    return sectionIds === null ? section !== undefined || labels[`${RANK_LABEL_PREFIX}${viewId}`] !== undefined : section !== undefined && sectionIds.includes(section);
  })
  .flatMap(({ address }) => getSectionLabels({ terminal: address, viewId, sectionId: null, rank: null }));

// Dragging a section's grip in the sheet across its outline (each section, then what's in it): the
// section moves with what's in it. Up and down picks the slot (getSectionDrop); sideways, one
// `indent` per level, picks the depth, within what the rows around the slot allow. slot: before
// which outline row the drop line shows; depth: the line's level. parentId and to: what
// nestSection gets. null: no place there (too deep).
/**
 * @param {{ outline: SectionLine[], heights: number[], gap: number, from: number, dy: number, dx: number, indent: number }} params
 * @returns {{ slot: number, depth: number, parentId: string | null, to: number, isMoved: boolean } | null}
 */
export const getSectionTreeDrop = ({ outline, heights, gap, from, dy, dx, indent }) => {
  const dragged = outline[from];
  if (!dragged) return null;
  const sections = outline.map((l) => l.section);
  const size = getSectionSubtreeIds({ sections, sectionId: dragged.section.id }).length;
  const { slot } = getSectionDrop({ heights, gap, from, dy });
  // The rows without the dragged ones, and the slot among them; a slot inside the dragged ones stays put.
  const rest = [...outline.slice(0, from), ...outline.slice(from + size)];
  const at = slot <= from ? slot : slot > from + size ? slot - size : from;
  const above = rest[at - 1];
  const below = rest[at];
  const levels = getSubtreeLevels({ sections, sectionId: dragged.section.id });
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

// Dragging a section's grip in the sheet: the pointer starts at the dragged row's middle and has
// moved dy. slot: where the drop line shows (before row `slot`; the row count: after the last),
// one past each row whose middle the pointer has passed. to: the index moveSection gets.
/** @param {{ heights: number[], gap: number, from: number, dy: number }} params @returns {{ slot: number, to: number }} */
export const getSectionDrop = ({ heights, gap, from, dy }) => {
  const tops = heights.map((_, i) => heights.slice(0, i).reduce((sum, h) => sum + h + gap, 0));
  const middles = heights.map((h, i) => tops[i] + h / 2);
  const pointer = (middles[from] ?? 0) + dy;
  const slot = middles.filter((m) => m < pointer).length;
  return { slot, to: slot > from ? slot - 1 : slot };
};

// ── Dragging an agent into a section (the list) ──

// The rank for a slot among a section's rows (their ranks top to bottom, without the dragged
// agent): halfway between the neighbours, one past an end, 1 in an empty section. Unranked rows
// don't count. Neighbours of equal rank have nothing between them: it lands after their run.
/** @param {{ ranks: (number | null)[], slot: number }} params */
export const getDropRank = ({ ranks, slot }) => {
  const before = ranks.slice(0, slot).filter((r) => r !== null).at(-1) ?? null;
  const after = ranks.slice(slot).find((r) => r !== null && (before === null || r > before)) ?? null;
  if (before === null) return after === null ? 1 : after - 1;
  return after === null ? before + 1 : (before + after) / 2;
};

/** @typedef {import("./drag.js").DropHint} DropHint */

// A drop of an agent on a section: rows: the section's rows top to bottom; slot: before which
// row (the row count: after the last), null for its header (appends). Where it is already (the
// header of its own section, or a slot beside itself) does nothing. Unsorted has no ranks.
/**
 * @param {{ rows: { address: string, rank: number | null }[], agent: string, slot: number | null, sectionName: string, isUnsorted: boolean }} params
 * @returns {{ hint: DropHint, rank: number | null }}
 */
export const getAgentDrop = ({ rows, agent, slot, sectionName, isUnsorted }) => {
  const self = rows.findIndex((r) => r.address === agent);
  const isSame = self >= 0 && (slot === null || isUnsorted || slot === self || slot === self + 1);
  const hint = { isAllowed: !isSame, text: isSame ? `Already in ${sectionName}` : `Move to ${sectionName}` };
  if (isUnsorted) return { hint, rank: null };
  const others = rows.filter((r) => r.address !== agent).map((r) => r.rank);
  const at = slot === null ? others.length : self >= 0 && slot > self ? slot - 1 : slot;
  return { hint, rank: getDropRank({ ranks: others, slot: at }) };
};

/** @param {{ agentName: string, sectionName: string, isUndo?: boolean }} params */
export const getSectionMoveToast = ({ agentName, sectionName, isUndo = false }) => `Moved ${agentName} ${isUndo ? "back " : ""}to ${sectionName}`;

// ── Move to section, from the keyboard (the palette or an agent's right-click) ──

export const UNSORTED_TITLE = "Unsorted";
const UNTITLED_SECTION = "Untitled section";

/** @param {{ name: string }} section */
export const getSectionName = (section) => section.name.trim() || UNTITLED_SECTION;

// The picker's choices: the view's sections as its outline shows them (depth: how far in), then
// Unsorted; isCurrent: where the agent is (Unsorted when its label names no section of the view).
/**
 * @param {{ view: AgentView, labels: Record<string, string> | undefined }} params
 * @returns {{ sectionId: string | null, name: string, color: string | null, depth: number, isCurrent: boolean }[]}
 */
export const getSectionChoices = ({ view, labels }) => {
  const { sectionId } = getAgentSection({ labels, viewId: view.id });
  const current = view.sections.some((s) => s.id === sectionId) ? sectionId : null;
  return [
    ...getSectionOutline(view.sections).map(({ section: s, depth }) => ({ sectionId: s.id, name: getSectionName(s), color: s.color, depth, isCurrent: s.id === current })),
    { sectionId: null, name: UNSORTED_TITLE, color: null, depth: 0, isCurrent: current === null },
  ];
};

// ⌥↑ / ⌥↓: the agent's rank past its neighbour above (step -1) or below (1) in its section's rows;
// null at an end, or when it isn't in the rows.
/** @param {{ rows: { address: string, rank: number | null }[], agent: string, step: -1 | 1 }} params */
export const getNudgeRank = ({ rows, agent, step }) => {
  const self = rows.findIndex((r) => r.address === agent);
  const slot = self + step;
  if (self < 0 || slot < 0 || slot >= rows.length) return null;
  return getDropRank({ ranks: rows.filter((r) => r.address !== agent).map((r) => r.rank), slot });
};

// A section's rows with the ranks the list sent but doesn't show yet (pending: agent → rank),
// in rank order again, so quick moves build on each other. Unranked rows stay last.
/** @param {{ rows: { address: string, rank: number | null }[], pending: Map<string, number> }} params */
export const withPendingRanks = ({ rows, pending }) => {
  if (!rows.some((r) => pending.has(r.address))) return rows;
  return rows.map((r) => (pending.has(r.address) ? { ...r, rank: pending.get(r.address) ?? null } : r))
    .sort((x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity) || 0);
};

// ← / → on a section's color button: the color before or after it, round and round; one that
// isn't a section color starts at the first.
/** @param {{ color: string, step: -1 | 1 }} params */
export const getSectionColorStep = ({ color, step }) => {
  const at = SECTION_COLORS.indexOf(color);
  if (at < 0) return SECTION_COLORS[0];
  return SECTION_COLORS[(at + step + SECTION_COLORS.length) % SECTION_COLORS.length];
};

// ── New agent… from a view's or a section's right-click ──

// The labels that put a new agent last in the section it was started from; sectionId null (the
// view's own menu, or Unsorted): none, it shows in Unsorted already.
/**
 * @param {{ terminal: string, viewId: string, sectionId: string | null, terminals: { address: string, labels?: Record<string, string> }[] }} params
 * @returns {LabelChange[]}
 */
export const getNewAgentSectionLabels = ({ terminal, viewId, sectionId, terminals }) => {
  if (sectionId === null) return [];
  const ranks = terminals.map(({ labels }) => getAgentSection({ labels, viewId }))
    .filter((s) => s.sectionId === sectionId && s.rank !== null).map((s) => s.rank).sort((x, y) => (x ?? 0) - (y ?? 0));
  return getSectionLabels({ terminal, viewId, sectionId, rank: getDropRank({ ranks, slot: ranks.length }) });
};

// ── Close all and New section, from a view's or a section's right-click ──

/** @typedef {{ kind: string, lead?: { address: string }, agent?: { address: string }, children?: GroupRow[] }} GroupRow */
/** @typedef {{ rows: GroupRow[], groups: GroupTree[] }} GroupTree */

// The agents some groups show (a section: its own rows, then its subsections'), each once, top to
// bottom; a lead's agents under it too. live: the agents still open; others (closed rows) drop out.
/** @param {{ groups: GroupTree[], live: Set<string> }} params @returns {string[]} */
export const getGroupAgentAddresses = ({ groups, live }) => {
  /** @param {GroupRow} r @returns {string[]} */
  const ofRow = (r) => [(r.kind === "lead" ? r.lead?.address : r.agent?.address) ?? "", ...(r.children ?? []).flatMap(ofRow)];
  /** @param {GroupTree} g @returns {string[]} */
  const ofGroup = (g) => [...g.rows.flatMap(ofRow), ...g.groups.flatMap(ofGroup)];
  return [...new Set(groups.flatMap(ofGroup))].filter((address) => live.has(address));
};

// What Close all asks before it closes: how many agents close.
/** @param {{ agentCount: number }} params */
export const getCloseAllPrompt = ({ agentCount }) => `Close ${agentCount} ${agentCount === 1 ? "agent" : "agents"}?`;

// New section from a right-click: the view's header adds one at the top level (parentId null), a
// section's header one inside it; none on Unsorted or a section at the deepest level (null).
/** @param {{ sections: AgentSection[], sectionId: string | null, isUnsorted: boolean }} params @returns {{ parentId: string | null } | null} */
export const getNewSectionParent = ({ sections, sectionId, isUnsorted }) => {
  if (isUnsorted) return null;
  if (sectionId === null) return { parentId: null };
  return canAddSubsection({ sections, sectionId }) ? { parentId: sectionId } : null;
};

// The items of a view's or section's right-click, in order. sectionId null: the view's header or
// Unsorted, which have no Delete section. Close all only with agents to close.
/**
 * @param {{ sectionId: string | null, agentCount: number, newSection: { parentId: string | null } | null }} params
 * @returns {("newAgent" | "newSection" | "deleteSection" | "closeAll")[]}
 */
export const getPlaceMenuItems = ({ sectionId, agentCount, newSection }) => [
  "newAgent",
  ...(newSection ? /** @type {const} */ (["newSection"]) : []),
  ...(sectionId !== null ? /** @type {const} */ (["deleteSection"]) : []),
  ...(agentCount > 0 ? /** @type {const} */ (["closeAll"]) : []),
];
