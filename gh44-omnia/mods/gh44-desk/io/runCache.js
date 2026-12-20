// Values Desk derives once per synchronous run (round 5 item 4). One hc event or shared() write
// re-renders every copy, and each copy read the world several times: 13 world builds per event.
// Module scope is shared by every copy (AGENTS.md), so a value built here serves every reader until
// the run ends. Herdr's live data cannot change during synchronous JS, so a value kept until the
// next microtask is exactly what a fresh read would return; a store write (io/shared.js) forgets
// everything at once, because the demo world and the tabs read the store. Thin.

/** @type {Map<string, unknown> | null} */
let kept = null;
let generation = 0;

// Forget every kept value (a store write, or the run's end).
export const forgetRun = () => {
  kept = null;
};

// The value `build` made earlier in this run under `name`, or a new one kept until the run ends.
/** @template T @param {string} name @param {() => T} build @returns {T} */
export const keepForRun = (name, build) => {
  if (!kept) {
    kept = new Map();
    const mine = ++generation;
    // The run ends when its microtasks run; a later run's map is not this one's to drop.
    void Promise.resolve().then(() => {
      if (generation === mine) kept = null;
    });
  }
  if (kept.has(name)) return /** @type {T} */ (kept.get(name));
  const value = build();
  // A build that wrote the store forgot the map: keep nothing then.
  kept?.set(name, value);
  return value;
};
