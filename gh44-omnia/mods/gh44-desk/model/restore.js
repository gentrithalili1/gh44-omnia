// Pure, so tests/ can load it.
// Round 9: where a Restore from Recently closed opens each agent. A restored lead gets a new tab of
// its own in its space (a new space when that one is gone), never its old tab: Desk may show
// another team in that tab by now, and its layout drops a pane it does not expect (the restored
// lead had no pane, and omnia-child could not start its sub agents). A sub agent opens in its new
// lead's tab, under it; one restored alone under a live lead, in the tab that shows that lead.
// Herdr opens a terminal whose herdr.space and herdr.tab labels it does not know as a new space or
// tab (gh44-omnia's open_space), and gives a kept terminal a pane in a tab it knows.

/** @typedef {{ space: string, tab: string }} Placement */
/** @typedef {{ pane: string, terminal: string | null, tab: string, mod?: string }} RestorePane */

/**
 * A step's placement: the placement of the lead it reopens under (lead), else a new tab in its
 * space, or in a new space when Herdr no longer has that one.
 * @param {{ space: string, lead: Placement | null, spaceIds: string[], newId: (prefix: "sp" | "tb") => string }} params
 * @returns {Placement}
 */
export const getRestorePlacement = ({ space, lead, spaceIds, newId }) => {
  if (lead) return lead;
  return { space: spaceIds.includes(space) ? space : newId("sp"), tab: newId("tb") };
};

/**
 * Where a live agent shows: the tab of its terminal's pane or of its slot (Clean), with that tab's
 * space. Null when neither is in the window.
 * @param {{ address: string, panes: RestorePane[], spaces: { id: string, tabs: { id: string }[] }[], slotMemberOf: (pane: RestorePane) => string | null }} params
 * @returns {Placement | null}
 */
export const getShownPlacement = ({ address, panes, spaces, slotMemberOf }) => {
  const pane = panes.find((p) => p.terminal === address) ?? panes.find((p) => slotMemberOf(p) === address) ?? null;
  const space = pane ? spaces.find((s) => s.tabs.some((t) => t.id === pane.tab)) ?? null : null;
  return pane && space ? { space: space.id, tab: pane.tab } : null;
};
