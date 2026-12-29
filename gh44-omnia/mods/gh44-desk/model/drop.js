// Pure, so tests/ can load it.
// Drag and drop (slice 2.9, 03 §4.5, F48; desk.js dropFor, reparent, fileInto and the drag
// handlers): what a drop of an agent row does on each target, or why it can't, in the comp's words;
// the labels a move writes and the labels its Undo writes back; demo mode's labels; the list's edge
// scroll and where the hint sits. parts/sidebar.js and parts/tabrow.js track the pointer, io/drop.js
// runs the move.
import { getLeadMove, LEAD_LABEL } from "../lib/agents/leads.js";
import { SHARED_KEYS } from "../lib/agents/stores.js";
import { getRankDrop, sortByRank } from "../lib/agents/ranks.js";
import { getNextN, getChildren, N_LABEL, CHILDREN_LABEL } from "./team.js";
import { getView, getMembership, VIEW_COPY } from "./views.js";
import { isCheckoutSpace } from "./sidebar.js";
import { getSlotDrop, LEAD_TOP_EDGE } from "./spaceOrder.js";

// How far the pointer moves (px) before a press becomes a drag: less stays a click (RECIPE).
export const DRAG_THRESHOLD = 4;
// A folded lead or group a drop moves into opens after the drag rests on it this long (RECIPE).
export const EXPAND_MS = 500;
// The list scrolls while the pointer is this close to its top or bottom (px), or this far past it.
export const EDGE_ZONE = 28;
const EDGE_REACH = 48;
// One edge-scroll step (a row) this often while the pointer stays in the zone.
export const EDGE_STEP_MS = 120;
// The moved row is lit this long, then fades over SETTLE_FADE_MS (today's settle mark, A17).
export const SETTLE_LIT_MS = 500;
export const SETTLE_FADE_MS = 700;
// desk.css .dragging: the dragged row or tab at 45%.
export const DRAG_DIM = 0.45;
// desk.js: the hint sits 14px right of and below the pointer.
const HINT_OFFSET = 14;
// The hint stays this far inside the list's edges.
const HINT_EDGE = 4;
// desk.css .drag-hint: xs text (11px, about 6.2px a character), s4 each side, a 1px border.
const HINT_CHAR_W = 6.2;
const HINT_PAD_X = 18;
// The tab row takes a dragged agent (C12, 06 change 16): its drop state comes from omnia.desk.drag
// and its own window events. Set to false when spikes/c12/pointer-check.sh fails: Open in a tab
// then stays on a row's click and its menu (the plan's fallback).
export const IS_TABROW_DROP = true;

const RANK_LABEL = SHARED_KEYS.rankLabel;
const REMOTE_MARK = "/";

// Copy from comps/b/desk.js dropFor and reparent; staysUnder and cycle are gh44-agents' (drag.js),
// alreadyIn, remote and allThree are Desk's.
export const DROP_COPY = {
  /** @param {{ name: string, hasTeam: boolean }} p */
  newView: ({ name, hasTeam }) => `New view with ${name}${hasTeam ? "'s team" : ""}`,
  /** @param {string} name */
  moveUnder: (name) => `Move under ${name}`,
  topLevel: "Already top level",
  staySpace: "Agents stay in their space",
  /** @param {string} lead */
  staysUnder: (lead) => `Stays under ${lead}`,
  cycle: "Can't go under its own agent",
  /** @param {string} section */
  fileUnder: (section) => `File under ${section}`,
  /** @param {string} section */
  alreadyIn: (section) => `Already in ${section}`,
  toUnsorted: `Move to ${VIEW_COPY.unsorted}`,
  showTab: "Show its tab",
  /** @param {string} name */
  openTab: (name) => `Open ${name}'s team in a tab`,
  remote: "Moves stay on this computer",
  /** @param {{ name: string, lead: string, n: number | null }} p */
  moved: ({ name, lead, n }) => `Moved ${name} under ${lead} as ${n ? `${n} · ` : ""}${name}.`,
  // desk.js says "both"; a child moved from another lead tells three agents (F48).
  /** @param {boolean} hasFrom */
  notes: (hasFrom) => (hasFrom ? "Notes sent to all three." : "Notes sent to both."),
  /** @param {{ name: string, reason: string }} p */
  failed: ({ name, reason }) => `Could not move ${name}: ${reason}`,
  /** @param {string} who */
  unsent: (who) => `Could not tell ${who}.`,
  // Round 8 item 8: reorder, gh44-agents' and gh44-spaces' words (drop.js, groupDrag.js).
  moveHere: "Move here",
  alreadyHere: "Already here",
  spaceMachine: "Spaces stay on their machine",
  worktreeStays: "Worktrees stay under their checkout",
  termSpace: "Terminals stay in their space",
  subsectionStays: "Subsections stay in their section",
  /** @param {string} name */
  reordered: (name) => `Moved ${name}.`,
  // Several selected rows dragged together.
  /** @param {number} n */
  agents: (n) => `${n} agents`,
  /** @param {number} n */
  rows: (n) => `${n} rows`,
  /** @param {number} n */
  manyHere: (n) => `Move ${n} here`,
  /** @param {{ n: number, name: string }} p */
  manyUnder: ({ n, name }) => `Move ${n} under ${name}`,
  /** @param {{ n: number, section: string }} p */
  fileMany: ({ n, section }) => `File ${n} under ${section}`,
  /** @param {number} n */
  manyToUnsorted: (n) => `Move ${n} to ${VIEW_COPY.unsorted}`,
  /** @param {number} n */
  newViewMany: (n) => `New view with ${n} teams`,
  notTogether: "These can't move there together",
  /** @param {{ n: number, lead: string }} p */
  movedMany: ({ n, lead }) => `Moved ${n} agents under ${lead}.`,
  notesMany: "Notes sent to them and their leads.",
};

/**
 * What is dragged (round 8 item 8): an agent row (kind left out: an agent), a space (a Spaces row,
 * an Agents or Merged space group's head), a terminal row or a custom view's section head.
 * ids: every row that moves, when several selected agents and terminals are dragged (id: the one held).
 * @typedef {{ kind?: "agent" | "space" | "terminal" | "section", id: string, ids?: string[] }} DragSource
 * Where on a row the pointer is: down the row and its height (layout px). Left out: its middle.
 * @typedef {{ y: number, height: number }} RowSpot
 * Where a drag is over (parts/sidebar.js getRowTarget, the tab row). isRanked: an agent row of a
 * view a drag orders (By space, Merged).
 * @typedef {{ kind: "agent", id: string, isRanked?: boolean, spot?: RowSpot | null } | { kind: "space", space: string }
 *   | { kind: "terminal", id: string, spot?: RowSpot | null } | { kind: "section", viewId: string, sectionId: string }
 *   | { kind: "unsorted", viewId: string } | { kind: "newView" } | { kind: "tabrow" }} DropTarget
 * What a release there runs (io/drop.js runDrop). rank / termRank: the omnia.rank labels a reorder
 * sets; spaceMove: one space.move (index from 1, gh44-spaces spaceOrder.js); spaceOrder: a space's
 * teams, terminals and worktrees (Merged) or a view section's teams in a new order (space: the list; model/spaceOrder.js).
 * @typedef {{ id: string, rank: number }} RankSet
 * unfile: the team back to Unsorted (io/views.js unfileWithUndo; a rule that still claims it keeps it, with a toast).
 * ids: all that move, when several do (id: the first).
 * @typedef {{ kind: "reparent", id: string, ids?: string[], to: string } | { kind: "fileInto", id: string, ids?: string[], viewId: string, sectionId: string }
 *   | { kind: "unfile", id: string, ids?: string[], viewId: string } | { kind: "openTab", id: string } | { kind: "newView", id: string, ids?: string[] }
 *   | { kind: "rank", id: string, ids?: string[], ranks: RankSet[] } | { kind: "termRank", id: string, ids?: string[], ranks: RankSet[] } | { kind: "spaceMove", id: string, index: number }
 *   | { kind: "spaceOrder", name: string, space: string, order: string[] }
 *   | { kind: "sectionMove", id: string, viewId: string, to: number }} DropAction
 * line: a reorder shows a 2px line on that edge of the row, no ring.
 * @typedef {{ isOk: boolean, hint: string, action: DropAction | null, line?: "top" | "bottom" | null }} Drop
 * @typedef {{ id: string, name: string, lead: string | null, root: string, space: string | null, labels?: Record<string, string>, n?: number | null,
 *   rank?: number | null, isLeadRole?: boolean }} DropMember
 * Herdr's spaces in order; parent: the checkout a worktree space nests under (null: top level).
 * @typedef {{ id: string, name: string, machine: string | null, parent: string | null }} OrderedSpace
 * The terminals as the list shows them (in their space, ranked first), each with its rank.
 * @typedef {{ id: string, name: string, space: string | null, rank: number | null }} OrderedTerminal
 */

/** @param {string} hint @returns {Drop} */
const refuse = (hint) => ({ isOk: false, hint, action: null });
/** @param {string} hint @param {DropAction} action @param {"top" | "bottom" | null} [line] @returns {Drop} */
const allow = (hint, action, line = null) => (line ? { isOk: true, hint, action, line } : { isOk: true, hint, action });

// The row edge a spot is nearer: top half or bottom half (a spot left out: bottom, the middle).
/** @param {RowSpot | null | undefined} spot @returns {"top" | "bottom"} */
const edgeOf = (spot) => (spot && spot.y < spot.height / 2 ? "top" : "bottom");

// The rank drop of `id` before (top) or after (bottom) row `to` among rows (as shown, ranked first).
/** @param {{ rows: { id: string, rank: number | null }[], id: string, to: string, edge: "top" | "bottom", kind: "rank" | "termRank" }} params @returns {Drop} */
const rankDrop = ({ rows, id, to, edge, kind }) => {
  const at = rows.findIndex((r) => r.id === to);
  const drop = getRankDrop({ rows, id, slot: edge === "top" ? at : at + 1 });
  return drop.status === "move" ? allow(DROP_COPY.moveHere, { kind, id, ranks: drop.ranks }, edge) : refuse(DROP_COPY.alreadyHere);
};

// The rank drop of several rows: they land side by side, in their order. The first takes the slot
// and each next one goes after it; only the ranks that end up different are written.
/** @param {{ rows: { id: string, rank: number | null }[], ids: string[], to: string, edge: "top" | "bottom", kind: "rank" | "termRank" }} params @returns {Drop} */
const rankManyDrop = ({ rows, ids, to, edge, kind }) => {
  let now = rows;
  ids.forEach((id, i) => {
    const after = i === 0 ? to : ids[i - 1];
    const at = now.findIndex((r) => r.id === after);
    const drop = getRankDrop({ rows: now, id, slot: i === 0 && edge === "top" ? at : at + 1 });
    if (drop.status !== "move") return;
    const ranks = new Map(drop.ranks.map((r) => [r.id, r.rank]));
    now = sortByRank({ items: now.map((r) => ({ id: r.id, rank: ranks.get(r.id) ?? r.rank })), rankOf: (r) => r.rank });
  });
  if (now.every((r, i) => r.id === rows[i].id)) return refuse(DROP_COPY.alreadyHere);
  const before = new Map(rows.map((r) => [r.id, r.rank]));
  const ranks = now.flatMap((r) => (r.rank !== null && r.rank !== before.get(r.id) ? [{ id: r.id, rank: r.rank }] : []));
  return allow(DROP_COPY.manyHere(ids.length), { kind, id: ids[0], ids, ranks }, edge);
};

// An agent's siblings as the tree shows them: a top agent among its space's top agents, a sub agent
// among its lead's agents in its space (gh44-agents leads.js getSubRowSiblings).
/** @param {{ members: DropMember[], a: DropMember }} params */
const getSiblings = ({ members, a }) => {
  const rows = a.lead ? getChildren({ members: /** @type {any[]} */ (members), id: a.lead }) : members.filter((m) => !m.lead);
  return /** @type {DropMember[]} */ (rows).filter((m) => m.space === a.space).map((m) => ({ id: m.id, rank: m.rank ?? null }));
};

/** @param {string} id */
const isRemote = (id) => id.includes(REMOTE_MARK);

// Whether `id` is `lead` or anywhere under it (a loop of leads ends the walk).
/** @param {{ members: DropMember[], lead: string, id: string }} params */
const isInTeam = ({ members, lead, id }) => {
  const byId = new Map(members.map((m) => [m.id, m]));
  /** @type {Set<string>} */
  const seen = new Set();
  for (let at = /** @type {string | null} */ (id); at && !seen.has(at); at = byId.get(at)?.lead ?? null) {
    if (at === lead) return true;
    seen.add(at);
  }
  return false;
};

/**
 * What a press on `source` drags: every selected agent and terminal when it is one of several, top
 * to bottom as the list shows them, else itself. A sub agent whose lead is selected too goes with
 * its lead, so holding it holds the lead.
 * @param {{ source: { id: string, kind: "agent" | "space" | "terminal" | "section" }, selIds: string[], rows: import("./sidebar.js").SidebarRow[],
 *   members: { id: string, lead: string | null }[] }} params
 * @returns {{ id: string, kind: "agent" | "space" | "terminal" | "section", ids: string[] }}
 */
export const getDragSource = ({ source, selIds, rows, members }) => {
  const isSelectable = source.kind === "agent" || source.kind === "terminal";
  if (!isSelectable || selIds.length < 2 || !selIds.includes(source.id)) return { ...source, ids: [source.id] };
  const leadOf = new Map(members.map((m) => [m.id, m.lead]));
  const picked = new Set(selIds);
  // The highest selected agent above `id`, or itself.
  const topOf = (/** @type {string} */ id) => {
    let top = id;
    /** @type {Set<string>} */
    const seen = new Set();
    for (let at = /** @type {string | null} */ (id); at && !seen.has(at); at = leadOf.get(at) ?? null) {
      if (picked.has(at)) top = at;
      seen.add(at);
    }
    return top;
  };
  const shown = rows.flatMap((r) => ((r.kind === "agent" || r.kind === "terminal") && picked.has(r.id) ? [r.id] : []));
  return { ...source, id: topOf(source.id), ids: [...new Set([...shown, ...selIds])].filter((id) => topOf(id) === id) };
};

// A refusal that only says the row is there already: the others dragged with it may still move.
/** @param {Drop} drop */
const isThere = (drop) => !drop.isOk && (drop.hint === DROP_COPY.alreadyHere || drop.hint.startsWith(DROP_COPY.alreadyIn("")));

/**
 * What a drop of several rows on `target` does: each follows getDeskDrop's rules, and they move
 * together or not at all, so one that can't go there refuses the drop in its own words. Those that
 * are there already stay.
 * @param {Parameters<typeof getDeskDrop>[0] & { ids: string[] }} params @returns {Drop | null}
 */
const getManyDrop = ({ ids, drag, target, ...rules }) => {
  const { members, views = [], terminals = [] } = rules;
  if (!target || ("id" in target && ids.includes(target.id))) return null;
  const known = new Set((drag.kind === "terminal" ? terminals : members).map((x) => x.id));
  if (ids.some((id) => !known.has(id))) return refuse(DROP_COPY.notTogether);
  const drops = ids.map((id) => getDeskDrop({ ...rules, drag: { kind: drag.kind, id }, target }));
  const refused = drops.find((d) => d && !d.isOk && !isThere(d));
  if (refused) return refused;
  if (drops.some((d) => d === null)) return null;
  const moves = /** @type {(Drop & { action: DropAction })[]} */ (drops.filter((d) => d?.isOk && d.action));
  if (moves.length === 0) return drops[0];
  const { action, line } = moves[0];
  if (moves.some((m) => m.action.kind !== action.kind)) return refuse(DROP_COPY.notTogether);
  if (action.kind === "rank" || action.kind === "termRank") {
    const a = members.find((m) => m.id === ids[0]);
    const space = terminals.find((t) => t.id === ids[0])?.space;
    const rows = a ? getSiblings({ members, a }) : terminals.filter((t) => t.space === space);
    return rankManyDrop({ rows, ids, to: /** @type {{ id: string }} */ (target).id, edge: line ?? "bottom", kind: action.kind });
  }
  if (moves.length === 1) return moves[0];
  const moved = moves.map((m) => /** @type {{ id: string }} */ (m.action).id);
  const n = moved.length;
  switch (action.kind) {
    case "reparent":
      return allow(DROP_COPY.manyUnder({ n, name: members.find((m) => m.id === action.to)?.name ?? action.to }), { ...action, ids: moved });
    case "fileInto": {
      const section = getView({ views, id: action.viewId })?.sections.find((s) => s.id === action.sectionId);
      return allow(DROP_COPY.fileMany({ n, section: section?.name ?? "" }), { ...action, ids: moved });
    }
    case "unfile":
      return allow(DROP_COPY.manyToUnsorted(n), { ...action, ids: moved });
    // Sub agents stand for their team, so several of one team are one.
    case "newView": {
      const teams = new Set(members.filter((m) => moved.includes(m.id)).map((m) => m.root)).size;
      return teams === 1 ? moves[0] : allow(DROP_COPY.newViewMany(teams), { ...action, ids: moved });
    }
    default:
      throw new Error(`no drop of several rows for ${JSON.stringify(action)}`);
  }
};

/**
 * What a drop of agent `drag.id` on `target` does: the move with its hint, a refusal in words, or
 * null where nothing happens (no agent, the row itself, a section of no view). Round 7 item 4:
 * gh44-omnia's rules (gh44-agents/drop.js). An agent never leaves its space; a sub agent stays
 * under its lead; a top agent goes under any agent of its space, never under its own team.
 * views: the custom views (model/views.js); tabs: Desk's tabs, for the tab row's words. A terminal
 * drag reads terminals (getTerminalDrop); a space's is getSpaceRowDrop. claims: Unsorted's
 * view's claims (root → section, model/views.js getViewClaims), so a team already there says so.
 * drag.ids: several selected rows move together (getManyDrop).
 * @param {{ drag: DragSource, target: DropTarget | null, members: DropMember[], views?: import("./views.js").DeskView[],
 *   tabs?: { kind: string, root?: string | null }[], terminals?: OrderedTerminal[], claims?: Record<string, string> | null }} params
 * @returns {Drop | null}
 */
export const getDeskDrop = ({ drag, target, members, views = [], tabs = [], terminals = [], claims = null }) => {
  if (drag.ids && drag.ids.length > 1) return getManyDrop({ ids: drag.ids, drag, target, members, views, tabs, terminals, claims });
  if (drag.kind === "terminal") return getTerminalDrop({ terminals, from: drag.id, target });
  const byId = new Map(members.map((m) => [m.id, m]));
  const a = byId.get(drag.id);
  if (!a || !target) return null;
  const root = byId.get(a.root) ?? a;
  const hasTeam = (/** @type {string} */ id) => members.some((m) => m.lead === id);
  // A sub agent moves only with its lead (gh44-agents getStaysUnderHint).
  const stays = a.lead ? refuse(DROP_COPY.staysUnder(byId.get(a.lead)?.name ?? a.lead)) : null;
  switch (target.kind) {
    case "newView":
      return allow(DROP_COPY.newView({ name: root.name, hasTeam: hasTeam(root.id) }), { kind: "newView", id: a.id });
    case "agent": {
      const to = byId.get(target.id);
      if (!to || to.id === a.id) return null;
      if (to.space !== a.space) return refuse(DROP_COPY.staySpace);
      // Round 8 item 8 (gh44-agents rankSlotTarget, leadTopSlotTarget): in a view a drag orders,
      // a sibling's row is a slot, its top half before it, its bottom half after; a top lead's row
      // only over its top edge, the rest of it moves under the lead.
      const isLeadRow = to.isLeadRole === true || hasTeam(to.id);
      const isTopLead = isLeadRow && !to.lead;
      const isSibling = Boolean(target.isRanked) && to.lead === a.lead;
      if (isSibling && (!isTopLead || (target.spot?.y ?? Infinity) < LEAD_TOP_EDGE)) {
        return rankDrop({ rows: getSiblings({ members, a }), id: a.id, to: to.id, edge: isTopLead ? "top" : edgeOf(target.spot), kind: "rank" });
      }
      if (stays) return stays;
      // Under a lead's row, or anywhere in its team: under the team's top lead (a lead's block is
      // one target in gh44-agents). A plain agent's row takes no one.
      const lead = isLeadRow ? to : to.lead ? byId.get(to.root) ?? null : null;
      if (!lead) return null;
      if (isRemote(a.id) || isRemote(lead.id)) return refuse(DROP_COPY.remote);
      if (isInTeam({ members, lead: a.id, id: lead.id })) return refuse(DROP_COPY.cycle);
      return allow(DROP_COPY.moveUnder(lead.name), { kind: "reparent", id: a.id, to: lead.id });
    }
    case "terminal":
      return null;
    case "space":
      if (target.space !== a.space) return refuse(DROP_COPY.staySpace);
      return stays ?? refuse(DROP_COPY.topLevel);
    case "section": {
      if (stays) return stays;
      const view = getView({ views, id: target.viewId });
      const section = view?.sections.find((s) => s.id === target.sectionId) ?? null;
      if (!view || !section) return null;
      if (getMembership({ members, viewId: view.id })[a.id] === section.id) return refuse(DROP_COPY.alreadyIn(section.name));
      return allow(DROP_COPY.fileUnder(section.name), { kind: "fileInto", id: a.id, viewId: view.id, sectionId: section.id });
    }
    // A team back to Unsorted: its section label goes. One a rule still claims stays, which the
    // release says in a toast (io/views.js unfileWithUndo).
    case "unsorted": {
      if (stays) return stays;
      const view = getView({ views, id: target.viewId });
      if (!view) return null;
      const isFiled = Boolean(getMembership({ members, viewId: view.id })[root.id]) || Boolean(claims?.[root.id]);
      if (claims && !isFiled) return refuse(DROP_COPY.alreadyIn(VIEW_COPY.unsorted));
      return allow(DROP_COPY.toUnsorted, { kind: "unfile", id: a.id, viewId: view.id });
    }
    case "tabrow": {
      const isOpen = tabs.some((t) => t.kind === "team" && t.root === root.id);
      return allow(isOpen ? DROP_COPY.showTab : DROP_COPY.openTab(root.name), { kind: "openTab", id: a.id });
    }
    default:
      throw new Error(`unknown drop target ${JSON.stringify(target)}`);
  }
};

// A terminal dragged onto a terminal's row (gh44-running groupTerminals.js getTerminalDrop): its
// space's terminals reorder by rank, its top half before the row, its bottom half after; it never
// leaves its space. Anything but a terminal's row takes no terminal.
/** @param {{ terminals: OrderedTerminal[], from: string, target: DropTarget | null }} params @returns {Drop | null} */
export const getTerminalDrop = ({ terminals, from, target }) => {
  if (target?.kind !== "terminal") return null;
  const source = terminals.find((t) => t.id === from);
  const dest = terminals.find((t) => t.id === target.id);
  if (!source || !dest || source.id === dest.id) return null;
  if (source.space !== dest.space) return refuse(DROP_COPY.termSpace);
  return rankDrop({ rows: terminals.filter((t) => t.space === source.space), id: from, to: dest.id, edge: edgeOf(target.spot), kind: "termRank" });
};

// The row a drag's source is in Merged or a custom view, by its key.
const ORDER_KEY_PREFIX = { agent: "ag-", terminal: "term-", space: "sp-", section: "sc-" };

/**
 * A drag inside one list: Merged's space (teams, terminals and worktrees, whatever their kinds), or
 * a custom view's section (its teams).
 * null: not a place in that list, so getDeskDrop decides.
 * @param {{ rows: import("./sidebar.js").SidebarRow[], drag: DragSource, over: string, spot?: RowSpot | null, members: DropMember[] }} params
 * @returns {{ drop: Drop, overKey: string, lineKey: string } | null}
 */
export const getOrderDrop = ({ rows, drag, over, spot = null, members }) => {
  const source = `${ORDER_KEY_PREFIX[drag.kind ?? "agent"]}${drag.id}`;
  // A lead of another space takes no agent (a view's section mixes spaces): all of it is beside it.
  const own = members.find((m) => m.id === drag.id)?.space;
  const leads = new Set(members.filter((m) => m.space === own && (m.isLeadRole || members.some((x) => x.lead === m.id))).map((m) => `${ORDER_KEY_PREFIX.agent}${m.id}`));
  const ids = drag.ids ?? [drag.id];
  const isAgent = (/** @type {string} */ id) => members.some((m) => m.id === id);
  // Several selected rows may be agents and terminals: this list takes both.
  const moved = ids.length > 1 ? ids.map((id) => `${isAgent(id) ? ORDER_KEY_PREFIX.agent : ORDER_KEY_PREFIX.terminal}${id}`) : [source];
  const at = getSlotDrop({ rows, source, moved, over, spot, leads });
  if (!at) return null;
  const row = /** @type {any} */ (rows.find((r) => r.key === source));
  const many = ids.every(isAgent) ? DROP_COPY.agents(ids.length) : DROP_COPY.rows(ids.length);
  const name = ids.length > 1 ? many : members.find((m) => m.id === drag.id)?.name ?? row.name;
  const drop = at.order ? allow(ids.length > 1 ? DROP_COPY.manyHere(ids.length) : DROP_COPY.moveHere, { kind: "spaceOrder", name, space: at.space, order: at.order }, at.edge) : refuse(DROP_COPY.alreadyHere);
  return { drop, overKey: at.overKey, lineKey: at.lineKey };
};

/**
 * A custom view's section dragged over a row of the view: before or after the section beside it that
 * holds that row, with what is in it. It keeps its parent (Edit view nests). to: its new index among
 * its siblings (model/views.js nestSection). null: no place there (its own rows, Unsorted, a quick view).
 * @param {{ rows: import("./sidebar.js").SidebarRow[], view: import("./views.js").DeskView | null, id: string, over: string, spot?: RowSpot | null }} params
 * @returns {{ drop: Drop, overKey: string, lineKey: string } | null}
 */
export const getSectionDrop = ({ rows, view, id, over, spot = null }) => {
  const dragged = view?.sections.find((s) => s.id === id);
  const at = rows.findIndex((r) => r.key === over);
  if (!view || view.temp || !dragged || at < 0) return null;
  const depthOf = (/** @type {number} */ i) => /** @type {{ depth?: number }} */ (rows[i] ?? {}).depth ?? -1;
  const endOf = (/** @type {number} */ i) => {
    let end = i;
    while (depthOf(end + 1) > depthOf(i)) end += 1;
    return end;
  };
  const inner = rows.findLastIndex((r, i) => i <= at && r.kind === "viewSection" && endOf(i) >= at);
  if (inner < 0) return null;
  const byId = new Map(view.sections.map((s) => [s.id, s]));
  let target = byId.get(/** @type {{ sectionId: string }} */ (/** @type {unknown} */ (rows[inner])).sectionId);
  while (target && target.id !== id && target.parentId !== dragged.parentId) target = target.parentId ? byId.get(target.parentId) : undefined;
  if (!target) return { drop: refuse(DROP_COPY.subsectionStays), overKey: over, lineKey: over };
  if (target.id === id) return null;
  const targetId = target.id;
  const head = rows.findIndex((r) => r.kind === "viewSection" && r.sectionId === targetId);
  const isBefore = head === at && edgeOf(spot) === "top";
  const siblings = view.sections.filter((s) => s.parentId === dragged.parentId);
  const to = siblings.filter((s) => s.id !== id).findIndex((s) => s.id === targetId) + (isBefore ? 0 : 1);
  const drop = to === siblings.indexOf(dragged)
    ? refuse(DROP_COPY.alreadyHere)
    : allow(DROP_COPY.moveHere, { kind: "sectionMove", id, viewId: view.id, to }, isBefore ? "top" : "bottom");
  return { drop, overKey: rows[head].key, lineKey: rows[isBefore ? head : endOf(head)].key };
};

/**
 * A space dragged over a row of the tree: before the space there (the top half of its head), or
 * after it with all it holds (anywhere else in its block), as an agent beside a lead's block. It
 * stays on its machine and its level: a checkout among checkouts (over a worktree's rows, beside
 * that worktree's checkout), a worktree among its checkout's worktrees.
 * spaces: the spaces the tree shows, stand-ins for a missing checkout too; ids: Herdr's own order,
 * which space.move's index counts in. null: no place there (its own rows, a row of no space).
 * @param {{ rows: import("./sidebar.js").SidebarRow[], spaces: OrderedSpace[], ids: string[], id: string, over: string, spot?: RowSpot | null }} params
 * @returns {{ drop: Drop, overKey: string, lineKey: string } | null}
 */
export const getSpaceRowDrop = ({ rows, spaces, ids, id, over, spot = null }) => {
  const at = rows.findIndex((r) => r.key === over);
  const source = spaces.find((s) => s.id === id);
  if (at < 0 || !source || !ids.includes(id)) return null;
  const isHead = (/** @type {import("./sidebar.js").SidebarRow} */ r) => r.kind === "space" || isSpaceGroup(r);
  // In Spaces a worktree's row sits at its space's own depth.
  const isUnder = (/** @type {number} */ i, /** @type {number} */ head) => {
    const row = rows[i];
    if (!row) return false;
    return rows[head].kind === "space" ? row.kind === "worktree" : row.depth > rows[head].depth;
  };
  const endOf = (/** @type {number} */ head) => {
    let end = head;
    while (isUnder(end + 1, head)) end += 1;
    return end;
  };
  const holds = (/** @type {number} */ i) => i >= 0 && i <= at && isHead(rows[i]) && endOf(i) >= at;
  const spaceOf = (/** @type {number} */ i) => spaces.find((s) => s.id === /** @type {{ space: string }} */ (/** @type {unknown} */ (rows[i])).space);
  // The innermost space around the row, or its checkout when a checkout is dragged.
  const heads = rows.flatMap((_, i) => (holds(i) ? [i] : [])).reverse();
  if (heads.some((i) => spaceOf(i)?.id === id)) return null;
  const head = heads.find((i) => spaceOf(i)?.parent === source.parent) ?? heads[0];
  const dest = head === undefined ? undefined : spaceOf(head);
  if (head === undefined || !dest) return null;
  const refused = (/** @type {string} */ hint) => ({ drop: refuse(hint), overKey: rows[head].key, lineKey: rows[head].key });
  if (source.machine !== dest.machine) return refused(DROP_COPY.spaceMachine);
  if (source.parent !== dest.parent) return refused(DROP_COPY.worktreeStays);
  const isBefore = head === at && edgeOf(spot) === "top";
  const siblings = spaces.filter((s) => s.machine === source.machine && s.parent === source.parent);
  const others = siblings.filter((s) => s.id !== id);
  const to = others.indexOf(dest) + (isBefore ? 0 : 1);
  if (to === siblings.indexOf(source)) return refused(DROP_COPY.alreadyHere);
  // A stand-in is where its first worktree is, so a space's place is its block's first one in Herdr.
  const rest = ids.filter((x) => x !== id);
  const blockOf = (/** @type {OrderedSpace} */ s) => rest.flatMap((x, i) => (x === s.id || spaces.some((k) => k.id === x && k.parent === s.id) ? [i] : []));
  const next = others[to];
  const own = next ? rest.indexOf(next.id) : -1;
  const slot = next ? (own >= 0 ? own : blockOf(next)[0]) : (blockOf(dest).at(-1) ?? rest.length - 1) + 1;
  return {
    drop: allow(DROP_COPY.moveHere, { kind: "spaceMove", id, index: slot + 1 }, isBefore ? "top" : "bottom"),
    overKey: rows[head].key, lineKey: rows[isBefore ? head : endOf(head)].key,
  };
};

// Each space's place for a drag: Herdr's order, with the checkout each worktree space nests under
// (model/sidebar.js getSpaceParents).
/** @param {{ spaces: { id: string, name: string, machine: string | null }[], parents: Record<string, string> }} params @returns {OrderedSpace[]} */
export const getOrderedSpaces = ({ spaces, parents }) => spaces.map((s) => ({ id: s.id, name: s.name, machine: s.machine ?? null, parent: parents[s.id] ?? null }));

// The section an empty section's hint row belongs to ("Drag agents here."): its key is empty-sc-<id>.
const EMPTY_SECTION_PREFIX = "empty-sc-";
// Space groups that take a drop: Agents By space (as-) and Merged (sp-); the Terminals groups (tm-) don't.
const SPACE_GROUP_PREFIXES = ["as-", "sp-"];
const OTHER_SPACE = "elsewhere";
// Agent rows of a space's tree (By space, Merged, a custom view's teams); Pinned, By status and
// search rows have their own prefixes and never reorder.
const RANKED_AGENT_PREFIX = "ag-";

/** @param {import("./sidebar.js").SidebarRow} row */
const isSpaceGroup = (row) => row.kind === "group" && row.space !== OTHER_SPACE && SPACE_GROUP_PREFIXES.some((p) => row.key.startsWith(p));

/**
 * What a press on a row drags, besides an agent row (parts/sidebar.js itemRow): a Spaces row or a
 * space group's head drags its space (gh44-spaces, gh44-agents), a terminal row its terminal
 * (gh44-running), a custom view's section head its section. null: the row does not drag.
 * @param {import("./sidebar.js").SidebarRow} row @returns {DragSource | null}
 */
export const getRowSource = (row) => {
  if (row.kind === "viewSection") return { kind: "section", id: row.sectionId };
  if (row.kind !== "space" && !isSpaceGroup(row)) return row.kind === "terminal" ? { kind: "terminal", id: row.id } : null;
  const { space } = /** @type {{ space: string }} */ (row);
  // A main checkout's stand-in is no Herdr space: nothing to move.
  return isCheckoutSpace(space) ? null : { kind: "space", id: space };
};

/**
 * The drop target a sidebar row is (desk.js data-open, data-drop-space, data-drop-section): an
 * agent row, a space row or space group head, a section head or its empty hint; else null.
 * lens: the shown view, for an empty section's hint. isRanked: the tree's agent rows reorder (By
 * space, Merged); spot: where on the row the pointer is. Round 8 item 8: a terminal row too.
 * @param {{ row: import("./sidebar.js").SidebarRow, lens: string, isRanked?: boolean, spot?: RowSpot | null }} params
 * @returns {DropTarget | null}
 */
export const getRowTarget = ({ row, lens, isRanked = false, spot = null }) => {
  switch (row.kind) {
    case "agent":
      return { kind: "agent", id: row.id, isRanked: isRanked && row.key.startsWith(RANKED_AGENT_PREFIX), spot };
    case "terminal":
      return { kind: "terminal", id: row.id, spot };
    case "space":
      return { kind: "space", space: row.space };
    case "group":
      return isSpaceGroup(row) ? { kind: "space", space: row.space } : null;
    case "viewSection":
      return { kind: "section", viewId: row.viewId, sectionId: row.sectionId };
    // A custom view's Unsorted head (By status's and Pinned's heads take no drop).
    case "stateGroup":
      return row.viewId ? { kind: "unsorted", viewId: row.viewId } : null;
    // Slice 2.10 (desk.js data-drop-newview): the Agents header, Sections only, makes a view.
    case "section":
      return row.hasViewMenu ? { kind: "newView" } : null;
    case "empty":
      return row.key.startsWith(EMPTY_SECTION_PREFIX) ? { kind: "section", viewId: lens, sectionId: row.key.slice(EMPTY_SECTION_PREFIX.length) } : null;
    default:
      return null;
  }
};

// A folded row a drop moves into opens after EXPAND_MS: a lead's team, a group or a section.
/** @param {import("./sidebar.js").SidebarRow} row @returns {string | null} */
export const getExpandKey = (row) => {
  switch (row.kind) {
    case "agent":
      return row.hasTwisty && !row.isOpen ? row.foldKey : null;
    case "group":
    case "viewSection":
    case "space":
      return row.foldKey && !row.isOpen ? row.foldKey : null;
    default:
      return null;
  }
};

/**
 * @typedef {{ address: string, parent?: string | null, labels?: Record<string, string> | null }} LabelTerminal
 * Labels per terminal: { address: { label: value } }, an empty value takes the label off.
 * @typedef {Record<string, Record<string, string>>} LabelSet
 * @typedef {{ status: "move", from: string | null, n: number | null, labels: LabelSet, undo: LabelSet } | { status: "same" | "cycle" | "remote" | "unknown" }} LeadMovePlan
 */

/** @param {Record<string, string> | null | undefined} labels @param {string[]} keys */
const pick = (labels, keys) => Object.fromEntries(keys.map((k) => [k, labels?.[k] ?? ""]));

/**
 * The labels that move an agent under `to` (desk.js reparent) or out of its lead (to null, detach),
 * and the labels its Undo writes back. Under a lead it takes the lead's next number (omnia.n,
 * never reused: the lead's omnia.children counts it) and loses an old rank (gh44-agents' order);
 * out of a team it loses its number. hc sets a parent only at start, so the lead is the
 * omnia.lead label (lib/agents/leads.js getLeadMove).
 * @param {{ terminals: LabelTerminal[], members: { id: string, lead: string | null, n: number | null }[], agent: string, to: string | null }} params
 * @returns {LeadMovePlan}
 */
export const getLeadMovePlan = ({ terminals, members, agent, to }) => {
  const move = getLeadMove({ terminals: terminals.map((t) => ({ ...t, parent: t.parent ?? null, labels: t.labels ?? {} })), agent, to });
  if (move.status !== "move") return { status: move.status };
  const byAddress = new Map(terminals.map((t) => [t.address, t]));
  const own = byAddress.get(agent)?.labels ?? {};
  const value = move.label.slice(LEAD_LABEL.length + 1);
  const n = to ? getNextN({ members: /** @type {any} */ (members), lead: to, leadLabels: byAddress.get(to)?.labels ?? null }) : null;
  /** @type {LabelSet} */
  const labels = { [agent]: { [LEAD_LABEL]: value, [N_LABEL]: n ? String(n) : "", [RANK_LABEL]: "" } };
  /** @type {LabelSet} */
  const undo = { [agent]: pick(own, [LEAD_LABEL, N_LABEL, RANK_LABEL]) };
  if (to && n) {
    labels[to] = { [CHILDREN_LABEL]: String(n) };
    undo[to] = pick(byAddress.get(to)?.labels, [CHILDREN_LABEL]);
  }
  return { status: "move", from: move.from, n, labels, undo };
};

/**
 * The moves of several agents under `to`, one after the other: each plan sees the labels of those
 * before it, so each gets a number of its own. An agent that can't move is left out.
 * @typedef {{ agent: string, from: string | null, n: number | null, labels: LabelSet, undo: LabelSet }} LeadMoveStep
 * @param {{ terminals: LabelTerminal[], members: { id: string, lead: string | null, n: number | null }[], agents: string[], to: string }} params
 * @returns {LeadMoveStep[]}
 */
export const getLeadMoveSteps = ({ terminals, members, agents, to }) => {
  let input = { terminals };
  return agents.flatMap((agent) => {
    const plan = getLeadMovePlan({ terminals: input.terminals, members, agent, to });
    if (plan.status !== "move") return [];
    input = withDemoDrop({ input, demo: { labels: plan.labels } });
    return [{ agent, from: plan.from, n: plan.n, labels: plan.labels, undo: plan.undo }];
  });
};

// The labels that take several moves back: for a label more than one of them wrote (the lead's
// count), the value from before the first.
/** @param {LeadMoveStep[]} steps @returns {LabelSet} */
export const getStepsUndo = (steps) => {
  /** @type {LabelSet} */
  const undo = {};
  for (const step of steps) for (const [id, set] of Object.entries(step.undo)) undo[id] = { ...set, ...undo[id] };
  return undo;
};

// ── Demo mode: moves land in omnia.desk.dropDemo as labels, never in hc (06 change 30) ──

// spaces: the space order a space drag left (round 8 item 8), null: the demo's own.
/** @typedef {{ labels: LabelSet, spaces?: string[] | null }} DropDemo */

/** @param {unknown} demo @returns {DropDemo} */
export const readDropDemo = (demo) => {
  const labels = /** @type {any} */ (demo)?.labels;
  const spaces = /** @type {any} */ (demo)?.spaces;
  return { labels: labels && typeof labels === "object" ? labels : {}, spaces: Array.isArray(spaces) ? spaces : null };
};

// What a move writes, on top of what demo mode wrote before.
/** @param {{ demo: unknown, labels: LabelSet }} params @returns {DropDemo} */
export const addDropDemo = ({ demo, labels }) => {
  const { labels: before, spaces } = readDropDemo(demo);
  const next = { ...before };
  for (const [address, set] of Object.entries(labels)) next[address] = { ...(before[address] ?? {}), ...set };
  return { labels: next, spaces };
};

// A space.move in demo mode: the space at index (from 1) of the order without it, as Herdr does.
/** @param {{ demo: unknown, ids: string[], id: string, index: number }} params @returns {DropDemo} */
export const moveDemoSpace = ({ demo, ids, id, index }) => {
  const rest = ids.filter((x) => x !== id);
  rest.splice(Math.max(0, index - 1), 0, id);
  return { ...readDropDemo(demo), spaces: rest };
};

// The demo world with demo mode's labels on its terminals ("" takes a label off, as hc does) and
// its spaces in the order a drag left (spaces it does not name keep their place after).
/** @template {{ terminals: LabelTerminal[], spaces?: { id: string }[] }} T @param {{ input: T, demo: unknown }} params @returns {T} */
export const withDemoDrop = ({ input, demo }) => {
  const { labels, spaces: order } = readDropDemo(demo);
  const at = (/** @type {string} */ id) => (order?.includes(id) ? order.indexOf(id) : Infinity);
  const spaces = order && input.spaces ? input.spaces.map((sp, i) => ({ sp, i })).sort((a, b) => at(a.sp.id) - at(b.sp.id) || a.i - b.i).map(({ sp }) => sp) : null;
  const sorted = spaces ? { ...input, spaces } : input;
  if (Object.keys(labels).length === 0) return sorted;
  const terminals = input.terminals.map((t) => {
    const set = labels[t.address];
    if (!set) return t;
    const next = { ...(t.labels ?? {}) };
    for (const [k, v] of Object.entries(set)) {
      if (v === "") delete next[k];
      else next[k] = v;
    }
    return { ...t, labels: next };
  });
  return { ...sorted, terminals };
};

// A render scene holds a drag in omnia.desk.drag (isScene) this long, so a later scene never
// inherits it.
const SCENE_HOLD_MS = 120_000;

// Whether omnia.desk.drag is a scene's held drag that still counts.
/** @param {{ scene: any, now: number }} params */
export const isSceneHeld = ({ scene, now }) => Boolean(scene?.isScene) && typeof scene.id === "string" && now - Number(scene.at ?? 0) < SCENE_HOLD_MS;

// ── Pointer ──

// Whether the pointer moved far enough from the press to start a drag (window px, zoom applied).
/** @param {{ press: { x: number, y: number }, at: { x: number, y: number }, zoom: number }} params */
export const isDragStart = ({ press, at, zoom }) => Math.hypot(at.x - press.x, at.y - press.y) >= DRAG_THRESHOLD * zoom;

// Whether a point against an element's top left is inside its box.
/** @param {{ x: number, y: number, width: number, height: number }} p */
export const isInside = ({ x, y, width, height }) => x >= 0 && y >= 0 && x <= width && y <= height;

// Whether the pointer is near enough to the list's top (-1) or bottom (1) to scroll it.
/** @param {{ y: number, height: number }} params @returns {-1 | 0 | 1} */
export const getEdgeDir = ({ y, height }) => {
  if (height <= EDGE_ZONE * 2) return 0;
  if (y >= -EDGE_REACH && y < EDGE_ZONE) return -1;
  if (y > height - EDGE_ZONE && y <= height + EDGE_REACH) return 1;
  return 0;
};

// The row to reveal for one edge-scroll step: the first one cut off below the view, or the last
// one cut off above it (GPUI scrolls a plain list only to a child). null at the end.
/** @param {{ heights: number[], offset: number, viewport: number, dir: -1 | 1 }} params @returns {number | null} */
export const getEdgeStep = ({ heights, offset, viewport, dir }) => {
  let top = 0;
  const spans = heights.map((h) => {
    const span = { top, bottom: top + h };
    top += h;
    return span;
  });
  if (dir === 1) {
    const i = spans.findIndex((s) => s.bottom > offset + viewport + 1);
    return i === -1 ? null : i;
  }
  const above = spans.map((s, i) => (s.top < offset - 1 ? i : -1)).filter((i) => i !== -1);
  return above.length > 0 ? above[above.length - 1] : null;
};

// The hint's box near the pointer (desk.js: 14px right and down), kept inside the list: it slides
// left as far as it must to end inside the right edge.
/** @param {{ x: number, y: number, width: number, text: string }} params @returns {{ left: number, top: number, width: number }} */
export const getHintSpot = ({ x, y, width, text }) => {
  const w = Math.min(Math.ceil(text.length * HINT_CHAR_W + HINT_PAD_X), Math.max(0, width - HINT_EDGE * 2));
  const left = Math.max(HINT_EDGE, Math.min(x + HINT_OFFSET, width - HINT_EDGE - w));
  return { left, top: y + HINT_OFFSET, width: w };
};

// Where a dragged tab lands (desk.js drop on a tab): before the tab it was dropped on, counted
// without the dragged one (model/tabs.js reorderTab's index). null when nothing moves.
/** @param {{ tabs: { id: string }[], id: string, before: string }} params @returns {number | null} */
export const getTabDropIndex = ({ tabs, id, before }) => {
  if (id === before || !tabs.some((t) => t.id === id)) return null;
  const rest = tabs.filter((t) => t.id !== id);
  const at = rest.findIndex((t) => t.id === before);
  if (at < 0) return null;
  return tabs.findIndex((t) => t.id === id) === at ? null : at;
};
