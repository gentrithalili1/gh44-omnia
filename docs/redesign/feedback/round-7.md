# Round 7: smoother, not a broken copy of gh44-omnia

The goal of the redesign is that Desk feels better and smoother than gh44-omnia. After round 6 it feels like a broken version of it. Fix each item below; where Desk differs from gh44-omnia with no clear gain, do what gh44-omnia does.

## Sidebar

1. **Tree guides break on collapse and expand** (r7-tree-collapsed.png, r7-tree-expanded.png). With several agents, collapsing and expanding spaces breaks the guide lines: once frontend is open, the guide from THU-5485 to its lead does not line up, and the crown sits on its own line above the lead. The lead also shows its bare address `t12g` where its name belongs.
2. **Closing a space acts strangely.** Closing a space must close all of its agents.
3. **What is "gh44-oncall"?** It showed up in Desk. It is the on-call service's name (`gh44-omnia/mods/gh44-omnia/oncall/config.js` `SERVICE_NAME`). Find where Desk shows it and hide it, as gh44-omnia does.
4. **Remove "Move to section"** from the agent row menu. gh44-omnia already manages this with drag and drop, with rules for what can be dropped where. Keep those rules in Desk.
5. **A worktree goes under its repo's space** (r7-worktree-top-level.png). In the tree view `omnia-v2` shows as a top-level space; it is a worktree of gh44-omnia and must show under the gh44-omnia space, as it does in r7-tree-collapsed.png.

## New work

6. **Field order as in gh44-omnia's New agent dialog today.** For "Under a lead", list only the leads of the selected space: a lead in another repo makes no sense once a repo is picked.
7. **esc closes New work.**

## Stage and panes

8. **"Layout changed elsewhere" toasts** (r7-layout-toasts.png): three stacked toasts the user did not cause. Remove them.
9. **Keep the same icon** (r7-restore-icon.png): a zoomed pane's head shows a reload-like icon. Keep the full-screen icon's family, as gh44-omnia does.
10. **Team panes: no gap and no guide lines** (r7-team-no-gap.png). The children under the lead touch each other and the lines from the lead to each child are missing.
11. **Clean on a child opens it full screen.** Clean only switches that pane's view, in place. The team stays as it is.
12. **Remove the Grid layout completely.** There is no good use case for it.
13. **Head icons in sync** (r7-icon-sync.png, and r7-team-no-gap.png): the pane head shows ○ while the tab and sidebar show ✓ done. Every place shows the same state.

## Clean view

14. **A cleaner input** (r7-clean-input.png): it takes the whole width of the pane, supports skills (`/`) and the other autocompletes Claude Code has, and highlights a skill that was run.
15. **Replies from sub agents read as replies.** In a lead's Clean view, a message from a sub agent (`[omnia] child <name> (<address>) done: …`) shows as a clear reply from that sub agent, by its name (`1 · joke-1`), never its address. Markdown links such as `[1 · joke-1](http://omnia.localhost/agent/t267)` render as links, not raw text.

## Terms

16. Use these terms everywhere, in the UI and in the rules and briefs agents read, so a lead asked to "create sub agents" knows what to do:
    1. **Agent**
    2. **Lead agent**
    3. **Sub agent** (was "child")
