// Manual order by rank: a row's place among its neighbours is a number, fractional so a move
// rewrites one row only. The master lives in gh44-agents; tools/sync-shared.mjs copies it into the
// other mods and tests/crew.test.js checks the copies match. Pure, so tests/ can load it without Herdr.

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
