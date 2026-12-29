// Pure, so tests/ can load it.
// Teams from the label contract (05 §3.3, RECIPE agents): an agent's lead is its omnia.lead label,
// else its hc parent (lib/agents/leads.js getParentOf). A child keeps its number as omnia.n and a
// name someone gave it as omnia.name; omnia.role=lead makes a lead before it has children. A team
// is a root (an agent with no live lead) and everyone under it; a tab shows one team (03 §4.2).
import { getParentOf, ROLE_LABEL, LEAD_ROLE } from "../lib/agents/leads.js";
import { getDisplayName } from "../lib/agents/names.js";
import { getLabelRank } from "../lib/agents/ranks.js";

export const N_LABEL = "omnia.n";
export const CHILDREN_LABEL = "omnia.children";

/**
 * A terminal as terminals() gives it (the fields teams use).
 * @typedef {{ address: string, name?: string | null, parent?: string | null, state?: string, labels?: Record<string, string> | null }} TeamTerminal
 * rank: its place among its siblings, the omnia.rank label a drag sets (gh44-agents ranks.js); null: unranked.
 * @typedef {{ id: string, name: string, n: number | null, lead: string | null, isLeadRole: boolean, rank?: number | null }} TeamMember
 */

// Its number under its lead (omnia.n), or null.
/** @param {Record<string, string> | null | undefined} labels */
export const getNumber = (labels) => {
  const n = Number(labels?.[N_LABEL]);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Team members from live agent terminals: each with its name, number and lead. A lead that is gone
// (closed, or not an agent here) leaves its children as roots of their own.
/** @param {{ terminals: TeamTerminal[] }} params @returns {TeamMember[]} */
export const getTeamMembers = ({ terminals }) => {
  const live = terminals.filter((t) => (t.state ?? "live") === "live");
  const ids = new Set(live.map((t) => t.address));
  return live.map((t) => {
    const parent = getParentOf({ address: t.address, parent: t.parent ?? null, labels: t.labels ?? undefined });
    return {
      id: t.address,
      name: getDisplayName({ labels: t.labels ?? undefined, fallback: t.name || t.address }),
      n: getNumber(t.labels),
      lead: parent && parent !== t.address && ids.has(parent) ? parent : null,
      isLeadRole: t.labels?.[ROLE_LABEL] === LEAD_ROLE,
      rank: getLabelRank(t.labels ?? undefined),
    };
  });
};

// `n · name` for a numbered child, else the name (comp O.label).
/** @param {{ n: number | null, name: string }} member */
export const getLabel = (member) => (member.n ? `${member.n} · ${member.name}` : member.name);

// Children of one member: ranked ones first by rank (a drag among them sets it, as gh44-agents
// orders a lead's agents), then by number (unnumbered last, in input order).
/** @template {TeamMember} T @param {{ members: T[], id: string }} params @returns {T[]} */
export const getChildren = ({ members, id }) => members
  .map((m, i) => ({ m, i }))
  .filter(({ m }) => m.lead === id)
  .sort((a, b) => (a.m.rank ?? Infinity) - (b.m.rank ?? Infinity) || (a.m.n ?? Infinity) - (b.m.n ?? Infinity) || a.i - b.i)
  .map(({ m }) => m);

// The root of a member's team: up through live leads. In a label loop (a leads b, b leads a) the
// loop's first address in sort order is the root, the same from every member of it.
/** @param {{ members: TeamMember[], id: string }} params @returns {string | null} */
export const getRootOf = ({ members, id }) => {
  const byId = new Map(members.map((m) => [m.id, m]));
  if (!byId.has(id)) return null;
  const chain = [id];
  for (let lead = byId.get(id)?.lead ?? null; lead; lead = byId.get(lead)?.lead ?? null) {
    const at = chain.indexOf(lead);
    if (at >= 0) return chain.slice(at).sort()[0];
    chain.push(lead);
  }
  return chain[chain.length - 1];
};

// m, then everyone under it, added to out. seen: a lead loop ends.
// Out here and not inside getTeam: a local function that calls itself can stay in memory (tests/desk-engine-loops.test.js).
/** @param {{ members: TeamMember[], m: TeamMember, depth: number, seen: Set<string>, out: (TeamMember & { depth: number })[] }} params */
const addTeam = ({ members, m, depth, seen, out }) => {
  if (seen.has(m.id)) return;
  seen.add(m.id);
  out.push({ ...m, depth });
  for (const child of getChildren({ members, id: m.id })) addTeam({ members, m: child, depth: depth + 1, seen, out });
};

// A team in tree order: the root, then each child followed by its own children, with depth.
/** @param {{ members: TeamMember[], root: string }} params @returns {(TeamMember & { depth: number })[]} */
export const getTeam = ({ members, root }) => {
  const top = members.find((m) => m.id === root);
  if (!top) return [];
  /** @type {(TeamMember & { depth: number })[]} */
  const out = [];
  addTeam({ members, m: top, depth: 0, seen: new Set(), out });
  return out;
};

// Every team root, in input order (a member whose lead is not live, or in a loop, is a root).
/** @param {{ members: TeamMember[] }} params @returns {TeamMember[]} */
export const getRoots = ({ members }) => members.filter((m) => getRootOf({ members, id: m.id }) === m.id);

// Every team: { root, members } in input order of the roots.
/** @param {{ members: TeamMember[] }} params */
export const getTeams = ({ members }) => getRoots({ members }).map((root) => ({ root: root.id, members: getTeam({ members, root: root.id }) }));

// A lead: it has live children, or carries omnia.role=lead.
/** @param {{ members: TeamMember[], id: string }} params */
export const isLead = ({ members, id }) => members.some((m) => m.lead === id) || Boolean(members.find((m) => m.id === id)?.isLeadRole);

// The next child number under a lead: 1, 2, 3..., never reused. The lead's omnia.children label
// counts what omnia-child started; a child's own omnia.n covers children started before the label.
/** @param {{ members: TeamMember[], lead: string, leadLabels?: Record<string, string> | null }} params */
export const getNextN = ({ members, lead, leadLabels = null }) => {
  const counted = Number(leadLabels?.[CHILDREN_LABEL]);
  const highest = getChildren({ members, id: lead }).reduce((max, m) => Math.max(max, m.n ?? 0), 0);
  return Math.max(Number.isInteger(counted) ? counted : 0, highest) + 1;
};
