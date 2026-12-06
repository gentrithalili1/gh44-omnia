# gh44-omnia

One window for tickets, code and the agents that work on them. The **Omnia panel** on the right lists your GitHub PRs and Linear tickets; each row starts its skill as a Claude agent in the ticket's worktree and shows how it goes. The sidebar on the left shows your spaces, your agents grouped under leads, and the dev servers running with their ports. An **On-call** tab watches Sentry and only tells you about issues in your domain. It updates itself from GitHub releases.

![gh44-omnia](preview.png)

## What you see

Left to right:

- **Sidebar**, 326px wide, top to bottom:
  - Herdr's sheet top row (`sheet-side`, part `top`), 46px: the sidebar button, and a **Search or run** field that opens the command palette. On macOS the window buttons take that row, so the field sits at the top of Spaces instead.
  - **Spaces** (`gh44-spaces`): a header per machine, then one row per space: a color tile, the name, how far its branch is behind, a `!` when an agent there needs you, and its agent count. Worktrees sit under their checkout.
  - **Agents** (`gh44-agents`): every agent, grouped By status, By space, By lead or By machine (menu beside the title). Rows sit on a guide line in their space's color. A lead's icon has a gold crown.
  - **Terminals** (`gh44-running`), half the height of the others: every terminal that is not an agent, running a program (with its space and the TCP ports it listens on) or idle at its prompt. The menu beside the title shows All, Running, Idle or **Scripts**: the `package.json` scripts of the shown space's project, recently run first.
  - Herdr's sheet footer (`sheet-side`, part `foot`), 32px: the machine picker and settings.
- **Work column**:
  - **Tab bar** (`gh44-omnia-tabs`), 46px, in Herdr's sheet look: the active tab is part of the sheet under it, with a curved foot on each side. Then a `+` and three panel buttons: Files, Changes and Omnia (planet icon), icons only when the row is narrow.
  - The **sheet**: a rounded card with 8px margins holding the terminal area (pane headers by `sheet-pane`) and the **side panel** at 497px on its right: a stack of Herdr's `files`, Herdr's `changes` and the **Omnia panel** (`gh44-omnia`).
  - Herdr's status bar, 28px.
- **Notifications** (`gh44-toasts`): a stack in the top right corner, newest on top.

The Omnia panel has up to three tabs, each with a count: **GitHub**, **Linear** and **On-call**, plus refresh and ⚙ settings. Under them sit a scope picker, a search field and Filters. Rows are grouped (GitHub: Needs fixing, Ready to merge, Review again, To review, Waiting on others, Drafts; Linear: by workflow state). A row is a colored status stripe, the title, a meta line (number, author, age, diff size, labels) and a split button on the right with its next skill (`code-review`, `address-review`, `plan`…) or the running agent's state.

Colors come from the active Herdr theme (`theme()` tokens), so it fits any theme. Space colors are picked per space.

## How it behaves

- **Agent states** in the sidebar: working shows a spinner in `t.working`; blocked shows a `!` tile in `t.blocked` and the space gets a `!`; done shows a dot in `t.done`; idle shows a ring. Each row shows its program's icon (Claude).
- **A row's button** starts its skill in a new Claude tab, in the ticket's worktree (created under Herdr's worktrees folder if missing), in the background or here, per the row's case. While the agent runs, the button shows its state and opens the tab. The chevron lists the other skills.
- **Space** on a row opens its details; a click does what ⚙ › General › Rows says.
- **When an agent needs you**, a notification names the row; clicking it goes to the agent.
- **New agent** (⌘⇧N, or a space's or machine's `+`): a task (drag its bottom edge to resize it; the box grows with it), then where it starts as one line: repo / checkout → agent type. The repo is where the agent works: the repos in your repos folder (`omnia-work --list-repos`, grouped by folder, pinnable), the focused space's by default (or the space whose menu opened it), else the last used one, or Auto (Claude picks; only then). A pasted PR link from another repo switches the repo to the PR's, with an undo in the hint. The checkout: the lead's checkout (beside a lead in the same repo, its default), the main checkout, an existing worktree of the repo (● when a space has it open) or `+ new worktree…` with its branch typed in place (a ticket's branch prefilled; on by default for a ticket or PR link, with an × in the hint for the main checkout and a way back on). The agent type picker reads like the agents list: Agent (on its own, a new tab or space), Lead, or Under a lead (an `omnia-child` pane in that lead's tab); the repo's leads come first, then the other leads with their repo. Where it opens shows on the path line ("opens as new tab in X", "pane beside X"). Tab walks the box's parts, ↵ / Space / ↓ open a picker, and in a picker ↑↓ ↵ Esc work while you search. The repo and the lead are independent: a child of a lead can work in another repo. A lead needs a task. ⌘⇧N always opens on its own; a lead's own menu (right-click › New agent) opens beside it. Recent shows the last used repos (seeded from your open spaces). One box at a time: any trigger while one is open (⌘⇧N, a `+`, a menu, an Omnia row) focuses it instead. The task names the agent at once; Haiku renames it a few seconds later.
- **Drag an agent onto a lead** (its whole group By lead, or its row and what is under it) to move it under that lead; drag it onto a group header to take it out. A ghost follows the pointer and says what a drop does there, or why it can't (a muted ring and a not-allowed pointer); a folded lead opens after half a second; the list scrolls near its edges, a group at a time. The moved row lights up, and a toast says where it went, with Undo. hc sets a parent only at start, so the move is an `omnia.lead` label (`none`: out of its hc parent) that the sidebar and `omnia-team` read (`hc ls --json` has no labels, so `omnia-team` reads each terminal's with `hc get`); the lead brief and `omnia-child` use `omnia-team`. The agent, its new lead and its old one each get a note. Its pane stays in its tab (Herdr can't move a pane to another tab), moves stay on this computer, and a lead can't go under one of its own agents. `hc wait --children` skips a dragged-in agent; its `hc send` to the lead still ends the wait, while hc's blocked and exit notes still go to its hc parent.
- **Recently closed**: the clock beside the view button (with its count) swaps the Agents list to the Claude agents closed in the last 24 hours, at most 20, in the same view, with a band to go back; the list remembers it. Rows look like live ones (icon, crown, tree under a closed lead, space) with when they closed; a gone space keeps its name. Hover a row for Reopen (a lead: Reopen all N, with its agents): it resumes the Claude session (`revive.session`, `claude --resume`) with `hc run` in its old tab, its agents under the reopened lead in the lead's tab, and the row leaves once the session is live. Right-click: Reopen all, Reopen only the lead, Copy session id, Remove from list (hidden here only). Every Claude agent that closes (Close, cmd-w, /exit) gets a toast for 8 seconds with Undo (cmd-z), which reopens it; a lead's agents go with its toast. Closed agents are read with `hc ls --all` and one `hc get` each. This computer's agents only.
- **Dialogs** (New agent, Rename, the gh44 setup, triage, row details, case and On-call text dialogs) have a close button top right; Esc closes them too.
- **Leads**: an agent started as a lead (the box's Lead type, `omnia-work --lead`) or with live `omnia-child` children is a lead (crown), its children under it. It carries the `omnia.role=lead` label, so it keeps its crown and shows in the agent type menu before it has agents (By lead says "No agents yet"). A lead never does the work itself: every piece goes to a child. Omnia gives a lead its brief (`lead-brief.md`) the moment it becomes one: starting one with the Lead type puts it in the first message with the task, and `omnia-child` hands it over with the first child. A lead starts in any checkout, a new worktree included (on Auto in the main checkout it opens in the focused space).
- **Terminals**: click a row to go to its tab, a port to open `localhost:<port>`, right-click › Stop to send ctrl+c.
- **Keys**, in this layout only: cmd-1 folds the sidebar to its rail; cmd-2 / cmd-3 / cmd-4 toggle Files / Changes / Omnia in the side panel; cmd-w closes the focused pane in a tab of several (a lead's agent closes alone, never its lead), else the tab; cmd-shift-n opens New agent; cmd-z undoes a close while its toast shows (else the key goes to the terminal). The side panel opens on Omnia.
- **⚙ settings**: General (tabs, New agent's repos folder, rows, the Omnia sidebar on or off, gh44 setup, Updates), GitHub and Linear (which skills each kind of row offers), On-call (Sentry token, org, projects, your domain).
- **Updates**: once a day the panel checks the repo's newest `vX.Y.Z` tag. A newer one shows a notification once and an **Update** button in ⚙ › General › Updates, which replaces the mod folders with the release's. Only folders that carry the empty `.gh44-omnia` marker are replaced, and none are added. The layout, keys and settings stay as they are.
- `herdr-app do gh44-omnia.demo-on` fills the panel with made-up data (`demo-off` to leave).

## Built from

- **Layout** `layouts/gh44-omnia.json`: cloned from Herdr's `main` (sheet) layout. Root row → `sidebar` column (`sidebar-top` block `sheet-side` part `top`, `sidebar-top-gap`, `sidebar-card` column holding the `sidebar-lists` column of `spaces` / `agents` / `running`, `sidebar-bottom-gap`, `sidebar-footer` block `sheet-side` part `foot`) and `work` column (`tabs` block, `work-top-gap`, `work-body` row of `sheet-left-margin` (shown while the sidebar is hidden), the rounded `sheet` row of the `main-card` row (holding `main`) and the `panel` column holding the `panel-body` stack of `files` / `changes` / `omnia`, and `sheet-right-margin`, then `work-bottom-gap` and the `status` block `workspace-status`). Options: Pane gap (4, 6 or 8; corners 8, 10 or 12) and Pane style (Flat, or Islands: sidebar, each pane and the panel as cards; default Islands; it comes after Pane gap so Flat overrides the gap fields; in Islands the tabs mod draws tabs as pills centered in the bar, and a tab is one card, its split panes divided by 1px lines) and Sidebar button (fold to rail or hide). `toasts` floats on the root.
- **Mods**: `gh44-omnia` (Omnia panel, also opened as its own dialogs and popups via `props`), `gh44-spaces`, `gh44-agents`, `gh44-running` (copies of Herdr's `spaces` / `agents` lists, changed), `gh44-omnia-tabs` (a clone of Herdr's `sheet-tabs`), `gh44-toasts`. Shipped mods used: `sheet-side`, `sheet-pane`, `sheet-tabs` (its tab feet), `workspace-chrome` (icons), `workspace-status`, `files`, `changes`, `confirm`, `new-menu`, `pane`.
- **herdr** calls: `run` (`tab.new`, `space.new`, `layout.select`, `layout.show`), `shared` / `setShared` for state, `openOverlay`, `notify`, `exec`, `nextCommand`.
- **Programs it runs**: `gh` and `git` (PRs, worktrees, releases, gh44-brain), `claude` (each skill), `node` (the On-call service), `curl` (avatars, updates) and `tar` (updates), `ps` and `lsof` (ports), `sh`, `find`, `mktemp`, `readlink`, `open`, `afplay`.
- **Network**: GitHub through `gh` and `git`, `api.linear.app` with your Linear API key, `sentry.io` with your Sentry token, `codeload.github.com` for updates.
- **Files outside its folders**: its data and keys in `~/.config/herdr-app/hub/`, avatars in `data/hub/`, reads `~/.claude/skills`, creates worktrees under Herdr's worktrees folder. gh44 setup clones into `~/.herdr/gh44`, gh44-brain's installer writes into `~/.claude`, and the theme install copies into `themes/`.
- **Art**: `mods/gh44-omnia/icons/*.svg`, the planet is `omnia.svg`.

## Watch out

- **It runs programs and reaches the network.** GitHub rows need `gh` logged in. Skills need Claude Code (`claude`) on the PATH. Linear needs an API key and On-call a Sentry token, both entered in ⚙ settings and kept in `~/.config/herdr-app/hub/`.
- **Skills**: rows run whatever skills you pick in ⚙ settings. The gh44 ones come from [gh44-brain](https://github.com/gentrithalili1/gh44-brain), which ⚙ › General › gh44 setup clones into `~/.herdr/gh44`. Without a matching skill a row shows `open`.
- **Platform**: built and used on macOS. It needs a POSIX shell with `sh`, `find`, `lsof` and `ps` on the PATH; on Windows, `find` must be the Unix one (Git Bash), not `find.exe`.
- **Ports** are read with `ps` and `lsof` on this computer, so rows on another machine show none. The On-call alert sound uses `afplay` (macOS).
- **Names are fixed**: the layout and the update expect the mod folders under these names. If one clashed and was renamed on install, rename the `mod` in the layout too; updates only replace folders with the release's names that carry the `.gh44-omnia` marker.
- State is kept in `shared()` keys that start with `hub.` (the panel's earlier name); keep them when rebuilding so saved filters and settings carry over.
- Optional look: the [gh44-theme](https://github.com/gentrithalili1/gh44-theme) themes `gh44-dark` and `gh44-light`, installable from ⚙ › General › gh44 setup.

## Done when

- The sidebar shows Spaces, Agents and Terminals; the tab bar shows Files, Changes and Omnia buttons; cmd-4 opens the Omnia panel.
- With `gh` logged in and a repo focused, the GitHub tab lists its PRs in groups, and a row's button opens a Claude tab named after the row and skill.
- With a Linear key saved, the Linear tab lists your tickets by state.
- `herdr-app do gh44-omnia.demo-on` shows demo rows on all three tabs.
- A dev server started in a terminal shows in Terminals with its port.
- ⚙ › General › Updates shows `Omnia v<version>` and Check now.
