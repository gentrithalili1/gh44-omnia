# Feedback round 1 (Gentrit, on the decision server)

## Shared by both directions

- Layout reference: `ref-layout-islands.png`. Sidebar is its own full-height column. Terminals and the right bar sit as islands (separate rounded panels with gaps). Main tabs run along the top of the center.
- Top right of the tab row: icon tabs for Overview, Changes, and future tabs, like the icons in the reference.
- Search and New Work move into the sidebar.
- Settings icon stays where it is in A.
- A nice toggle to collapse the sidebar.
- Clean terminal mode: must look like the terminal (same mono surface), not a chat. Only highlight the prompt and the reply, like `ref-clean-mode.png` (prompt band with a left accent bar, reply marked with a dot), with better colors and contrast. Full chat support may come later, not now.

## Direction A (keep, refine)

Verbatim:

> this is a nice start!, very nice one!
> I think we could still work more on the sidebar, to make it more clean!
> ok spaces is nice, that what I asked, to show all open agents and terminals by space!
> but I feel like current way that we show spaces, agents and terminals is missing, and also what is missing is the way to create custom views,! the current functionality that we have, and the drag and drop functionality!
> it stills feel a litle bit noisy, but its nice!
> I want to keep the sidebar like that!

So: keep A's sidebar structure, make it calmer. Bring back the current Omnia way of showing spaces, agents and terminals (see `gh44-omnia/mods/gh44-agents`, `gh44-spaces`, `gh44-running`, `docs/sidebar.png`, `docs/agents-custom-view.png`), creating custom views, and drag and drop (re-parent agents, move into views).

## Direction B (rework)

> I think needs a lot of improvements! I don't really like it! maybe something like A but make it more modern or switch something, surprise me. maybe do a mix of both in B.
