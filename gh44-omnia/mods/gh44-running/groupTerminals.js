// The Terminals list's groups for the picked view (shared("terminals.layout")), in the agents list's
// shape (gh44-agents/groupAgents.js; a mod can't import another's):
// - space (default): a group per space with terminals, in Herdr's order; a worktree space nests
//   under its main checkout's.
// - status: Running, then Idle; rows name their space.
// - machine: a group per machine holding its spaces as in By space.
// In By space and By machine a drag orders a space's terminals: by the omnia.rank label (ranks.js),
// unranked ones after in Herdr's order. Pure, so tests/ can load it without Herdr.

import { getLabelRank, getRankDrop, sortByRank } from "./ranks.js";

/** @typedef {"space" | "status" | "machine"} TerminalsLayout */
/** @typedef {import("./running.js").RunningRow} RunningRow */
/** @typedef {{ id: string, name: string, machine: string | null, parent?: string | null }} GroupSpace */
/** @typedef {"space" | "status" | "machine"} TerminalGroupKind */
/** @typedef {"running" | "idle"} TerminalStatus */
/** @typedef {RunningRow & { labels?: Record<string, string> }} LabeledRow */
// labels: the row's terminal's, for its rank.
/** @typedef {{ status: "move", ranks: { id: string, rank: number }[] } | { status: "same" } | { status: "otherSpace" }} TerminalDrop */
/**
 * @typedef {{ id: string, kind: TerminalGroupKind, title: string, status: TerminalStatus | null, space: string | null, machine: string | null,
 *   rows: RunningRow[], groups: TerminalGroup[], count: number, isWorktree: boolean }} TerminalGroup
 */

export const TERMINALS_LAYOUT_STORE = "terminals.layout";
/** @type {{ id: TerminalsLayout, label: string }[]} */
const TERMINALS_LAYOUTS = [
  { id: "space", label: "By space" },
  { id: "status", label: "By status" },
  { id: "machine", label: "By machine" },
];

// saved: shared("terminals.layout"); anything else is By space.
/** @param {unknown} saved @returns {TerminalsLayout} */
export const getTerminalsLayout = (saved) => TERMINALS_LAYOUTS.find((l) => l.id === saved)?.id ?? "space";

// The view menu: each view with its ⌃ shortcut.
/** @returns {{ id: TerminalsLayout, label: string, shortcut: number }[]} */
export const getLayoutChoices = () => TERMINALS_LAYOUTS.map((l, i) => ({ ...l, shortcut: i + 1 }));

/** @param {Partial<TerminalGroup> & { id: string, kind: TerminalGroupKind, title: string }} params @returns {TerminalGroup} */
const group = ({ rows = [], groups = [], count = rows.length, status = null, space = null, machine = null, isWorktree = false, ...rest }) => ({
  ...rest, status, space, machine, rows, groups, count, isWorktree,
});

// This computer's machine group id (its machine is null).
const LOCAL_MACHINE = "local";
/** @type {{ status: TerminalStatus, title: string, isRunning: boolean }[]} */
const STATUS_GROUPS = [
  { status: "running", title: "Running", isRunning: true },
  { status: "idle", title: "Idle", isRunning: false },
];

/**
 * spaces: Herdr's spaces in order (their names, machines and main checkouts); machines: in order, null this computer.
 * @param {{ rows: LabeledRow[], layout: TerminalsLayout, spaces: GroupSpace[], machines: { id: string | null, name: string }[] }} params
 * @returns {TerminalGroup[]}
 */
export const groupTerminals = ({ rows, layout, spaces: allSpaces, machines }) => {
  // The spaces with a terminal, in Herdr's order. A worktree space nests under its main checkout's
  // space (on the same machine), which shows then even with no terminals of its own.
  const used = new Set(rows.map((r) => r.space));
  const known = new Map(allSpaces.map((s) => [s.id, s]));
  /** @param {GroupSpace} s */
  const parentOf = (s) => {
    const p = s.parent ? known.get(s.parent) : null;
    return p && p.id !== s.id && (p.machine ?? null) === (s.machine ?? null) && !p.parent ? p.id : null;
  };
  for (const s of allSpaces) if (used.has(s.id) && parentOf(s)) used.add(/** @type {string} */ (parentOf(s)));
  const spaces = new Map(allSpaces.filter((s) => used.has(s.id)).map((s) => [s.id, { name: s.name, machine: s.machine ?? null, parent: parentOf(s) }]));
  const topSpaces = () => [...spaces].filter(([, s]) => !s.parent);
  /** @param {string} id @returns {TerminalGroup} */
  const spaceGroup = (id) => {
    const worktrees = [...spaces].filter(([, s]) => s.parent === id).map(([wid]) => spaceGroup(wid));
    const own = sortByRank({ items: rows.filter((r) => r.space === id), rankOf: (r) => getLabelRank(r.labels) });
    const s = spaces.get(id);
    return group({
      id: `space:${id}`, kind: "space", title: s?.name ?? "", space: id, machine: s?.machine ?? null, rows: own, groups: worktrees,
      count: own.length + worktrees.reduce((n, g) => n + g.count, 0), isWorktree: Boolean(s?.parent),
    });
  };

  switch (layout) {
    case "space": return topSpaces().map(([id]) => spaceGroup(id));
    case "status": return STATUS_GROUPS
      .map(({ status, title, isRunning }) => group({ id: `status:${status}`, kind: "status", title, status, rows: rows.filter((r) => r.isRunning === isRunning) }))
      .filter((g) => g.rows.length > 0);
    case "machine": return machines.flatMap((m) => {
      const inner = topSpaces().filter(([, s]) => s.machine === m.id).map(([id]) => spaceGroup(id));
      if (!inner.length) return [];
      return [group({ id: `machine:${m.id ?? LOCAL_MACHINE}`, kind: "machine", title: m.name, machine: m.id, groups: inner, count: inner.reduce((n, g) => n + g.count, 0) })];
    });
    default: {
      /** @type {never} */
      const unknownLayout = layout;
      throw new Error(`Unknown terminals layout: ${unknownLayout}`);
    }
  }
};

// Every fold key a view has: its groups, worktrees and machines' spaces too. Collapse all and
// Expand all act on these. With folded, only the ones that show: a folded group's own key, not
// what it hides.
/** @param {{ groups: TerminalGroup[], folded?: Set<string> | null }} params @returns {string[]} */
export const getTerminalFoldIds = ({ groups, folded = null }) => groups.flatMap((g) => (folded?.has(g.id) ? [g.id] : [g.id, ...getTerminalFoldIds({ groups: g.groups, folded })]));

// A drag of terminal over a space group's row (rows: that group's own, as shown; slot: before which
// row, the row count after the last): the ranks that put it there. A terminal moves only within
// its own space; beside its own place nothing moves.
/** @param {{ rows: LabeledRow[], terminal: string, slot: number }} params @returns {TerminalDrop} */
export const getTerminalDrop = ({ rows, terminal, slot }) => {
  if (!rows.some((r) => r.terminal === terminal)) return { status: "otherSpace" };
  return getRankDrop({ rows: rows.map((r) => ({ id: r.terminal, rank: getLabelRank(r.labels) })), id: terminal, slot });
};
