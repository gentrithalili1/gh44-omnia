<p align="center"><img src="docs/banner.png" alt="gh44-omnia: tickets, code and agents in one window"></p>

# gh44-omnia

**Your tickets, your code and the agents that work on them, in one Herdr window. Pick a ticket, start a skill, and watch the agent do it in the right worktree.**

You jump between Linear, GitHub, a terminal per repo and a Claude tab per task, and you lose track of what runs where. gh44-omnia is a setup for the [Herdr app](https://herdr.dev) that puts it all in one layout. The **Omnia panel** lists your Linear tickets and GitHub PRs; each row starts its skill as a Claude agent in the ticket's worktree and shows how it goes. The **On-call** tab watches Sentry while you are on call and only tells you about the issues in your domain, with an AI report and a suggested fix. Repo skills, the gh44 themes and the gh44-brain skills are one click away, and it updates itself.

<p align="center"><img src="docs/hero.png" alt="The gh44-omnia layout: spaces and worktrees, agents with a lead and its team, terminals with their ports, a Claude agent planning a ticket and the Omnia panel's GitHub tab"></p>

## Omnia panel

One window for the whole loop: the work to do (Linear tickets, GitHub PRs), the code (spaces and worktrees), and the agents that work on it. Each ticket or PR is linked to a skill, and the skill runs as an agent in the right place.

The layout's **Omnia panel** (the `gh44-omnia` mod) lists your tickets and PRs. Each row has a button that starts its skill in a new Claude tab, in the ticket's worktree. The agent shows up in the sidebar, and the row shows its status.

Pick the skills in the panel's ⚙ settings: your own, or the gh44 ones from [gh44-brain](https://github.com/gentrithalili1/gh44-brain). A row without an installed skill shows `open`, which opens the PR or ticket.

The **GitHub** tab shows the PRs of the active space's repo. Click the repo name above the list, or run **Switch GitHub repo** from the command palette, to pick any repo your open spaces work in. **Back to** returns to the active space's repo. Turn off **Follow the active space** in ⚙ settings › GitHub to keep the picked repo when you switch spaces.

A repo can bring its own skills. With a terminal in the repo focused, **+ Add action** also lists the repo's `.claude/skills` and `.claude/commands/*.md`, tagged with the repo's name. Rows offer a repo skill, its key and its case default only while that repo is focused.

The **Overview** tab follows the focused agent. Its header shows two lines under the tab and branch. The goal comes from one haiku run over your last prompts, made again only when the task changes. The live line, made without AI, says what the agent does this moment ("Editing context/view.js", "Running tests", "Waiting on omnia-rule-hook"), the question it needs you for, or "Idle · last: ..." with what it finished. A spinner shows only while it works. Below it are your prompts and the agent's links.

## Terminals

The sidebar's **Terminals** list, under Agents, shows every terminal that is not an agent, in any space: the ones running a program in front of their shell (a dev server, docker, a watcher) and the idle ones at their prompt. Each row shows the space and the ports the program listens on: click a port to open `localhost` in the browser, the row to jump to its tab, or right-click › Stop to press ctrl+c. Ports are read on this computer only. The menu beside the title groups them by space, status or machine, with folding groups and Collapse all; the + beside it opens **Run script**: the `package.json` scripts of the shown space's project (the focused folder's package and the ones above it), recently run first, with a filter. A click runs one with the project's package manager in a new tab named after it. In By space and By machine, drag a terminal between two terminals of its space to put it there; it can't leave its space, and By status keeps its own order.

Spaces, Agents and Terminals fold to their header with the chevron beside their name.

Drag a row to reorder it, in each list. **Spaces**: a checkout moves among the checkouts of its machine and takes its worktrees along; a worktree moves only among its checkout's worktrees. **Agents**: in By space, By lead and By machine, drop an agent between two agents of its own group to put it there; drop it on a lead to move it under that lead, or on a group header to take it out. By status keeps its recency order, and a custom view keeps its sections' own order. The agents and terminals order is an `omnia.rank` label on each terminal, so it stays as long as the terminal does.

### Agent views and Recently closed

The view menu beside **Agents** groups agents By status, By space, By lead or By machine, or by a **custom view** of your own. **+ New view…** makes one: name its sections, give each a color and nest them up to 3 levels (a section, its subsection and theirs). Drag an agent into a section, or right-click › Move to section; ⌃1 to ⌃9 pick the first nine views. **Edit view**, the pen beside a view in the menu, renames, recolors, reorders and deletes sections. An agent's section is a label on its terminal, so it stays across restarts.

**Recently closed**, in the same menu, lists the last 5 Claude agents closed in the past day, a closed lead with its team. Reopen resumes the session in its old tab. Every close also gets a toast with Undo (⌘Z) for 8 seconds.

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

### Omnia icons

⚙ settings › General › Sidebar › **Omnia icons** (off by default) draws every agent's state the same way, whatever its program: in the agents list, the tab bar, the spaces list and the needs-you tile. Two styles:

- **Minimalist** (default): a solid status disc that reads at the sidebar's 16px. A muted ring (idle), a blue arc spinning around a dot (working), a pulsing orange disc with a ! (needs you), a green disc with a check (done), a red disc with an x (error), a dashed ring (closed).
- **Astronaut**: a small Pilot with a round white helmet, a navy visor and a periwinkle suit. Its face and one solid badge bottom right, set in a cutout of the helmet, show its state: still with open eyes, no badge (idle), eyes down on the work with a blue spinning badge (working), wide eyes, hopping, with an orange ! (needs you), happy ^^ eyes and a green check until you look (done), >< eyes, head tilted and jittering, with a red x (error), idle's face in greys with a gray minus, still (closed). A sub-agent is the same Pilot without its suit.

A lead wears a gold crown in both styles. A space's mark is a rounded square in its color with a white mark for its loudest live agent (needs you, error, working, done, idle, or none without agents): a ring in Minimalist, the same ring on a navy console screen in Astronaut. The other marks become a plain set: laptop and server for machines, a git branch for worktrees, git-style PR icons, a terminal for shells, a crown for Leads, a crossed-out crown for No lead, and link, ticket and thread icons. Off, every icon is as before. `herdr-app do gh44-omnia.omnia-icons` flips it.

**Preview…**, beside the switch, opens the Omnia icons dialog, where you pick the style (Minimalist or Astronaut); it applies at once. The dialog shows every state as an agent, a lead and a sub-agent, a list sample and the other icons. `herdr-app do gh44-omnia.omnia-icons-preview` opens it; `herdr-app do gh44-omnia.settings-icons` opens General at the Sidebar section.

The art is in `gh44-omnia/mods/gh44-agents/icons/omnia/`: after editing a master `.svg`, `node tools/size-omnia-icons.mjs` redraws its per-size copies (stroke widths kept constant across sizes).

## On-call

The **On-call** tab watches Sentry in the background and notifies you only about issues in your domain, each with an AI report and a suggested fix. Set it up in ⚙ settings › On-call. See [gh44-omnia/mods/gh44-omnia/oncall](gh44-omnia/mods/gh44-omnia/oncall/README.md).

## Install

Tell your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: herdr.dev/layouts/gentrithalili1/gh44-omnia
```

It copies the layout and mods, merges the Omnia keys (asking before it replaces one of yours) and switches to the layout. Your own layout stays; `ctrl-shift-l` switches back. Then:

1. Log in to GitHub with `gh auth login` for the GitHub tab.
2. Add a Linear API key in the Omnia panel's ⚙ settings › Linear for the Linear tab.
3. Pick the skills each row runs in ⚙ settings, or install the gh44 ones from ⚙ › General › gh44 setup.

### From a clone

With the Herdr app open, `./setup.sh` does the same in the terminal and asks for the rest:

1. **Checks** what Omnia needs: the Herdr app open, `jq` and `git`, then `gh` (logged in), `claude`, `curl` and Node 22+, each only turning its part off when missing.
2. **Installs** a copy of the mods and the layout, and adds the Omnia keys to your `keys.json`. A key you bound in the Omnia layout stays yours unless you say otherwise; the old file is kept as `keys.json.bak-<time>`.
3. **Asks** which tabs to show, whether the Omnia sidebar is on, and which skills the GitHub and Linear rows offer, from `~/.claude/skills`.
4. **Connects**, if you want, Linear (API key) and Sentry (token, org and projects) for On-call. Keys are typed hidden, checked first and kept in `~/.config/herdr-app/hub/`.

Run it again any time: each question starts from what is set. `--yes` asks nothing and keeps what is set. It runs in macOS's bash and Git Bash on Windows.

### Needs

- [Claude Code](https://claude.com/claude-code) (`claude` on the PATH): every row starts a skill with it.
- [GitHub CLI](https://cli.github.com) (`gh`), logged in.
- Optional: a Linear API key, a Sentry token for On-call, [gh44-brain](https://github.com/gentrithalili1/gh44-brain) for the gh44 skills, [gh44-theme](https://github.com/gentrithalili1/gh44-theme) for the `gh44-dark` and `gh44-light` themes.

### Updates

The panel checks for a new release once a day. When one is out, a notification says so and ⚙ settings › General › gh44-omnia shows an **Update** button. It replaces the mods; your layout, keys and settings stay as they are.

## Develop

With the Herdr app open:

```sh
git clone https://github.com/gentrithalili1/gh44-omnia.git
cd gh44-omnia
./install.sh
```

It runs `./setup.sh --dev`: it links the mods from `gh44-omnia/mods`, so edits are live (`./reload.sh` reloads them), and installs the full keys, settings, gh44 themes and layout, then asks the same questions. Your old files are kept as `<name>.bak-<time>`. A linked install updates with `git pull`. `./uninstall.sh` removes it.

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
| `gh44-omnia/mods/` | `gh44-omnia` (Omnia panel), `gh44-spaces`, `gh44-agents` and `gh44-running` (the sidebar: spaces, agents and leads, running dev servers), `gh44-omnia-tabs` (tab bar), `gh44-pane` (pane headers), `gh44-toasts` (notifications) |
| `gh44-omnia/bin/` | Agent commands linked into `~/.local/bin`: `omnia-child` (a lead's child agent, a pane in its tab), `omnia-row` (gives a lead's child panes equal widths; `omnia-child` runs it), `omnia-work` (New agent's Auto: a worktree space in a repo from your repos folder), `omnia-team` (prints the live agents a lead leads), `omnia-alert` (a child's Stop hook: a one-line alert to its lead; `omnia-child` passes it) and `omnia-rules` (the rules hook) |
| `gh44-omnia/rules/` | The `omnia-agents.md` rule for agents in Herdr. `omnia-rules` prints it as a SessionStart hook that setup adds to `~/.claude/settings.json`; it runs only in Herdr (`HC_TERMINAL_ID` set) |
| `gh44-omnia/mods/gh44-agents/lead-brief.md` | What a lead is told the moment it becomes one: delegate every piece to a child, report as a table |
| `gh44-omnia/keys.json` | The Omnia keys: cmd-1/2/3/4, cmd-w |
| `gh44-omnia/RECIPE.md`, `preview.png` | The gallery brief and card |
| `keys.json`, `settings.json` | Full keys and settings, for `install.sh` |
| `setup.sh`, `setup/` | The terminal setup: checks, install, settings and connections |
| `install.sh`, `uninstall.sh` | `setup.sh --dev` (link the setup on this machine), and remove it |
| `sync.sh` | Copies the live layout, keys and settings back here |
| `reload.sh` | Reloads the linked mods |
| `docs/` | Banner, screenshots and the gallery card's source |
| `tests/` | `node --test tests/*.test.js` |

## Screenshots

Made-up data from demo mode: `herdr-app do gh44-omnia.demo-on`, then `./reload.sh` (`gh44-omnia.demo-off` to leave). It fills the Omnia panel and the sidebar (Spaces, Agents, Terminals) with a fictional team, so nothing real shows. The tab bar and the terminals stay real.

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
