<p align="center"><img src="docs/banner.png" alt="gh44-omnia: tickets, code and agents in one window"></p>

# gh44-omnia

**Your tickets, your code and the agents that work on them, in one Herdr window. Pick a ticket, start a skill, and watch the agent do it in the right worktree.**

You jump between Linear, GitHub, a terminal per repo and a Claude tab per task, and you lose track of what runs where. gh44-omnia is a setup for the [Herdr app](https://herdr.dev) that puts it all in one layout. The **Omnia panel** lists your Linear tickets and GitHub PRs; each row starts its skill as a Claude agent in the ticket's worktree and shows how it goes. The **On-call** tab watches Sentry while you are on call and only tells you about the issues in your domain, with an AI report and a suggested fix. Repo skills, the gh44 themes and the gh44-brain skills are one click away, and it updates itself.

## Omnia panel

One window for the whole loop: the work to do (Linear tickets, GitHub PRs), the code (spaces and worktrees), and the agents that work on it. Each ticket or PR is linked to a skill, and the skill runs as an agent in the right place.

The layout's **Omnia panel** (the `gh44-omnia` mod) lists your tickets and PRs. Each row has a button that starts its skill in a new Claude tab, in the ticket's worktree. The agent shows up in the sidebar, and the row shows its status.

Pick the skills in the panel's ⚙ settings: your own, or the gh44 ones from [gh44-brain](https://github.com/gentrithalili1/gh44-brain). A row without an installed skill shows `open`, which opens the PR or ticket.

A repo can bring its own skills. With a terminal in the repo focused, **+ Add skill** also lists the repo's `.claude/skills` and `.claude/commands/*.md`, tagged with the repo's name. Rows offer a repo skill, its key and its case default only while that repo is focused.

### Home

The **Home** tab, first in the panel, shows what needs you on your GitHub PRs and Linear issues, **Now** and **Today**. A background watcher checks your open PRs and your review requests in every repo (new comments and reviews, changes requested, approvals, failing checks, conflicts, merges) and your open Linear issues (comments, state changes and description edits by others, new assignments). A cheap AI call decides per change whether it needs you, how soon, and which of your skills fits; each row's button runs that skill. Switch it on in ⚙ settings › General › AI (**Watch my work**). See [gh44-omnia/mods/gh44-omnia/brain](gh44-omnia/mods/gh44-omnia/brain/README.md).

With the watcher on, the GitHub and Linear rows use the AI's pick too: when no case rule fits, a row's button runs the skill the model picked, with a violet dot and the model's reason under the title. A violet line over each list sums up what needs you there. Switch it off per case with **Let the model pick** in the case editor.

## Running

The sidebar's **Running** list, under Agents, shows every terminal that runs a program in front of its shell (a dev server, docker, a watcher), in any space. Each row shows the space and the ports the program listens on: click a port to open `localhost` in the browser, the row to jump to its tab, or the stop button to press ctrl+c. Idle shells and agents stay out. Ports are read on this computer only.

Its **Scripts** view lists the `package.json` scripts of the shown space's project: the focused folder's package and the ones above it, recently run first, with a filter. The play button runs a script with the project's package manager in a new tab named after it. Running shows by default while something runs; otherwise Scripts does.

Spaces, Agents and Running fold to their header with the chevron beside their name.

## On-call

The **On-call** tab watches Sentry in the background and notifies you only about issues in your domain, each with an AI report and a suggested fix. Set it up in ⚙ settings › On-call. See [gh44-omnia/mods/gh44-omnia/oncall](gh44-omnia/mods/gh44-omnia/oncall/README.md).

## Slack

The **Slack** tab, after On-call, shows what Slack says about you and your work: mentions, DMs, and messages in the channels you pick that link to your PRs or Linear issues (a deploy bot's failure on your PR counts). The same watcher reads them; the AI sorts them into About your work, Asks you, Reports a problem, Decided and FYI, and picks an action: the linked item's skill, a drafted reply, the fact handed to the agent on the item, or open in Slack. The ones that need you show on Home too, and what was decided shows in the PR's or issue's details. Paste a Slack user token in ⚙ settings › Slack. Kept messages go to the model you picked. See [gh44-omnia/mods/gh44-omnia/brain](gh44-omnia/mods/gh44-omnia/brain/README.md#slack).

## Calendar

The **Calendar** tab, after Slack, shows today and tomorrow from your calendar, each event with the action that fits: the standup opens a Claude tab that drafts your update from what changed on your PRs, issues and agents since the last one; a meeting that names your tickets or PRs runs the first one's skill; one with notes or a call opens them. Free blocks of an hour or more between meetings suggest your top Todo or In Progress issue. Meetings about to start show on Home, a toast reminds you 10 minutes before, and while you are in a meeting the panel holds its other toasts and shows them as one summary after. Paste your calendar's secret iCal address in ⚙ settings › Calendar. See [gh44-omnia/mods/gh44-omnia/brain](gh44-omnia/mods/gh44-omnia/brain/README.md#calendar).

## Install

Tell your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: herdr.dev/layouts/gentrithalili1/gh44-omnia
```

It copies the layout and mods, merges the Omnia keys (asking before it replaces one of yours) and switches to the layout. Your own layout stays; `ctrl-shift-l` switches back. Then:

1. Log in to GitHub with `gh auth login` for the GitHub tab.
2. Add a Linear API key in the Omnia panel's ⚙ settings › Linear for the Linear tab.
3. Pick the skills each row runs in ⚙ settings, or install the gh44 ones from ⚙ › General › gh44 setup.

### Needs

- [Claude Code](https://claude.com/claude-code) (`claude` on the PATH): every row starts a skill with it.
- [GitHub CLI](https://cli.github.com) (`gh`), logged in.
- Optional: a Linear API key, a Sentry token for On-call, a Slack user token for the Slack tab, a calendar's secret iCal address for the Calendar tab, [gh44-brain](https://github.com/gentrithalili1/gh44-brain) for the gh44 skills, [gh44-theme](https://github.com/gentrithalili1/gh44-theme) for the `gh44-dark` and `gh44-light` themes.

### Updates

The panel checks for a new release once a day. When one is out, a notification says so and ⚙ settings › General › Updates shows an **Update** button. It replaces the mods; your layout, keys and settings stay as they are.

## Develop

With the Herdr app open:

```sh
git clone https://github.com/gentrithalili1/gh44-omnia.git
cd gh44-omnia
./install.sh
```

It links the mods from `gh44-omnia/mods`, so edits are live (`./reload.sh` reloads them), and installs the full keys, settings and layout. Your old files are kept as `<name>.bak-<time>`. A linked install updates with `git pull`. `./uninstall.sh` removes it.

### Release

1. Bump `OMNIA_VERSION` in `gh44-omnia/mods/gh44-omnia/version.js`.
2. Merge to `main`, then tag it: `git tag v<version> && git push origin v<version>`.
3. Gallery installs see the update within a day.

The gallery card is `gh44-omnia/preview.png`, rendered from `docs/preview.html` with `docs/render-preview.sh`. The gallery reads `gh44-omnia/RECIPE.md` and lists the repo through its `herdr-layout` topic.

## What's here

| Path | What |
| --- | --- |
| `gh44-omnia/` | The gallery entry, laid out like `~/.config/herdr-app` |
| `gh44-omnia/layouts/gh44-omnia.json` | The layout |
| `gh44-omnia/mods/` | `gh44-omnia` (Omnia panel), `gh44-spaces`, `gh44-agents` and `gh44-running` (the sidebar: spaces, agents and leads, running dev servers), `gh44-omnia-tabs` (tab bar), `gh44-toasts` (notifications) |
| `gh44-omnia/keys.json` | The Omnia keys: cmd-2/3/4, cmd-w |
| `gh44-omnia/RECIPE.md`, `preview.png` | The gallery brief and card |
| `keys.json`, `settings.json` | Full keys and settings, for `install.sh` |
| `install.sh`, `uninstall.sh` | Link the setup on this machine, and remove it |
| `sync.sh` | Copies the live layout, keys and settings back here |
| `reload.sh` | Reloads the linked mods |
| `docs/` | Banner, screenshots and the gallery card's source |
| `tests/` | `node --test tests/` |

## Screenshots

Made-up data from demo mode (`herdr-app do gh44-omnia.demo-on`, then `./reload.sh`; `gh44-omnia.demo-off` to leave).

<table>
  <tr>
    <th>GitHub</th>
    <th>Linear</th>
    <th>On-call</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/omnia-github.png" alt="GitHub tab: PRs grouped by whose move it is, a merged worktree note and an agent working on a PR" width="240"></td>
    <td align="center"><img src="docs/omnia-linear.png" alt="Linear tab: tickets by status, each with its next skill or its running agent" width="240"></td>
    <td align="center"><img src="docs/omnia-oncall.png" alt="On-call tab: Sentry issues the AI reported, held and ignored" width="240"></td>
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
