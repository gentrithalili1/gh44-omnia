// The agents list's groups for the picked view (shared("agents.layout")):
// - status (default): Pinned, then Needs you, Done, Working, Idle; rows name their space. A lead
//   shows flat with its crown in its own status group.
// - space: a group per space; each lead first with the agents it follows in that space under it,
//   then the rest. An agent stays in its own space: one whose lead is elsewhere names its lead.
// - lead: a group per lead (the lead is its header) with the agents it follows, wherever they
//   are; then No lead.
// - machine: a group per machine holding its spaces as in By space.
// In these three a drag orders a group's rows (a lead's agents too): by the omnia.rank label
// (ranks.js), unranked rows after in the order above.
// - custom:<viewId>: a view someone made (views.js): its sections in order (subsections nested,
//   after a section's own agents), each agent in the section its labels name, by rank; then
//   Unsorted with the rest. Leads show flat with the crown.
// `order` is what agent.next /
// agent.prev walk: the shown agents and leads, top to bottom.
// Pure, so tests/ can load it without Herdr.
import { getAgentSection, CUSTOM_LAYOUT_PREFIX, UNSORTED_TITLE } from "./views.js";
import { getLabelRank, sortByRank } from "./ranks.js";

/** @typedef {"status" | "space" | "lead" | "machine"} BuiltInLayout */
/** @typedef {BuiltInLayout | `custom:${string}`} AgentsLayout */
/** @typedef {import("./views.js").AgentView} AgentView */
/** @typedef {"blocked" | "done" | "working" | "idle"} AgentStatus */
/** @typedef {{ address: string, space: string, status: AgentStatus, pinned: boolean, tab: string, tab_name: string, labels?: Record<string, string> }} GroupAgent */
/** @typedef {{ id: string, name: string, machine: string | null, parent?: string | null }} GroupSpace */
// parent: a worktree space's main checkout space; By space and By machine nest it there.
/** @typedef {import("./leads.js").Lead & { terminal?: string | null }} GroupLead */
// isCross: the row is out of its space's group, so it names its space. A lead's children are the
// rows under it; followers: every agent it follows, wherever it is. An agent's lead: set when its
// lead is in another space, so the row names it.
/**
 * @typedef {{ kind: "lead", lead: GroupLead, isCross: boolean, children: AgentRow[], followers: GroupAgent[] }
 *   | { kind: "agent", agent: GroupAgent, isCross: boolean, lead?: GroupLead | null }} AgentRow
 */
/** @typedef {"pinned" | "status" | "space" | "lead" | "noLead" | "machine" | "section" | "unsorted"} GroupKind */
/**
 * @typedef {{ id: string, kind: GroupKind, title: string, status: AgentStatus | null, space: string | null, machine: string | null,
 *   lead: GroupLead | null, count: number, rows: AgentRow[], groups: AgentGroup[], isWorktree?: boolean, color: string | null, sectionId: string | null }} AgentGroup
 */

export const AGENTS_LAYOUT_STORE = "agents.layout";
/** @type {{ id: BuiltInLayout, label: string }[]} */
const AGENTS_LAYOUTS = [
  { id: "status", label: "By status" },
  { id: "space", label: "By space" },
  { id: "lead", label: "By lead" },
  { id: "machine", label: "By machine" },
];
/** @type {{ status: AgentStatus, title: string }[]} */
const STATUS_GROUPS = [
  { status: "blocked", title: "Needs you" },
  { status: "done", title: "Done" },
  { status: "working", title: "Working" },
  { status: "idle", title: "Idle" },
];
const LOCAL_MACHINE = "local";
// A custom view's Unsorted group's sectionId (a section's own ids are made by the sheet).
export const UNSORTED_SECTION = "unsorted";
const MAX_VIEW_SHORTCUT = 9;
const UNTITLED_VIEW = "Untitled view";

// saved: shared("agents.layout"). views: the custom views there are; a custom view that's gone
// falls back to By status.
/** @param {{ saved: unknown, views?: AgentView[] }} params @returns {AgentsLayout} */
export const getAgentsLayout = ({ saved, views = [] }) => {
  const viewId = getCustomViewId(saved);
  if (viewId !== null) return views.some((v) => v.id === viewId) ? `${CUSTOM_LAYOUT_PREFIX}${viewId}` : "status";
  return AGENTS_LAYOUTS.find((l) => l.id === saved)?.id ?? "status";
};

// The view menu: the built-in views, then the custom ones; ⌃1 to ⌃9 pick the first nine.
/** @param {AgentView[]} views @returns {{ id: AgentsLayout, label: string, shortcut: number | null, isCustom: boolean }[]} */
export const getViewChoices = (views) => [
  ...AGENTS_LAYOUTS.map((l) => ({ id: l.id, label: l.label, isCustom: false })),
  ...views.map((v) => ({ id: /** @type {AgentsLayout} */ (`${CUSTOM_LAYOUT_PREFIX}${v.id}`), label: getViewName(v), isCustom: true })),
].map((c, i) => ({ ...c, shortcut: i < MAX_VIEW_SHORTCUT ? i + 1 : null }));

// The picked view's name, as the header shows it.
/** @param {{ layout: AgentsLayout, views: AgentView[] }} params */
export const getViewLabel = ({ layout, views }) => {
  const viewId = getCustomViewId(layout);
  const view = viewId === null ? null : views.find((v) => v.id === viewId);
  return view ? getViewName(view) : AGENTS_LAYOUTS.find((l) => l.id === layout)?.label ?? "";
};

/** @param {AgentView} view */
const getViewName = (view) => view.name.trim() || UNTITLED_VIEW;

// The view id of a custom layout; null for a built-in one.
/** @param {unknown} layout @returns {string | null} */
export const getCustomViewId = (layout) => (typeof layout === "string" && layout.startsWith(CUSTOM_LAYOUT_PREFIX) ? layout.slice(CUSTOM_LAYOUT_PREFIX.length) : null);

/** @param {Partial<AgentGroup> & { id: string, kind: GroupKind, title: string }} params @returns {AgentGroup} */
const group = ({ rows = [], groups = [], count = rows.length, status = null, space = null, machine = null, lead = null, color = null, sectionId = null, ...rest }) => ({
  ...rest, status, space, machine, lead, count, rows, groups, color, sectionId,
});

/** @param {GroupAgent} agent @returns {AgentRow} */
const agentRow = (agent, isCross = false, lead = null) => ({ kind: "agent", agent, isCross, lead });

// A space's checkout as the list nests it: one on the same machine that isn't a worktree itself;
// null: a top-level group. Dragging a group (groupDrag.js) nests by the same rule.
/** @param {{ known: Map<string, GroupSpace>, space: GroupSpace }} params @returns {string | null} */
export const getListParent = ({ known, space }) => {
  const p = space.parent ? known.get(space.parent) : null;
  return p && p.id !== space.id && (p.machine ?? null) === (space.machine ?? null) && !p.parent ? p.id : null;
};

/**
 * spaces: Herdr's spaces in order (their names and machines). views: the custom views (a custom
 * layout reads its sections from there; each agent's labels say where it goes).
 * @param {{ agents: GroupAgent[], layout: AgentsLayout, leads: GroupLead[], spaces: GroupSpace[], machines: { id: string | null, name: string }[], views?: AgentView[] }} params
 * @returns {{ groups: AgentGroup[], order: string[] }}
 */
export const groupAgents = ({ agents, layout, leads, spaces: allSpaces, machines, views = [] }) => {
  const leadAddresses = new Set(leads.map((l) => l.address));
  const labelsOf = new Map(agents.map((a) => [a.address, a.labels]));
  // A group's rows in their manual order (By space, By lead, By machine).
  /** @param {AgentRow[]} rows */
  const byRank = (rows) => sortByRank({ items: rows, rankOf: (r) => getLabelRank(labelsOf.get(r.kind === "lead" ? r.lead.address : r.agent.address)) });
  const workers = agents.filter((a) => !leadAddresses.has(a.address));
  // Each agent follows one lead.
  /** @type {Map<string, string>} */
  const ownerOf = new Map();
  for (const l of leads) for (const f of l.followers) if (!ownerOf.has(f)) ownerOf.set(f, l.address);
  const followersOf = (/** @type {GroupLead} */ lead) => workers.filter((a) => ownerOf.get(a.address) === lead.address);
  const followed = new Set(workers.filter((a) => ownerOf.has(a.address)).map((a) => a.address));
  const leadOf = (/** @type {GroupAgent} */ a) => leads.find((l) => l.address === ownerOf.get(a.address)) ?? null;
  // Nested under its lead: a follower in the lead's own space.
  const isNested = (/** @type {GroupAgent} */ a) => leadOf(a)?.space === a.space;
  // Under its lead's row: its followers of that space; none out of its space (By status, custom views).
  /** @param {GroupLead} lead @returns {AgentRow} */
  const leadRow = (lead, isCross = false) => ({
    kind: "lead", lead, isCross, followers: followersOf(lead),
    children: isCross ? [] : byRank(followersOf(lead).filter((a) => a.space === lead.space).map((a) => agentRow(a))),
  });

  // The spaces with an agent or a lead in them, in Herdr's order.
  // A worktree space nests under its main checkout's space (on the same machine), which shows
  // then even with no agents of its own.
  const used = new Set([...agents.map((a) => a.space), ...leads.map((l) => l.space)]);
  const known = new Map(allSpaces.map((s) => [s.id, s]));
  /** @param {GroupSpace} s */
  const parentOf = (s) => getListParent({ known, space: s });
  for (const s of allSpaces) if (used.has(s.id) && parentOf(s)) used.add(/** @type {string} */ (parentOf(s)));
  const spaces = new Map(allSpaces.filter((s) => used.has(s.id)).map((s) => [s.id, { name: s.name, machine: s.machine ?? null, parent: parentOf(s) }]));
  const topSpaces = () => [...spaces].filter(([, s]) => !s.parent);
  /** @param {string} id @returns {AgentGroup} */
  const spaceGroup = (id) => {
    const worktrees = [...spaces].filter(([, s]) => s.parent === id).map(([wid]) => spaceGroup(wid));
    const rows = byRank([
      ...leads.filter((l) => l.space === id).map((l) => leadRow(l)),
      ...workers.filter((a) => a.space === id && !isNested(a)).map((a) => agentRow(a, false, leadOf(a))),
    ]);
    const count = rows.reduce((n, r) => n + 1 + (r.kind === "lead" ? r.children.length : 0), 0) + worktrees.reduce((n, g) => n + g.count, 0);
    const s = spaces.get(id);
    return group({ id: `space:${id}`, kind: "space", title: s?.name ?? "", space: id, machine: s?.machine ?? null, rows, count, groups: worktrees, isWorktree: Boolean(s?.parent) });
  };

  /** @type {AgentGroup[]} */
  const groups = [];
  const viewId = getCustomViewId(layout);
  /** @type {BuiltInLayout | "custom"} */
  const kind = viewId === null ? /** @type {BuiltInLayout} */ (layout) : "custom";
  switch (kind) {
    case "status": {
      // A lead sits in its status group like any agent, flat with its crown.
      /** @param {GroupAgent} a @returns {AgentRow} */
      const row = (a) => {
        const l = leads.find((x) => x.address === a.address);
        return l ? leadRow(l, true) : agentRow(a, true);
      };
      const pinned = agents.filter((a) => a.pinned);
      if (pinned.length) groups.push(group({ id: "pinned", kind: "pinned", title: "Pinned", rows: pinned.map(row) }));
      for (const { status, title } of STATUS_GROUPS) {
        const rows = agents.filter((a) => !a.pinned && a.status === status).map(row);
        if (rows.length) groups.push(group({ id: `status:${status}`, kind: "status", title, status, rows }));
      }
      break;
    }
    case "space":
      for (const [id] of topSpaces()) groups.push(spaceGroup(id));
      break;
    case "lead":
      for (const l of leads) {
        groups.push(group({ id: `lead:${l.address}`, kind: "lead", title: l.name, space: l.space, lead: l, rows: byRank(followersOf(l).map((a) => agentRow(a, true))) }));
      }
      groups.push(group({ id: "noLead", kind: "noLead", title: "No lead", rows: byRank(workers.filter((a) => !followed.has(a.address)).map((a) => agentRow(a, true))) }));
      break;
    case "machine":
      for (const m of machines) {
        const inner = topSpaces().filter(([, s]) => s.machine === m.id).map(([id]) => spaceGroup(id));
        if (!inner.length) continue;
        groups.push(group({ id: `machine:${m.id ?? LOCAL_MACHINE}`, kind: "machine", title: m.name, machine: m.id, groups: inner, count: inner.reduce((n, g) => n + g.count, 0) }));
      }
      break;
    case "custom": {
      const sections = views.find((v) => v.id === viewId)?.sections ?? [];
      const placed = agents.map((a) => ({ agent: a, ...getAgentSection({ labels: a.labels, viewId }) }));
      // A lead shows flat with its crown; Unsorted: no section, or one that's gone.
      /** @param {GroupAgent} a @returns {AgentRow} */
      const row = (a) => {
        const l = leads.find((x) => x.address === a.address);
        return l ? leadRow(l, true) : agentRow(a, true);
      };
      // A section: its own agents, then its subsections; its count takes in theirs.
      /** @param {import("./views.js").AgentSection} s @returns {AgentGroup} */
      const sectionGroup = (s) => {
        const rows = placed.filter((p) => p.sectionId === s.id)
          .sort((x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity) || 0)
          .map((p) => row(p.agent));
        const inner = sections.filter((x) => x.parentId === s.id).map(sectionGroup);
        return group({ id: `section:${s.id}`, kind: "section", title: s.name, color: s.color, sectionId: s.id, rows, groups: inner, count: rows.length + inner.reduce((n, g) => n + g.count, 0) });
      };
      for (const s of sections.filter((x) => x.parentId === null)) groups.push(sectionGroup(s));
      const sectionIds = new Set(sections.map((s) => s.id));
      // Each view folds its own Unsorted.
      groups.push(group({ id: `unsorted:${viewId}`, kind: "unsorted", title: UNSORTED_TITLE, sectionId: UNSORTED_SECTION, rows: placed.filter((p) => !sectionIds.has(p.sectionId)).map((p) => row(p.agent)) }));
      break;
    }
    default: {
      /** @type {never} */
      const unknownLayout = kind;
      return unknownLayout;
    }
  }

  const shown = new Set(agents.map((a) => a.address));
  /** @param {AgentRow} r @returns {string[]} */
  const rowOrder = (r) => {
    switch (r.kind) {
      case "lead": return [r.lead.address, ...r.children.flatMap(rowOrder)];
      case "agent": return [r.agent.address];
      default: {
        /** @type {never} */
        const unknownRow = r;
        return unknownRow;
      }
    }
  };
  /** @param {AgentGroup} g @returns {string[]} */
  const groupOrder = (g) => [...(g.lead ? [g.lead.address] : []), ...g.rows.flatMap(rowOrder), ...g.groups.flatMap(groupOrder)];
  return { groups, order: groups.flatMap(groupOrder).filter((a) => shown.has(a)) };
};

// Every fold key a view has: its groups (worktrees and machines' spaces too) and the leads that
// fold something: the agents they follow here, or their sub-agents (hasSubAgents). Collapse all
// and Expand all act on these. With folded, only the ones that show: a folded group's own key,
// not what it hides.
/** @param {{ groups: AgentGroup[], folded?: Set<string> | null, hasSubAgents?: (address: string) => boolean }} params @returns {string[]} */
export const getFoldIds = ({ groups, folded = null, hasSubAgents = () => false }) => groups.flatMap((g) => (folded?.has(g.id) ? [g.id] : [
  g.id,
  ...g.rows.flatMap((r) => (r.kind === "lead" && (r.children.length > 0 || hasSubAgents(r.lead.address)) ? [`fold:${r.lead.address}`] : [])),
  ...getFoldIds({ groups: g.groups, folded, hasSubAgents }),
]));
