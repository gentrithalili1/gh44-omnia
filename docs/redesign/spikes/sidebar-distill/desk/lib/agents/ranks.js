// Manual order by rank: a row's place among its neighbours is a number, fractional so a move
// rewrites one row only. The master lives in gh44-agents; tools/sync-shared.mjs copies it into the
// other mods and tests/crew.test.js checks the copies match. Pure, so tests/ can load it without Herdr.

import { SHARED_KEYS } from "./stores.js";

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

// ── Built-in lists: one omnia.rank label per terminal (agents By space / By lead / By machine, terminals) ──

/** @typedef {{ id: string, rank: number | null }} RankedRow */
/** @typedef {{ terminal: string, labels: string[] }} RankLabelChange */

// A row's rank in its group: its terminal's omnia.rank label; null: unranked.
/** @param {Record<string, string> | undefined} labels @returns {number | null} */
export const getLabelRank = (labels) => {
  const rank = Number.parseFloat(labels?.[SHARED_KEYS.rankLabel] ?? "");
  return Number.isFinite(rank) ? rank : null;
};

// Ranked rows first by rank; unranked ones keep their order after them.
/**
 * @template T
 * @param {{ items: T[], rankOf: (item: T) => number | null }} params
 * @returns {T[]}
 */
export const sortByRank = ({ items, rankOf }) => items
  .map((item, at) => ({ item, at, rank: rankOf(item) }))
  .sort((x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity) || x.at - y.at)
  .map((x) => x.item);

// A drag of row id to slot (before which row; the row count: after the last) among its group's rows
// as shown (ranked first). Beside its own place: same. Among ranked rows only it gets a rank, unless
// its neighbours tie: then the ranked rows are renumbered. Landing past unranked rows ranks them too
// (in their order), as unranked rows always show after ranked ones.
/** @param {{ rows: RankedRow[], id: string, slot: number }} params @returns {{ status: "same" } | { status: "move", ranks: { id: string, rank: number }[] }} */
export const getRankDrop = ({ rows, id, slot }) => {
  const self = rows.findIndex((r) => r.id === id);
  if (self < 0 || slot === self || slot === self + 1) return { status: "same" };
  const others = rows.filter((r) => r.id !== id);
  const at = slot > self ? slot - 1 : slot;
  const rankedCount = others.findIndex((r) => r.rank === null);
  const ranked = rankedCount < 0 ? others.length : rankedCount;
  if (at <= ranked) {
    const rank = getDropRank({ ranks: others.map((r) => r.rank), slot: at });
    const before = others[at - 1]?.rank ?? null;
    const after = at < ranked ? others[at].rank : null;
    if ((before === null || rank > before) && (after === null || rank < after)) return { status: "move", ranks: [{ id, rank }] };
    // Its neighbours tie (or are too close to split): the ranked rows and it, 1..n in the new order.
    const order = [...others.slice(0, at).map((r) => r.id), id, ...others.slice(at, ranked).map((r) => r.id)];
    return { status: "move", ranks: order.map((rowId, i) => ({ id: rowId, rank: i + 1 })) };
  }
  const base = others[ranked - 1]?.rank ?? 0;
  const passed = others.slice(ranked, at).map((r, i) => ({ id: r.id, rank: base + i + 1 }));
  return { status: "move", ranks: [...passed, { id, rank: base + passed.length + 1 }] };
};

// The labels that set each rank; null takes the label off.
/** @param {{ id: string, rank: number | null }[]} ranks @returns {RankLabelChange[]} */
export const getRankLabels = (ranks) => ranks.map(({ id, rank }) => ({ terminal: id, labels: [`${SHARED_KEYS.rankLabel}=${rank ?? ""}`] }));
