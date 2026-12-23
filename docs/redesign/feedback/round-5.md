# Round 5: team view, tree lines, speed

1. The right island's tab animation is bad. No animation for now: open and close it like default Herdr panes.
2. The team view is a mess (r5-team-view-mess.png): items nest inside each other. Desired (r5-team-view-desired.png, from the prototype): one stage card for the selected agent with one header (status, name, Lead badge or "child of", branch, ctx, Terminal/Clean, expand, close), its content directly below, and the children as cards in the right column. Terminal and Clean only switch how that one agent's content is shown. Close and expand buttons must be there.
3. The stage with several panes is a mess (r5-stage-nested.png): Desk card header, then a stock pane header, then squeezed panes. The tree guidelines in the right column must start from the middle, as a tree: this is the lead, and these child agents work for it.
4. Performance is not great. It must feel snappy and smooth. Remove things if needed, use /impeccable to polish the small details.
5. In the sidebar the active row's highlight breaks the tree guidelines (r5-tree-active-row.png). Original Omnia did this well (r5-tree-original-omnia.png): lines run from the parent icon down to each child icon, the highlight starts right of the line, and the lead has a crown.

6. Reference for how children behave (r5-team-view-prototype.png, from the prototype on the decision server): the lead on the stage with one header; children as cards in the right column, each with status, name, age, a one-line summary, the tail of its output, and inline Allow once / Deny on a permission; a tree trunk links the stage to every child card.
