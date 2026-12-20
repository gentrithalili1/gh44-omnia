// Pure, so tests/ can load it.
// Drag and drop (slice 2.9, 03 §4.5, F48; desk.js dropFor, reparent, fileInto and the drag
// handlers): what a drop of an agent row does on each target, or why it can't, in the comp's words;
// the labels a move writes and the labels its Undo writes back; demo mode's labels; the list's edge
// scroll and where the hint sits. parts/sidebar.js and parts/tabrow.js track the pointer, io/drop.js
// runs the move.
import { getLeadMove, LEAD_LABEL } from "../lib/agents/leads.js";
import { SHARED_KEYS } from "../lib/agents/stores.js";
import { getNextN, N_LABEL, CHILDREN_LABEL } from "./team.js";
import { getView, getMembership } from "./views.js";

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
};

/**
 * Where a drag is over (parts/sidebar.js getRowTarget, the tab row):
 * @typedef {{ kind: "agent", id: string } | { kind: "space", space: string } | { kind: "section", viewId: string, sectionId: string }
 *   | { kind: "newView" } | { kind: "tabrow" }} DropTarget
 * What a release there runs (io/drop.js runDrop):
 * @typedef {{ kind: "reparent", id: string, to: string } | { kind: "fileInto", id: string, viewId: string, sectionId: string }
 *   | { kind: "openTab", id: string } | { kind: "newView", id: string }} DropAction
 * @typedef {{ isOk: boolean, hint: string, action: DropAction | null }} Drop
 * @typedef {{ id: string, name: string, lead: string | null, root: string, space: string | null, labels?: Record<string, string> }} DropMember
 */

/** @param {string} hint @returns {Drop} */
const refuse = (hint) => ({ isOk: false, hint, action: null });
/** @param {string} hint @param {DropAction} action @returns {Drop} */
const allow = (hint, action) => ({ isOk: true, hint, action });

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
 * What a drop of agent `drag.id` on `target` does: the move with its hint, a refusal in words, or
 * null where nothing happens (no agent, the row itself, a section of no view). Round 7 item 4:
 * gh44-omnia's rules (gh44-agents/drop.js). An agent never leaves its space; a sub agent stays
 * under its lead; a top agent goes under any agent of its space, never under its own team.
 * views: the custom views (model/views.js); tabs: Desk's tabs, for the tab row's words.
 * @param {{ drag: { id: string }, target: DropTarget | null, members: DropMember[], views?: import("./views.js").DeskView[],
 *   tabs?: { kind: string, root?: string | null }[] }} params
 * @returns {Drop | null}
 */
export const getDeskDrop = ({ drag, target, members, views = [], tabs = [] }) => {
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
      if (stays) return stays;
      if (isRemote(a.id) || isRemote(to.id)) return refuse(DROP_COPY.remote);
      if (isInTeam({ members, lead: a.id, id: to.id })) return refuse(DROP_COPY.cycle);
      return allow(DROP_COPY.moveUnder(to.name), { kind: "reparent", id: a.id, to: to.id });
    }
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
    case "tabrow": {
      const isOpen = tabs.some((t) => t.kind === "team" && t.root === root.id);
      return allow(isOpen ? DROP_COPY.showTab : DROP_COPY.openTab(root.name), { kind: "openTab", id: a.id });
    }
    default:
      throw new Error(`unknown drop target ${JSON.stringify(target)}`);
  }
};

// The section an empty section's hint row belongs to ("Drag agents here."): its key is empty-sc-<id>.
const EMPTY_SECTION_PREFIX = "empty-sc-";
// Space groups that take a drop: Agents By space (as-) and Merged (sp-); the Terminals groups (tm-) don't.
const SPACE_GROUP_PREFIXES = ["as-", "sp-"];
const OTHER_SPACE = "elsewhere";

/**
 * The drop target a sidebar row is (desk.js data-open, data-drop-space, data-drop-section): an
 * agent row, a space row or space group head, a section head or its empty hint; else null.
 * lens: the shown view, for an empty section's hint.
 * @param {{ row: import("./sidebar.js").SidebarRow, lens: string }} params
 * @returns {DropTarget | null}
 */
export const getRowTarget = ({ row, lens }) => {
  switch (row.kind) {
    case "agent":
      return { kind: "agent", id: row.id };
    case "space":
      return { kind: "space", space: row.space };
    case "group":
      return row.space !== OTHER_SPACE && SPACE_GROUP_PREFIXES.some((p) => row.key.startsWith(p)) ? { kind: "space", space: row.space } : null;
    case "viewSection":
      return { kind: "section", viewId: row.viewId, sectionId: row.sectionId };
    // Slice 2.10 (desk.js data-drop-newview): the Agents header, Sections only, makes a view.
    case "section":
      return row.hasViewMenu ? { kind: "newView" } : null;
    case "empty":
      return row.key.startsWith(EMPTY_SECTION_PREFIX) ? { kind: "section", viewId: lens, sectionId: row.key.slice(EMPTY_SECTION_PREFIX.length) } : null;
    default:
      return null;
  }
};

// A folded row a drop moves into opens after EXPAND_MS: a lead's twisty, a group or a section.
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

// ── Demo mode: moves land in omnia.desk.dropDemo as labels, never in hc (06 change 30) ──

/** @typedef {{ labels: LabelSet }} DropDemo */

/** @param {unknown} demo @returns {DropDemo} */
export const readDropDemo = (demo) => {
  const labels = /** @type {any} */ (demo)?.labels;
  return { labels: labels && typeof labels === "object" ? labels : {} };
};

// What a move writes, on top of what demo mode wrote before.
/** @param {{ demo: unknown, labels: LabelSet }} params @returns {DropDemo} */
export const addDropDemo = ({ demo, labels }) => {
  const before = readDropDemo(demo).labels;
  const next = { ...before };
  for (const [address, set] of Object.entries(labels)) next[address] = { ...(before[address] ?? {}), ...set };
  return { labels: next };
};

// The demo world with demo mode's labels on its terminals: "" takes a label off, as hc does.
/** @template {{ terminals: LabelTerminal[] }} T @param {{ input: T, demo: unknown }} params @returns {T} */
export const withDemoDrop = ({ input, demo }) => {
  const labels = readDropDemo(demo).labels;
  if (Object.keys(labels).length === 0) return input;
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
  return { ...input, terminals };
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
