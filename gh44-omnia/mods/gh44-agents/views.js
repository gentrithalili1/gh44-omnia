// Custom views: named views whose sections (name, color, manual order) group agents; the view
// menu picks one as shared("agents.layout") = "custom:<viewId>". The views live in
// shared("agents.views"). An agent's section in a view is the omnia.section.<viewId> label on
// its terminal, its place in the section the omnia.rank.<viewId> label (a number, fractional so
// a move rewrites one terminal only). Like omnia.name, labels survive restarts and work on other
// machines; an empty value (`key=`) takes a label off. Pure, so tests/ can load it without Herdr.

/** @typedef {{ id: string, name: string, color: string }} AgentSection */
// color: a theme token name, like "ansi4".
/** @typedef {{ id: string, name: string, sections: AgentSection[] }} AgentView */
/** @typedef {import("./names.js").LabelChange} LabelChange */

export const AGENT_VIEWS_STORE = "agents.views";
export const CUSTOM_LAYOUT_PREFIX = "custom:";
const SECTION_LABEL_PREFIX = "omnia.section.";
const RANK_LABEL_PREFIX = "omnia.rank.";
const DEFAULT_SECTION_COLOR = "ansi4";

/** @param {unknown} x @returns {x is Record<string, unknown>} */
const isRecord = (x) => typeof x === "object" && x !== null;
/** @param {unknown} x */
const text = (x) => (typeof x === "string" ? x : "");

/** @param {unknown} x @returns {AgentSection | null} */
const readSection = (x) => (isRecord(x) && typeof x.id === "string"
  ? { id: x.id, name: text(x.name), color: text(x.color) || DEFAULT_SECTION_COLOR }
  : null);

/** @param {unknown} x @returns {AgentView | null} */
const readView = (x) => (isRecord(x) && typeof x.id === "string"
  ? { id: x.id, name: text(x.name), sections: (Array.isArray(x.sections) ? x.sections : []).map(readSection).filter((s) => s !== null) }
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
export const addView = ({ views, viewId, sectionId }) => [...views, { id: viewId, name: "", sections: [{ id: sectionId, name: "", color: getNextSectionColor([]) }] }];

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

// A new empty section, last, in the next color.
/** @param {{ views: AgentView[], viewId: string, sectionId: string }} params @returns {AgentView[]} */
export const addSection = ({ views, viewId, sectionId }) => withView({
  views, viewId, change: (v) => ({ ...v, sections: [...v.sections, { id: sectionId, name: "", color: getNextSectionColor(v.sections) }] }),
});

// A section's new name or color.
/** @param {{ views: AgentView[], viewId: string, sectionId: string, change: Partial<Omit<AgentSection, "id">> }} params @returns {AgentView[]} */
export const updateSection = ({ views, viewId, sectionId, change }) => withView({
  views, viewId, change: (v) => ({ ...v, sections: v.sections.map((s) => (s.id === sectionId ? { ...s, ...change } : s)) }),
});

// A section at index `to`, kept inside the list.
/** @param {{ views: AgentView[], viewId: string, sectionId: string, to: number }} params @returns {AgentView[]} */
export const moveSection = ({ views, viewId, sectionId, to }) => withView({
  views, viewId, change: (v) => {
    const section = v.sections.find((s) => s.id === sectionId);
    if (!section) return v;
    const rest = v.sections.filter((s) => s.id !== sectionId);
    const at = Math.max(0, Math.min(rest.length, to));
    return { ...v, sections: [...rest.slice(0, at), section, ...rest.slice(at)] };
  },
});

/** @param {{ views: AgentView[], viewId: string, sectionId: string }} params @returns {AgentView[]} */
export const deleteSection = ({ views, viewId, sectionId }) => withView({
  views, viewId, change: (v) => ({ ...v, sections: v.sections.filter((s) => s.id !== sectionId) }),
});

// Takes the section and rank labels of a view off the agents in one of its sections; sectionId
// null: off every agent with either label of the view (the view is deleted).
/**
 * @param {{ terminals: { address: string, labels?: Record<string, string> }[], viewId: string, sectionId: string | null }} params
 * @returns {LabelChange[]}
 */
export const getClearSectionLabels = ({ terminals, viewId, sectionId }) => terminals
  .filter(({ labels = {} }) => {
    const section = labels[`${SECTION_LABEL_PREFIX}${viewId}`];
    return sectionId === null ? section !== undefined || labels[`${RANK_LABEL_PREFIX}${viewId}`] !== undefined : section === sectionId;
  })
  .flatMap(({ address }) => getSectionLabels({ terminal: address, viewId, sectionId: null, rank: null }));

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

// The picker's choices: the view's sections in order, then Unsorted; isCurrent: where the agent is
// (Unsorted when its label names no section of the view).
/**
 * @param {{ view: AgentView, labels: Record<string, string> | undefined }} params
 * @returns {{ sectionId: string | null, name: string, color: string | null, isCurrent: boolean }[]}
 */
export const getSectionChoices = ({ view, labels }) => {
  const { sectionId } = getAgentSection({ labels, viewId: view.id });
  const current = view.sections.some((s) => s.id === sectionId) ? sectionId : null;
  return [
    ...view.sections.map((s) => ({ sectionId: s.id, name: getSectionName(s), color: s.color, isCurrent: s.id === current })),
    { sectionId: null, name: UNSORTED_TITLE, color: null, isCurrent: current === null },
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
