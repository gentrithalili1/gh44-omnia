// What Clean up closes before it removes a merged worktree: only the terminals running in it.
// A space closes whole only when every terminal in it runs in the worktree; anywhere else just
// those panes close, so agents working in other folders of the same space or tab keep running.

/** @param {{ folder: string | null | undefined, path: string }} params */
export const isInsideFolder = ({ folder, path }) => Boolean(folder) && (folder === path || folder.startsWith(`${path}/`));

/**
 * @param {{
 *   path: string,
 *   spaces: { id: string, folder: string, tabs?: { id: string }[] }[],
 *   panes: { pane: string, tab: string, terminal: string | null, cwd: string | null }[],
 * }} params
 * @returns {{ spaces: string[], panes: string[] }} ids to close: spaces with `space.close`, panes with `pane.close`.
 */
export function getWorktreeClosePlan({ path, spaces, panes }) {
  /** @type {{ spaces: string[], panes: string[] }} */
  const plan = { spaces: [], panes: [] };
  if (!path) return plan;
  for (const space of spaces) {
    const tabIds = new Set((space.tabs ?? []).map((tab) => tab.id));
    // Mod panes have no terminal and no folder: they neither keep a space open nor close it.
    const terminals = panes.filter((p) => tabIds.has(p.tab) && p.terminal !== null);
    const inside = terminals.filter((p) => isInsideFolder({ folder: p.cwd, path }));
    if (inside.length === 0 && !(terminals.length === 0 && isInsideFolder({ folder: space.folder, path }))) continue;
    if (inside.length === terminals.length) plan.spaces.push(space.id);
    else plan.panes.push(...inside.map((p) => p.pane));
  }
  return plan;
}
