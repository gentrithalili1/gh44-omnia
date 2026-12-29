// Pure, so tests/ can load it.
// Desk follows Herdr's focus (round 4, native parity). Stock keys and menus change the window's
// focused terminal: ⌘T and the + menu open a tab, a pick in the New picker a space, ⌃⇥ and ⌃1 switch tab or space, ⌘[ ]
// the agent, ⌘⌥← → the pane, a click a pane. Desk's tab row then shows the Desk tab for that
// terminal, so the stage (Herdr's tab block) and the tab row agree:
// - a terminal in the Herdr tab the Desk tab already shows: a team member of the shown team
//   becomes its stage member; any other pane there (a split shell) changes nothing;
// - an agent elsewhere: its team's tab, with it as the stage member;
// - a plain terminal elsewhere: its shell tab.
// Edge-triggered: only a change of the focused terminal counts, so Desk's own agent.focus, which
// lands on the member its store already names, is a no-op.

/**
 * @typedef {{ id: string, root: string }} FollowMember
 * @typedef {{ id: string, kind: string, root?: string, term?: string, focus?: string | null }} FollowTab
 * @typedef {{ pane: string, tab: string, terminal?: string | null }} FollowPane
 * @typedef {{ kind: "none" } | { kind: "team", root: string, focus: string } | { kind: "shell", term: string }} FollowStep
 */

const NONE = /** @type {FollowStep} */ ({ kind: "none" });

// The terminal the active Desk tab shows on its stage: a team tab's stage member, a shell's terminal.
/** @param {{ tab: FollowTab | null }} params @returns {string | null} */
const getShownTerminal = ({ tab }) => {
  if (!tab) return null;
  if (tab.kind === "shell") return tab.term ?? null;
  if (tab.kind === "team") return tab.focus ?? tab.root ?? null;
  return null;
};

/** @param {{ panes: FollowPane[], terminal: string | null }} params @returns {string | null} */
const getHerdrTab = ({ panes, terminal }) => (terminal ? panes.find((p) => p.terminal === terminal)?.tab ?? null : null);

// What Desk does when the window's focused terminal changed from `last` to `terminal`.
/**
 * @param {{ terminal: string | null, last: string | null, members: FollowMember[], tabs: FollowTab[], active: string | null, panes: FollowPane[] }} params
 * @returns {FollowStep}
 */
export const getFollowStep = ({ terminal, last, members, tabs, active, panes }) => {
  if (!terminal || terminal === last) return NONE;
  const tab = tabs.find((t) => t.id === active) ?? null;
  const shown = getShownTerminal({ tab });
  if (terminal === shown) return NONE;
  const member = members.find((m) => m.id === terminal) ?? null;
  const herdrTab = getHerdrTab({ panes, terminal });
  const isInShownTab = herdrTab !== null && herdrTab === getHerdrTab({ panes, terminal: shown });
  if (isInShownTab) {
    return tab?.kind === "team" && member?.root === tab.root ? { kind: "team", root: member.root, focus: member.id } : NONE;
  }
  if (member) return { kind: "team", root: member.root, focus: member.id };
  // A terminal with no pane (a background run) never takes the window's focus by itself.
  return herdrTab ? { kind: "shell", term: terminal } : NONE;
};
