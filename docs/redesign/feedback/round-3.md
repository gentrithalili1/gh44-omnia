# Feedback round 3 (Gentrit): last polish before implementation

From now on only **Desk (B)** is built. Direction A is a source of parts, not a product. This is the last polish before implementation: consistent, not overcomplicated, the decisions of a senior Apple designer.

Screenshots are in this folder, prefixed `r3-`.

1. **Errors: icon only.** Agent rows show the error icon, never the error text. The text shows when the agent is opened.
2. **Remove the attention box** (`r3-remove-attention-box.png`: "2 need you · oldest 11m" with expanded cards). The Agents section already shows who needs you.
3. **Two sidebar layouts, user's choice.**
   - *Sections* (`r3-sectioned-view.png`): separate collapsible Spaces, Agents · view, Terminals · By space. Keep as is.
   - *Merged*: one tree of spaces, each holding its agents (leaders with children) and its terminals together. Some users prefer one tree to separate sections.
   - One quiet switch in the sidebar picks the layout; persist it.
4. **Review comments on Changes.** Simple code review: read the diff, click a line to leave a comment, add several, then Submit, which sends them as one message to the agent that made the changes. Nice and simple.
5. **Leader vs children on the team desk** (`r3-team-desk-leader.png`). Make it clear who is the lead and who are the children: a lead mark and/or guide lines tying the child previews to the lead.
6. **Icons from A.** A's icons for spaces, branches, worktrees, machines and the rest are better: use them in B. The space icon in the Agents section becomes A's space tile (`r3-space-icons-from-a.png`: rounded square holding the color dot).
7. **Collapsed space shows its most urgent state** on the right (`r3-collapsed-space-status.png`), working included. Priority: error, then needs-you (warning), then working, then done. Done is last and shows only until the done agent has been opened (read).
8. **Indentation from A** (`r3-indentation-from-a.png`): leaders indented under their space, children under their lead on tree lines.
