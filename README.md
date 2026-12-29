<p align="center"><img src="docs/banner.png" alt="gh44-omnia: tickets, code and agents in one window"></p>

# gh44-omnia

**Tickets, code and the agents that work on them, in one [Herdr](https://herdr.dev) window.** Pick a ticket or PR, start a skill, and watch a Claude agent do it in the right worktree.

<p align="center"><img src="docs/hero.png" alt="The gh44-omnia layout: spaces and worktrees, agents with a lead and its team, terminals with their ports, a Claude agent planning a ticket and the Omnia panel's GitHub tab"></p>

## Features

- **Omnia panel**: [GitHub](docs/omnia-github.png) PRs and [Linear](docs/omnia-linear.png) tickets. Each row starts its skill as an agent in the right worktree and shows its status.
- **[Overview](docs/omnia-overview.png)**: the focused agent's goal, what it does right now, your prompts and its links.
- **[On-call](docs/omnia-oncall.png)**: watches Sentry and only flags issues in your domain, with an AI report and a suggested fix ([docs](gh44-omnia/mods/gh44-omnia/oncall/README.md)).
- **[Sidebar](docs/sidebar.png)**: spaces and worktrees across machines, agents with leads and their teams, terminals with their ports.
- **Agent views**: group by status, space, lead or machine, or make a [custom view](docs/agents-custom-view.png). [Recently closed](docs/agents-recently-closed.png) reopens a closed agent.
- **[New agent](docs/new-agent.png)**: start an agent on any machine, repo or worktree.
- **[Omnia icons](docs/omnia-icons.png)**: one look for every agent state, Minimalist or Astronaut.
- **[Settings](docs/settings-general.png)**: tabs, skills per row, Linear and Sentry keys. Updates itself once a day.

**[See all screenshots](docs/screenshots.md)**

## Install

Needs [Claude Code](https://claude.com/claude-code) and the [GitHub CLI](https://cli.github.com), logged in. Tell your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: herdr.dev/layouts/gentrithalili1/gh44-omnia
```

Or from a clone: `./setup.sh`. Then add a Linear API key and pick skills in the panel's ⚙ settings. Skills from [gh44-brain](https://github.com/gentrithalili1/gh44-brain) and themes from [gh44-theme](https://github.com/gentrithalili1/gh44-theme) are optional.

Claude Code keeps its stock look in the terminal. The optional Agent session mod draws the conversation as bands, set in ⚙ › Agent session. Setup adds it but leaves it off. Turn it on with `claude plugin install gh44-agent-session@gh44-omnia --scope user` (or `claude plugin enable` if it was installed before), off with `claude plugin disable gh44-agent-session@gh44-omnia --scope user`. Open Claude sessions pick a change up after `/reload-plugins` or a restart.

## Omnia Desk

A second layout, `gh44-desk`, beside `gh44-omnia`: one window for a team of agents. The sidebar lists spaces, agents (By space, By status or a custom view) and terminals. Terms: an **agent** is any Claude session, a **lead agent** splits work and hands it out, and a **sub agent** does one piece under its lead (`omnia-child` starts one; older text and labels say "child"). Each team gets a tab: its lead on top and its sub agents in a row under it, each pane a window with its own head; a pane's ⤢ shows it full screen. Drag the line between two open sidebar sections to change their heights (double-click it for the automatic split). The row above it holds Herdr's "Search or run", then Show (Sections or Merged, and the agents' view), Filter (by name, status, space, lead or machine, with a chip for each filter that is on) and `+`. The `+` (or ⌘N) lists the repos folder: a repo opens as an empty space, or goes to the space it already has, or takes a task. The icons at the right of the tab row open a panel beside the panes, one tab at a time: GitHub, with a count of what needs you. It lists the pull requests of the active agent's repo, or of one you pick until you go to another agent. Drag its left edge to change its width; Settings › Panel tabs switches each tab off. New work (⌘⇧N) and Settings are dialogs. The spec is [03-directions.md](docs/redesign/03-directions.md) §4; [05-implementation-plan.md](docs/redesign/05-implementation-plan.md) is how it was built.

`./setup.sh` installs Desk with the rest (its mod, the `gh44-desk` layout, its key sections and `omnia-task`) and keeps the window on `gh44-omnia`. Switch to Desk and back:

```sh
herdr-app do layout.switch '{"name":"gh44-desk"}'
herdr-app do layout.switch '{"name":"gh44-omnia"}'
```

If the window looks wrong, `ctrl-alt-shift-escape` resets it to Herdr's `main` layout. `./uninstall.sh` removes Desk with the rest.

### Try Desk from a checkout

`desk-try.sh` adds only what is new, from this checkout or a worktree, and never touches the `gh44-*` mod links, the other `omnia-*` commands, `settings.json`, themes, the rules hook or the Claude plugin. So the agent rules, the lead brief and `omnia-child` still come from the main checkout: a change to them reaches new sessions only once it is merged and pulled there. Never run `install.sh` or `setup.sh` from a worktree: they point the whole install at it.

One command to try it, one to undo it:

```sh
cd ~/.herdr/worktrees/gh44-omnia/omnia-v2
./desk-try.sh --switch   # link the mod, check it, place the layout and keys, switch the window to Desk
./desk-try.sh --remove   # undo all of it and switch back to the layout from before
```

| Flag | Does |
|---|---|
| none | Link and check only; the window stays where it is |
| `--switch` | Also switch the window to Desk |
| `--demo` | Switch, and show the synthetic world from the prototype (`herdr-app do gh44-desk.demo:off` leaves it) |
| `--reload` | After an edit: relink and reload (hot reload does not follow links) |
| `--remove` | Remove the mod link, the layout, the two key sections (after a backup) and the `omnia-task` link, and switch back |

`HERDR_APP_HOME` points it at another app home. The hc docs Desk creates (`omnia.views`, `omnia.task.*`) stay after `--remove`: `gh44-omnia` does not read them.

### Morning checks

Desk was built overnight on a locked screen: render scenes showed only the demo world, and no real pointer or key reached the window. These checks need an unlocked screen and real agents (from [06-spike-results.md](docs/redesign/06-spike-results.md); the number after each is its change there).

Install and window:

- [ ] `herdr-app check gh44-omnia/mods/gh44-desk` passes on an idle machine; under load it can say "interrupted" (198).
- [ ] `./desk-try.sh --switch`: the sidebar lists the real spaces, teams, terminals with port chips, worktrees with `↓n`; the filter's Status › Recently closed lists closed agents and a closed row reopens (49).
- [ ] `docs/redesign/spikes/c12/pointer-check.sh` passes; on FAIL set `IS_TABROW_DROP` to `false` in `model/drop.js` (166).
- [ ] Settings › Appearance › Theme flips the real window (85).
- [ ] ⌘W a tab in the light theme: the toast shows "Closed the tab. …" with Undo (199). Hold a tab's × for 0.3 seconds: its agents end, with Undo.
- [ ] ⌘B both ways: the traffic lights clear the first tab, a dragged sidebar width comes back after a collapse (93).
- [ ] `./desk-try.sh --remove` puts the window back on `gh44-omnia` with its keys as before.

Sidebar:

- [ ] Click a paneless sub agent's row and type: the keys reach that sub agent; if not, take the Q4 fallback (28).
- [ ] Click a terminal row and type in it, click Open on one with a port, then a team tab brings its agent back on the stage (118).
- [ ] Right-click a row: Rename (the pane title changes), Pin, Stop a working sub agent and Undo, Close a lone agent and Undo, Restart a dev server (124).
- [ ] ⇧F10 on a row, pick Open, type: the keys reach the stage agent (135).
- [ ] Tab or a click on a group head puts the keyboard in the tree; ↑↓←→, Home, End, letters, ↵, Space, F2, ⇧F10 and esc work; ⌘-click two agents, Close, Undo (138).
- [ ] Click a lead's count, or the chevron that takes its time's place under the pointer: its sub agents show, the chevron hides them, the stage stays; a click beside it opens the lead; ← and → on its row fold and open it too.
- [ ] ⌘K, type `is:needs ` (a pick) and `theme`, esc, click a chip and pick in its list, its × clears it, scroll the chips sideways, ↵ in Name contains opens the first agent (151).
- [ ] Make a view with a rule in the editor, restart Herdr, see it come back and fill itself (160).
- [ ] ⌘-click two agents and drag one: both dim, the hint counts them, both move, and one Undo takes both back; in Merged also an agent with a terminal.
- [ ] Drag a solo agent onto a lead and out again, file one into a view section, drop one on the tab row, reorder two tabs, Undo each (169).
- [ ] Filter Status › Needs you, Save as view…, name it; Quick view of a team, Keep, ⌥4; drag a row onto the Agents header and name it (175).

Canvas:

- [ ] A real team's tiles show its last lines (54).
- [ ] ⌥←→, ⌥↑↓ and ⌘⇧A from a focused terminal and from the sidebar; typing after a refocus reaches the stage member (83).
- [ ] Allow once on a real sub agent's tile: its prompt goes (67, 108).
- [ ] Click a tile, ⌘1 and ⌘2, ⌘⇧L: each flies or crossfades once with no flicker left (186).

## Develop

```sh
git clone https://github.com/gentrithalili1/gh44-omnia.git && cd gh44-omnia
./install.sh   # links the mods, edits are live; ./reload.sh reloads
node --test tests/*.test.js
```

Release: bump `OMNIA_VERSION` in `gh44-omnia/mods/gh44-omnia/version.js`, merge, tag `v<version>`.
