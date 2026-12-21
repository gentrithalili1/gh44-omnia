// Pure, so tests/ can load it.
// Not seen (04 ★3; desk.js S.unseen): an agent that finished or replied since it was last on the
// stage carries the lavender dot, and By status lists it under "Done, not seen". hc's `turn`
// counts each time an agent's state leaves working (spike 0.2), so a finish and a reply both move
// it. omnia.desk.seen keeps, per address, the turn it had when it was last on the stage; the agent
// on the stage is seen all the time it is there, and opening it clears the dot.

/** @typedef {Record<string, number>} SeenMap */

// Every agent's turn by address. hc's terminals() carry `turn`; a terminal without one is at 0.
/** @param {{ terminals: { address: string, turn?: number | null }[] }} params @returns {SeenMap} */
export const getTurns = ({ terminals }) => Object.fromEntries(terminals.map((t) => [t.address, typeof t.turn === "number" ? t.turn : 0]));

/**
 * Finished or replied since it was last on the stage. An agent Desk has not met yet (no seen
 * entry) counts as seen: getSeenUpdate records it at its turn when it first shows.
 * @param {{ turn: number, seenAt: number | undefined, isOnStage: boolean }} params
 */
export const isUnseen = ({ turn, seenAt, isOnStage }) => !isOnStage && typeof seenAt === "number" && turn > seenAt;

/**
 * Every unseen address.
 * @param {{ seen: SeenMap, turns: SeenMap, stageId: string | null }} params
 * @returns {Set<string>}
 */
export const getUnseen = ({ seen, turns, stageId }) => new Set(Object.keys(turns)
  .filter((id) => isUnseen({ turn: turns[id], seenAt: seen[id], isOnStage: id === stageId })));

/**
 * Mark agents seen at their current turn (opening one, "Mark all seen").
 * @param {{ seen: SeenMap, turns: SeenMap, ids: string[] }} params
 * @returns {SeenMap}
 */
export const markSeen = ({ seen, turns, ids }) => ({
  ...seen,
  ...Object.fromEntries(ids.filter((id) => id in turns).map((id) => [id, turns[id]])),
});

/**
 * The seen map after a world change, or null when nothing changes (write only on a change). A new
 * agent starts seen at its turn, so a first install shows no dots and a new agent gets its dot only
 * once it finishes. The stage member stays seen. Gone agents drop out.
 * @param {{ seen: SeenMap, turns: SeenMap, stageId: string | null }} params
 * @returns {SeenMap | null}
 */
export const getSeenUpdate = ({ seen, turns, stageId }) => {
  /** @type {SeenMap} */
  const next = {};
  for (const [id, turn] of Object.entries(turns)) {
    next[id] = id === stageId || typeof seen[id] !== "number" ? turn : seen[id];
  }
  const keys = Object.keys(next);
  const isSame = keys.length === Object.keys(seen).length && keys.every((id) => seen[id] === next[id]);
  return isSame ? null : next;
};

// The agent the stage shows, for seen: the shown team tab's stage member, not while a diff covers it
// (desk.js renderAll).
/** @param {{ tab: { kind: string, focus?: string | null, root?: string | null, diff?: unknown } | null }} params @returns {string | null} */
export const getSeenStageId = ({ tab }) => (tab?.kind === "team" && !tab.diff ? tab.focus ?? tab.root ?? null : null);

/**
 * Done only until seen, as gh44-omnia's rows (Herdr turns an agent's done into idle once you look):
 * a done agent off the not-seen set reads as idle on every surface, so its check does not stay.
 * @template {{ members: { id: string, state: string }[] }} W
 * @param {{ world: W, unseen: ReadonlySet<string> }} params
 * @returns {W}
 */
export const withSeenDone = ({ world, unseen }) => {
  if (!world.members.some((m) => m.state === "done" && !unseen.has(m.id))) return world;
  return { ...world, members: world.members.map((m) => (m.state === "done" && !unseen.has(m.id) ? { ...m, state: "idle" } : m)) };
};
