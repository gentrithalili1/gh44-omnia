// The keys mods share with each other: shared() stores, terminal labels and key contexts. One mod
// writes a key and another reads it, so a typo or a rename here breaks the link between them.
// The master lives in gh44-agents; tools/sync-shared.mjs copies it into the other mods (a mod can't
// import another mod's files) and tests/crew.test.js checks the copies match. Pure, so tests/ can
// load it without Herdr.

export const SHARED_KEYS = /** @type {const} */ ({
  // The open New agent box beats { overlay, alive } here (gh44-agents/newAgent.js).
  newAgentOpen: "omnia.newAgent.open",
  // An opener that finds the box alive bumps this, and the box takes the keyboard.
  newAgentFocus: "omnia.newAgent.focus",
  // Each space's tile color as gh44-spaces draws it.
  spaceFills: "omnia.space.fills",
  // Each worktree space's main checkout space (gh44-spaces spaceOrder.js getWorktreeParents).
  spaceParents: "omnia.space.parents",
  // Each space's repo (its git folder) once git answered: a checkout and its worktrees share one.
  spaceRepos: "omnia.space.repos",
  // Names people give machines in the Spaces list, keyed by machine.
  machineNames: "omnia.machine.names",
  // A menu closed from the keyboard (a pick or Esc): { store, at }.
  pickClosed: "omnia.pick.closed",
  // Where a row started with pasted images opened: { id, folder } (folder null: it did not start).
  rowStarted: "omnia.agents.rowStarted",
  // The toasts gh44-toasts shows.
  toasts: "gh44.toasts",
  // The key context of a menu's search field.
  pickContext: "PickMenu",
  // Terminal labels: a name someone gave an agent, its lead, and its role.
  nameLabel: "omnia.name",
  leadLabel: "omnia.lead",
  roleLabel: "omnia.role",
  // A row's place in its group, set by a drag: Agents By space / By lead / By machine and Terminals (ranks.js).
  rankLabel: "omnia.rank",
  leadRole: "lead",
});

// One New agent box at a time: a box whose last beat is older than this is gone (a reload, a crash).
export const NEW_AGENT_STALE_MS = 3000;

// For a mod that opens the New agent box: when one is open, ask it to take the keyboard.
/**
 * @param {{ shared: (key: string) => unknown, setShared: (key: string, value: unknown) => void }} params
 * @returns {boolean} true: a box was open and now has the keyboard
 */
export const focusOpenNewAgent = ({ shared, setShared }) => {
  const alive = /** @type {any} */ (shared(SHARED_KEYS.newAgentOpen))?.alive;
  if (typeof alive !== "number" || Date.now() - alive >= NEW_AGENT_STALE_MS) return false;
  setShared(SHARED_KEYS.newAgentFocus, Date.now());
  return true;
};
