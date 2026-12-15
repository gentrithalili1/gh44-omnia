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

## Develop

```sh
git clone https://github.com/gentrithalili1/gh44-omnia.git && cd gh44-omnia
./install.sh   # links the mods, edits are live; ./reload.sh reloads
node --test tests/*.test.js
```

Release: bump `OMNIA_VERSION` in `gh44-omnia/mods/gh44-omnia/version.js`, merge, tag `v<version>`.
