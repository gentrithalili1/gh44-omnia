# Round 8: one team layout, and gh44-omnia's sidebar rules

Round 7 is getting better. These enhancements come next.

## Team layout

1. **One layout, two states.** Remove the Focus and Stage layouts. A pane that is full screen shows full screen. Otherwise the tab shows the lead on top and its sub agents smaller below, each one a separate window with real gaps around it, and clear guide lines from the lead down to each sub agent (r8-team-gaps.png: today the sub agents' panes touch or sit on a grey band, and the guide lines barely show).
2. **Gaps around every terminal, actions on every pane** (r8-team-gaps.png). Each window keeps its head and its actions, so a sub agent can be closed by hand or maximised with its full-screen icon.
3. **Full screen from Clean duplicates the lead.** Clicking full screen while a pane is in Clean shows the lead twice.
4. **Terminal tabs that open nothing** (r8-empty-terminal-tab.png): sometimes a tab named "terminal" shows up that does not open anything. Find where it comes from and stop it.

## Sidebar

5. **The root space is always on top, worktrees always nested** under it, in every list and view.
6. **Confirm before closing** an agent, and before closing several agents at once.
7. **Recently closed shows the right names**, the same as the main list (r8-empty-terminal-tab.png: rows read "1", "1", "r7-sidebar" instead of "1 · r7-sidebar" or the session's title).
8. **Drag and drop as in gh44-omnia.** Drag to move and drag to reorder spaces, agents and terminals, with gh44-omnia's rules for what can go where (gh44-spaces, gh44-agents, gh44-running).
