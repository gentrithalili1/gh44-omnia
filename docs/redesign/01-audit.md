# Omnia redesign, phase 1: discovery and audit

Read-only audit of the current system, for the standalone Omnia redesign. Covers this repository (branch `omnia-v2`), `gh44-brain`, `gh44-omnia-spikes`, `gh44-theme` and the Herdr app with herdr-core (`hc`).

Paths without a prefix are relative to `gh44-omnia/` in this repository. `RECIPE.md` is the full behavior spec of the shipped product. This audit summarizes it and adds what the code and the platform show.

## 1. The platform: Herdr and herdr-core

| Piece | Where | What it is |
|---|---|---|
| Herdr app | `/Applications/Herdr.app`, CLI `~/.local/bin/herdr-app`, home `~/.config/herdr-app` | Native desktop window (Rust, GPUI). Shows spaces, tabs, panes. One client of herdr-core. Control socket `~/.config/herdr-app/herdr-app.sock`, driven by `herdr-app do <command>` |
| herdr-core | `~/.local/share/herdr-core/current`, CLI `hc` (v0.1.23) | Daemon that owns every terminal (PTY + Ghostty VT). Terminals outlive the window. JSON-RPC 2.0 on `~/.local/state/herdr-core/default/default.sock`, or over stdio with `hc connect`. `hc schema` prints the full OpenRPC spec |
| Mod runtime | `~/.config/herdr-app/mods/*`, types in `herdr.d.ts`, `gpui-kit.d.ts` | JavaScript that describes native GPUI elements. No HTML, CSS, webview, Node APIs or `setTimeout`. A mod cannot import another mod |
| Layouts | `~/.config/herdr-app/layouts/*.json` | The whole window as a tree of blocks. A block holds a mod, `{terminal:"t7"}`, `{tab:"active"}` or `{agent:"focused"}`. Root `"titlebar":"none"` lets a layout draw its own title bar |
| Worktrees | `~/.herdr/worktrees/<repo>/<branch>` | Where `omnia-work` and the New agent box create worktrees |

The live install symlinks `~/.config/herdr-app/mods/gh44-*` to the main checkout `~/Code/Gentrit/gh44-omnia`, not to this worktree.

## 2. How Omnia integrates with Herdr today

Omnia is not one app. It is a Herdr layout (`layouts/gh44-omnia.json`) plus 7 mods, 7 shell CLIs, a SessionStart rules hook and a Claude Code plugin. The "Omnia tab top right" is the planet button in the tab bar (`mods/gh44-omnia-tabs`), which opens the **Omnia panel** in a 497px side stack next to Herdr's own Files and Changes panels.

| Part | Path | Lines | Role |
|---|---|---|---|
| Omnia panel | `mods/gh44-omnia` | ~22k | Tabs GitHub, Linear, On-call, Overview, Review. Also every dialog: settings, gh44 setup, icons, case editor, row details |
| Agents list | `mods/gh44-agents` | ~9.3k | Agents grouped by status, space, lead, machine or custom view. Leads and children, drag to re-parent, recently closed, New agent box (⌘⇧N) |
| Spaces list | `mods/gh44-spaces` | ~2.7k | Fork of Herdr `spaces` (573): machine headers, colors, worktrees nested under checkouts, behind-count |
| Terminals list | `mods/gh44-running` | ~2.2k | Non-agent terminals with ports (`ps` + `lsof`) and package.json scripts |
| Tab bar | `mods/gh44-omnia-tabs` | ~1k | Fork of Herdr `tabs`: panel toggles, close confirm |
| Pane header | `mods/gh44-pane` | ~0.85k | Fork of `sheet-pane` (94): crown, branch, context tokens |
| Toasts | `mods/gh44-toasts` | ~0.2k | Notification stack with Undo |
| CLIs | `bin/omnia-{work,child,team,row,alert,rules,lib.sh}` | | Agent start, children, team lookup, lead layout, alerts, rules hook |
| Claude plugin | `claude-mods/gh44-agent-session` | ~1.1k | Redraws Claude Code's own conversation (prompt and reply bands) |
| Rules | `rules/omnia-agents.md`, `rules/omnia-terminals.md` | | Injected into every Claude session in Herdr via `bin/omnia-rules` |

## 3. Tech stack and rendering

- Plain JavaScript (no TypeScript, no build step), gpui-kit retained `View` classes with fluent builders (`div().flex().child(...)`), not JSX. Loop: `init` → `render` → `cx.notify()`, timers via `cx.timer.every`.
- The panel is one god class: `mods/gh44-omnia/main.js:152` (`Hub`), with methods spread in by `mixins.js` from `panel-data.js`, `commands.js`, `menu-view.js`, `github-view.js`, `linear-view.js`, `cleanup.js`.
- Routing: `shared("omnia.tab")` switch (`main.js:1136-1149`). Dialogs reopen the same mod through `openOverlay({mod, props})` and branch on `props()` (`main.js:160-240`, about 12 modes).
- Commands: endless `nextCommand()` loop (`main.js:291-301`) dispatched in `commands.js:126-235`.
- Cross-mod messaging: `shared()` keys polled by timers (`omnia.agents.request` every 250ms, `gh44-agents/main.js:73`) and module-level `pending` objects.
- Tests: `node --test tests/*.test.js`, 57 files, pure logic only (leads, groups, views, closed, triggers, row-action, settings, context, review, oncall, CLIs).
- Node services run as hc terminals: On-call (`oncall/service/main.mjs`), Overview headline (`context/service/headline.mjs`).

## 4. Feature map

### Agent lifecycle and execution

| Step | How | Ref |
|---|---|---|
| Start, plain | `run("tab.new", {argv:["claude"], task})` or `space.new` | `gh44-agents/starts.js:57-63` |
| Start, new work | `omnia-work --repo <repo\|auto> [--pr N] [--lead] -- "<task>"`: worktree via `make_worktree`, then `hc run --bg --keep --no-parent --label herdr.space=… --label herdr.tab=…` (unknown ids make Herdr open a new space). `--repo auto` asks Haiku. Claude always runs `--permission-mode auto` | `bin/omnia-work:44-109`, `bin/omnia-lib.sh:10,100,125` |
| Start, child | `omnia-child --name <n> "<task>"`: `hc run --bg --keep` in the lead's space and tab, label `omnia.n`, bumps lead's `omnia.children`, renames pane `<n> · <name>`, sends the lead brief on the first child, starts an `omnia-row --watch` layout watcher | `bin/omnia-child:21-113` |
| Name | Task names the tab at once, Haiku renames it seconds later | `starts.js:178-185` |
| Status | Claude reports via OSC 7501 → hc `status {state, kind, msg, progress}` → Herdr `agents()`. Omnia patches it: "N shells still running" counts as idle (`leads.js:53-55`), done and idle merge (`main.js:381-394`) | |
| Child reports | Stop and permission hooks run `omnia-alert`, which types `[omnia] child <name> (<addr>) done\|blocked\|needs-permission: <last line>` into the parent with `hc send`. "Blocked" = reply ends in `?` | `bin/omnia-alert:31,45-51` |
| Close and reopen | Recently closed polls `hc ls --all` every 5s, keeps the last 5 in 24h; reopen runs `claude --resume <revive.session>` with `hc run` and restores labels | `closedList.js`, `closed.js:22-192` |
| Session id | `omnia-rules` sets `revive.agent/session/cwd/flags` labels at SessionStart | `bin/omnia-rules:17` |

### Leader and child relationships

- hc parent is set once at start. Omnia overlays labels: `omnia.role=lead`, `omnia.lead=<addr|none>` (drag re-parent), `omnia.children` (counter), `omnia.n`, `omnia.name`, `omnia.rank[.<view>]`, `omnia.section.<view>`, `link.ticket|pr|slack` (`gh44-agents/stores.js:7-35`).
- Tree: `getParentOf` = label else hc parent (`leads.js:32`), `readModel` recursive (`common.js:93-134`).
- Lead contract: `gh44-agents/lead-brief.md` (never do the work, delegate with `omnia-child`, `hc wait --children`, flat status lines with `http://omnia.localhost/agent/<addr>` links handled by `link.js`).
- Lead tab layout: `omnia-row` rewrites Herdr's `herdr-app` hc doc with jq and `doc.set` retries (`bin/omnia-row:28-146`).
- Drag to re-parent sends notes to the agent, old lead and new lead (`leads.js:109-167`). Pane stays in its tab (Herdr cannot move panes across tabs).

### Sessions and terminal output

- Terminal is Herdr's native pane. Omnia cannot draw inside it (proved by `gh44-omnia-spikes/read-view`).
- Look of the conversation is changed inside Claude Code by the `gh44-agent-session` plugin: `ui.render` overrides for messages, tools, spinner (`claude-mods/gh44-agent-session/hooks/register.tsx:337-780`), config from `hub/agent-session.json` polled every 1.5s, presets Quiet, Balanced, Clear (`mods/gh44-omnia/agent-session.js`). Pure parsing in `conversation.js` (`<hc from>`, child reports, tool summaries).
- Pane header reads the Claude transcript every 10s for context size (`gh44-pane/context.js`).

### Agent sections and custom views

- Built-in groupings: status, space, lead, machine (`groupAgents.js:40-55`).
- Custom views: `shared("agents.views")` = `{views:[{id,name,sections:[{id,name,color,parentId}]}]}`, sections nest 3 deep; membership is the `omnia.section.<viewId>` label, order `omnia.rank.<viewId>` (`views.js:1-25`, editor `viewSheet.js`).

### Overview (panel tab `context`)

- Follows the focused agent: AI goal headline, live line (current tool, wait or question), your prompts (click pages the terminal up with PgUp), linked PR, ticket, docs, Slack (`context/view.js`, `context/client.js`).
- Sources in order: `link.*` labels, then regex over the transcript (prompts, `gh pr create`, github.com URLs), then branch name matching (`context/transcript.js:123-153`).
- Transcript lookup scans `~/.claude/sessions/*.json` and matches `HC_TERMINAL_ID` through `ps eww` every 30s (`client.js:55-65`), though the `revive.session` label already has the id.
- Headline: `claude -p --model claude-haiku-5-5` on hash change of branch, ticket and prompts (`context/service/headline.mjs:19-23`).
- Cadence: transcript 3s, linked PR or ticket 5 min, panel tick 1s.
- Why it feels unstable: re-targets on every focus change, scraped links include any URL a tool printed, headline swaps in late, no task or progress model behind it (only "what this one agent does now").

### Changes (panel tab `review`)

- Diff of the focused agent's worktree, scope "agent" (files its transcript Edit and Write calls touched) or "all" (`review/agent.js:8-16`).
- Per-hunk stage, unstage, discard, undo with `git apply`; commit staged with soft-reset undo; "Open PR" sends `/gh44-create-pr` (`review/client.js:28-256`, `review/commit.js:13`).
- Inline comments and rejected hunks go to the agent with `hc send`, queued while it works (`review/view.js:951`, `review/feedback.js:15`).
- Overlaps Herdr's own `changes` mod, which the layout also ships behind ⌘3 (`review/view.js:3`).

### Tasks

There is no task entity. A "task" is today one of: the agent's first message, the `link.ticket` label, a Linear row, or the AI headline. Nothing records objective, steps, progress, blockers or decisions across a lead and its children. This is the main gap for the brief's Overview and factory.

### GitHub, Linear, On-call

| Integration | Data | Cadence | Ref |
|---|---|---|---|
| GitHub | `gh api graphql` search, 30 per page, groups (Needs fixing, Ready to merge, To review...) | 120s, search debounce 700ms | `github.js:386`, `filters.js`, `panel-data.js:106-114` |
| Linear | GraphQL to `api.linear.app`, key in `hub/linear-key`, up to 100 issues | 120s | `linear.js:74-87,219` |
| On-call | Node service in an hc terminal: Sentry poll, Haiku domain check, Sonnet triage with `oncall-triage` skill; talks to the panel through files in `hub/oncall/` | 2 min; panel reads 3s / 15s | `oncall/client.js:177`, `oncall/config.js:52` |
| Row actions | Pure model in `row-action.js` (kind, label, menu); a skill start prefills the New agent box, then `claude "/<skill> <ref>"` in the row's worktree. "Cases" per row state pick skills (`settings.js:101-178`, `case-editor.js`) | | `actions.js:179-210`, `commands.js:94-110` |
| Row ↔ agent link | Heuristic: tab name prefix `#123 ` or `WEB-1 `, or matching branch | | `actions.js:179` |

### New work (⌘⇧N)

- `gh44-agents.new` → `openNewAgent` (`gh44-agents/main.js:343`), one box at a time (`omnia.newAgent.open` heartbeat 1s).
- Tokens: `/` skill, `@` file (`git ls-files`), `#` PR or issue (`gh pr list`, `gh issue list`, pasted links resolved with `gh … view`) (`triggers.js:11-24`, `newAgentBox.js:109-1114`).
- Pickers: repo (`omnia-work --list-repos`), checkout (`git worktree list`, `+ new worktree`), machine (`hc machine ls`), type (Agent, Lead, Under a lead).
- This is already the "describe, reference, pick space, start" flow the brief asks for. It is 2.8k lines (`newAgentBox.js` 2,170 + `newAgent.js` 632).

### Keyboard shortcuts (`keys.json`, section `layout:gh44-omnia`)

| Key | Action |
|---|---|
| ⌘1 | Sidebar to rail |
| ⌘2 / ⌘3 / ⌘4 | Toggle Files / Changes / Omnia panel |
| ⌘⇧N | New agent box |
| ⌘W | Close pane in a split tab (lead takes its team), else tab |
| ⌘Z | Undo On-call "Mark as seen" or an agent close while its toast shows |
| ⌃1–9 | Pick an Agents view (global: space 1–9) |
| ⌘] / ⌘[ | Next / previous agent (Herdr) |
| Box keys | ⌘K add, ⌘O file, ⌘⇧O folder, ⌘I issue or PR, ↵ start, Tab walk (`newAgentBox.js:125-175`) |

⌘⇧N and ⌘1 are bound in both the global and layout sections; the layout wins.

### State and persistence

| Store | What | Ref |
|---|---|---|
| hc labels | Team structure, names, ranks, sections, links, revive data. Visible to every hc client | `gh44-agents/stores.js:7-35` |
| `shared()` → `~/.config/herdr-app/shared.json` | ~50 `omnia.*` keys: tab, filters, saved filters, settings, views (`agents.views`), space colors, toasts, popup queues | `mods/gh44-omnia/stores.js`, `legacy-stores.js` |
| `localStorage` (per mod) | Folded groups, closed view, panel per repo | |
| `~/.config/herdr-app/hub/` | `linear-key`, `sentry-token`, `agent-session.json`, `new-agent.json`, `setup-*.json`, `context/`, `oncall/` | |
| hc doc `herdr-app` | Herdr's own layout state, edited by `omnia-row` | `bin/omnia-row:70-110` |

Polling everywhere: 250ms (request queue, new-agent focus), 1s (panel tick, close watch), 3s (transcript), 5s (closed list, ports), 10s (context size, review), 15s (machines), 120s (GitHub, Linear).

### Shared components and tokens

- Most reusable: `mods/gh44-omnia/controls.js` (~30 builders: button, segmented, toggleRow, selectButton, dialog parts, factRow), `menu-view.js` (menus and filters), `crewIcon.js` (agent state icon), `ui.js` (icon paths, palette).
- Not reusable as is: `strip`, `chip`, `metaLine`, `listHeader`, `skeleton` live as `Hub` methods (`main.js:482-790`).
- Tokens: Herdr `theme()` names only (foreground, muted, dim, accent, border, hover, raised, popover, selected, working, blocked, done, idle). gh44-theme ships these as Herdr themes `gh44-dark` / `gh44-light`, and also as web tokens: `palette/tokens.json`, `palette/gh44.css` (`--gh44-*`), and a shadcn registry item. Omnia keeps a copy of `gh44-syntax.js` in `review/`.
- Icons: 40 SVGs in `mods/gh44-omnia/icons`, Omnia agent icons in 6 sizes in `gh44-agents/icons/omnia`.

### gh44-brain communication

- One way only: Omnia runs brain skills, brain does not call Omnia. ⚙ › gh44 setup clones brain into `~/.herdr/gh44` and runs its `install.sh`, which symlinks rules, skills and agents into `~/.claude` (`actions.js:89`).
- Rows list skills from `~/.claude/skills` and the repo's `.claude/` (`actions.js:138-157`) and start them as `claude "/<skill> <ref>"` or `hc send`.
- Default skills per row state: PR → `gh44-code-review`, `gh44-address-review`, `gh44-resolve-conflicts`; ticket → `gh44-clarify`, `gh44-plan`, `gh44-implement` (`settings.js:101-141`).
- brain's `hooks/herdr-sync.sh` reminds Claude to port live Herdr config edits back into gh44-omnia. `rules/communication.md` defines the lead status line format.
- Factory fit: plan → implement (implementer + verifier + reviewer) → create-pr → address-review is already a ticket pipeline. Its outputs are markdown contracts (`**Status:** done | blocked`, verifier `PASS`/`FAIL`), and plan, implement, clarify and address-review stop for human approval (`disable-model-invocation: true`). A factory would map those stops to "needs you" and read status from hc, not from markdown.

### gh44-omnia-spikes

One spike, `read-view/` (Python, not a git repo): parses a Claude session JSONL into prompt, reply, tool, child, notice and divider blocks; 52 MB in 0.11s, ~4ms per incremental update. Proved a mod cannot draw inside a terminal pane, so a read view must be its own pane. Directly reusable for Clean mode. No spike covers a standalone app or terminal embedding.

## 5. What works and what to keep

| Keep | Why |
|---|---|
| hc as the execution layer (terminals outlive the UI, labels, status, `send`, `wait`, events, multi-machine) | Already a stable, documented API. Any new UI is just another client |
| Lead and child model: `omnia-child`, `omnia-work`, `lead-brief.md`, `omnia-alert` reports, numbered children | The coordination workflow the brief wants preserved. Works from the CLI, so it is UI-independent |
| Label contract (`omnia.*`, `link.*`, `revive.*`) | Shared state every hc client can read; survives UI rewrites |
| New agent box: tokens `/ @ #`, repo, checkout, type pickers, one box at a time | Already the unified New Work flow; needs a new shell, not a new model |
| Custom views with nested sections; status, lead, space groupings | Called out by users as valuable |
| Recently closed and reopen via `claude --resume` | Cheap safety net |
| Changes: per-hunk stage, discard, comment-to-agent | Unique value over Herdr's `changes` |
| Pure, tested logic modules: `leads.js`, `groupAgents.js`, `views.js`, `closed.js`, `row-action.js`, `filters.js`, `conversation.js`, `context/transcript.js` | Portable to TypeScript with their tests |
| gh44-theme tokens | Already exist for web (`gh44.css`, shadcn) |

Simplify or drop: GitHub and Linear tabs as destinations (keep as `#` references and context), the case editor (heavy config for row skills), demo layers in 3 mods, regex-scraped links in Overview.

## 6. Duplication

| What | Where | Cost |
|---|---|---|
| Byte-identical copies synced by `tools/sync-shared.mjs`: `crew.js` ×6, `crewIcon.js` ×6, `stores.js` ×7, `demoWorld.js` ×3, `live.js` ×3, `ranks.js` ×2, `agent-session.js` ×2 | all mods | ~3.5k lines; root cause: mods cannot import each other |
| Forks of Herdr mods | `gh44-spaces`, `gh44-agents`, `gh44-omnia-tabs`, `gh44-pane`, `gh44-toasts` | Drift from upstream on every Herdr release |
| Two Changes views | Omnia `review` tab and Herdr `changes` (⌘3) | Two places to look |
| Two ways to start a skill on a ticket | Panel row button and New agent box `#` token | The duplicate workflow the brief names |
| Transcript lookup | Overview (`ps eww` + `~/.claude/sessions`), pane header, review scope; `revive.session` label already has the id | Three readers, one source |
| Menus and popups | `menu-view.js` re-implements Herdr `menu` / `new-menu` | |
| Status rules | Done vs idle, "shells still running", "ends with ?" = blocked, in `leads.js`, `main.js`, `omnia-alert` | Inconsistent states across views |

## 7. Architectural limits

1. **Mod runtime**: no imports across mods, no HTML or webview, no `setTimeout`, `readTextFile` capped at 1 MiB (transcripts are often larger, so reads go through `exec`). Pushes code into god classes and copy-sync.
2. **Omnia is a panel, not a shell**: navigation, settings and dialogs are modes of one `View` (`main.js:160-240`). No route model.
3. **Polling over events**: `shared()` queues and timers at 250ms to 120s. hc already pushes events (`events.subscribe`) that Omnia only uses in `omnia-row`.
4. **No task model**: nothing ties objective, children, changes, PRs and decisions together. Overview can only show the focused agent's moment.
5. **Heuristic linking**: row ↔ agent by tab-name prefix or branch; links by regex over tool output; blocked by trailing `?`.
6. **N+1 hc reads**: `hc ls --json` (CLI) has no labels, so `omnia-team` and the closed list call `hc get` per terminal. The API's `terminal.list` does return labels (checked).
7. **Herdr constraints**: a pane cannot move across tabs (re-parent leaves panes in place); `omnia-row` edits Herdr's private layout doc.
8. **Claude Code internals**: Clean mode and context size depend on the transcript JSONL format, which is not a public contract.
9. **Local only**: transcripts, ports and context size exist only for agents on this machine.

## 8. What is technically possible for a standalone Omnia

### What any new UI can read and do (verified on this machine)

| Need | API | Notes |
|---|---|---|
| List agents with labels, status, parent, cwd, title | `terminal.list` (labels filter, `all` for finished) | One call, labels included |
| Live updates | `events.subscribe` | Snapshot, then created, finished, status, turn, title, labels, doc events; heartbeat 15s; `children_of` filter |
| Status detail | `Terminal.status` `{state: idle, working, done, blocked or error; kind: permission, question or auth, msg, progress}`, `turn` counter, `records` (Claude sub-agents show here as separate records) | Replaces regex status rules |
| Live terminal | `terminal.attach` on a framed connection: first paint, then raw VT bytes; send keys; resize; `history`; `observe: true` for watch-only | Any VT renderer can show it (xterm.js, libghostty) |
| Screen text | `terminal.read` with `lines` of history | Snapshots, previews, search |
| Talk | `terminal.send` (paste + enter, waits for the person's draft), `terminal.keys`, `terminal.interrupt`, `terminal.wait` | Clean mode input goes here: same session |
| Start agents | `terminal.run` (argv, cwd, labels, parent, keep), templates | Or keep calling `omnia-work` / `omnia-child` |
| Shared app state | `doc.get` / `doc.set` (versioned JSON ≤1 MiB, compare-and-set, emits events) | A home for tasks, views and factory pipelines visible to every client |
| Files and commands, any machine | `machine.exec`, `file.read/write/edit` with `on` | Git, gh, transcripts on remote machines |
| Conversation (Clean mode) | `revive.session` + `revive.cwd` labels → `~/.claude/projects/<cwd-slug>/<session>.jsonl` | Lines: `user` (string prompt, or `tool_result`), `assistant` (`text`, `thinking`, `tool_use`). Clean = user strings + assistant text. Parser exists (`read-view/readview.py`, `conversation.js`) |
| Drive Herdr's window | `herdr-app do …` / `herdr-app.sock` | Focus a pane, open a tab, from outside |

Another hc client is already doing this: live terminals carry `kanso.*` labels from a non-Omnia app, so several UIs on one core is a working pattern.

### Options for "Omnia as its own app"

| | A. Omnia layout owns the Herdr window | B. Separate desktop app on hc | C. Hybrid |
|---|---|---|---|
| What | New full-window layout (`titlebar:none`): Omnia nav and lists as mods, center block `{agent:"focused"}` or `{terminal:…}`, Clean mode as a mod pane | Tauri or Electron app, React + TypeScript + TanStack, gh44-theme CSS; talks JSON-RPC to the hc socket; terminals via `terminal.attach` + xterm.js | B for the shell, overview, tasks, Clean mode and factory; "open in Herdr" via `herdr-app do` for full terminal work |
| Own window and app identity | Partly: still Herdr.app; `setWindowTitle`, `setBadge`, own layout | Yes | Yes |
| Live terminal in center | Yes, native Herdr/Ghostty rendering, zero work | Yes, but we own VT rendering, input, resize, fonts | Yes (B) plus Herdr for heavy use |
| Clean mode on same session | Yes: mod pane renders transcript with `TextView.markdown`, input via `hc send`; toggle swaps blocks | Yes: React view over the transcript, input via `terminal.send` | Yes |
| Code reuse | Most current mods and their gpui code | Pure logic + tests (port to TS), CLIs, labels, brain; UI rewritten | Same as B |
| Stack fit for `rules/code.md` | Low: plain JS, gpui-kit, no imports, no RTL tests | High: React, TS, TanStack, Testing Library, shadcn + gh44 tokens | High |
| Main risks | Mod limits stay (no imports, god class pressure, 1 MiB reads); forks of Herdr mods keep drifting | Terminal fidelity of Claude Code TUI in xterm.js; size ownership when Herdr and Omnia both attach to one terminal (`observe` avoids it but blocks typing); framed protocol client to write | Two apps to keep in step |
| Factory room | hc docs + a mod view | hc docs + a route; Node side can run the loop | Same as B |

What cannot be done:
- A Herdr mod cannot draw inside a terminal pane, cannot host HTML, and cannot open a second OS window (overlay `kind:"window"` floats inside Herdr's window).
- A separate app cannot reuse Herdr's terminal renderer; it must bring its own.
- Clean mode cannot answer a permission prompt or an AskUserQuestion menu by text alone: it needs `terminal.keys` or a switch to the terminal when `status.kind` is `permission` or `question`.
- Remote agents have no local transcript; Clean mode there needs `file.read --on <machine>`.

### Open questions for phase 2

1. Option A, B or C. A spike would settle B's two risks in about 1 day: framed `terminal.attach` rendering Claude Code in xterm.js, and resize behavior with Herdr attached to the same terminal.
2. Where tasks live: an hc doc per task (shared, evented, multi-client) or app-local storage.
3. Does Herdr stay the place for raw terminal work (C), or does Omnia replace it day to day (B)?
4. Keep or retire GitHub, Linear and On-call as panels; On-call could become a "needs you" source in the new Overview.

## 9. Sources

- This repository: `gh44-omnia/RECIPE.md`, `gh44-omnia/mods/*`, `gh44-omnia/bin/*`, `gh44-omnia/claude-mods/*`, `keys.json`, `tests/`.
- Herdr: `~/.config/herdr-app/AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`, `herdr-app --skill`, `hc --help`, `hc schema` (OpenRPC, protocol generation 1), live `terminal.list` over `hc connect`.
- `~/Code/Gentrit/gh44-brain` (rules, skills, agents, hooks), `~/Code/Gentrit/gh44-omnia-spikes/read-view`, `~/Code/Gentrit/gh44-theme` (`palette/tokens.json`, `palette/gh44.css`, `herdr/gh44-*.json`).
