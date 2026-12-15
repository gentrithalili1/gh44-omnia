<p align="center"><img src="docs/banner.png" alt="gh44-omnia: tickets, code and agents in one window"></p>

# gh44-omnia

**Tickets, code and the agents that work on them, in one [Herdr](https://herdr.dev) window.** Pick a ticket or PR, start a skill, and watch a Claude agent do it in the right worktree.

<p align="center"><img src="docs/hero.png" alt="The gh44-omnia layout: spaces and worktrees, agents with a lead and its team, terminals with their ports, a Claude agent planning a ticket and the Omnia panel's GitHub tab"></p>

## Features

- **Omnia panel**: Linear tickets and GitHub PRs, each row starts its skill as an agent in the ticket's worktree and shows its status.
- **Overview**: the focused agent's goal, what it does right now, your prompts and its links.
- **On-call**: watches Sentry and only flags issues in your domain, with an AI report and a suggested fix ([docs](gh44-omnia/mods/gh44-omnia/oncall/README.md)).
- **Agents**: grouped by status, space, lead, machine or your own custom views. Leads with child agents, Recently closed with undo.
- **Terminals**: every non-agent terminal with its ports, plus a Run script picker for `package.json` scripts.
- **Spaces**: repos and worktrees across machines, drag to reorder.
- **Omnia icons**: one look for every agent state, Minimalist or Astronaut.
- **Self-updating**: checks for a new release once a day.

## Screenshots

<table>
  <tr>
    <th>Sidebar</th>
    <th>New agent</th>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/sidebar.png" alt="Sidebar: spaces with worktrees and a second machine, agents by status with a lead and its team, terminals with their ports" width="240"></td>
    <td align="center" valign="top"><img src="docs/new-agent.png" alt="New agent box: the task, then machine, repo, checkout and agent type, and recent repos" width="460"><br><br><img src="docs/omnia-icons.png" alt="Omnia icons: every agent state as a lead, an agent and a sub-agent, in the Astronaut style" width="320"></td>
  </tr>
</table>

<table>
  <tr>
    <th>Overview</th>
    <th>GitHub</th>
    <th>Linear</th>
    <th>On-call</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/omnia-overview.png" alt="Overview tab: the focused agent's goal, live line, prompts and links" width="190"></td>
    <td align="center"><img src="docs/omnia-github.png" alt="GitHub tab: PRs grouped by whose move it is, a merged worktree note and an agent working on a PR" width="190"></td>
    <td align="center"><img src="docs/omnia-linear.png" alt="Linear tab: tickets by status, each with its next skill or its running agent" width="190"></td>
    <td align="center"><img src="docs/omnia-oncall.png" alt="On-call tab: Sentry issues the AI reported, held and ignored" width="190"></td>
  </tr>
</table>

<table>
  <tr>
    <th>Custom view</th>
    <th>Recently closed</th>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/agents-custom-view.png" alt="Agents in a custom view: nested, colored sections with agents sorted into them and a lead with its team" width="300"></td>
    <td align="center" valign="top"><img src="docs/agents-recently-closed.png" alt="Recently closed: today's closed agents, a lead with its agent nested under it, and when each closed" width="300"></td>
  </tr>
</table>

<table>
  <tr>
    <th>General settings</th>
    <th>GitHub settings</th>
    <th>Linear settings</th>
    <th>On-call settings</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/settings-general.png" alt="General settings: tabs, rows, gh44 setup and uninstall" width="180"></td>
    <td align="center"><img src="docs/settings-github.png" alt="GitHub settings: skills and what each kind of PR suggests" width="180"></td>
    <td align="center"><img src="docs/settings-linear.png" alt="Linear settings: API key, skills and what each kind of ticket suggests" width="180"></td>
    <td align="center"><img src="docs/settings-oncall.png" alt="On-call settings: Sentry token, org, projects, repo profile and domain" width="180"></td>
  </tr>
</table>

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
