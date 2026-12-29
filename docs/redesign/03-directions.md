# 03. Two directions for a standalone Omnia

Phase 2 of the Omnia redesign: two product and UX directions that differ in structure, not in color. Both run on the same platform, data and tokens. This document does not pick a winner.

- **A · Roster**: everything in view. A tree of spaces, leads and children on the left, the terminal in the center, the selected team's task on the right. Navigation is spatial: look, then click or step.
- **B · Desk**: one team in view, all of it live. The same sidebar map as A, but each tab holds a whole team: the member you talk to as the main terminal island, the rest of the team as live tiles beside it. Diffs open on the desk, attention collects in one queue in the status bar. Navigation is tabs and stage: switch team, then put a member on the stage. Reworked in round 1.

Clickable comps: `docs/redesign/comps/`, removed from the repo on 29 Dec 2026, still in git at `c073eb4` (see [Comps](#7-comps)). Sources: the brief (`gh44-omnia-redesign-prompt.md`, sections 3 to 11 and 14), [01-audit.md](01-audit.md), [02-design-foundation-input.md](02-design-foundation-input.md), daintree.org and orca.dev.

## Contents

1. [Binding decisions](#1-binding-decisions)
2. [Shared foundation](#2-shared-foundation)
3. [Direction A · Roster](#3-direction-a--roster)
4. [Direction B · Desk](#4-direction-b--desk)
5. [Side by side](#5-side-by-side)
6. [Platform checks before Phase 3](#6-platform-checks-before-phase-3)
7. [Comps](#7-comps)
8. [Process notes](#8-process-notes)

---

## 1. Binding decisions

Decided by Gentrit before this phase. Both directions follow them.

| # | Decision | Consequence for both directions |
|---|---|---|
| P1 | Platform A: Omnia is a full-window Herdr layout (`titlebar: none`) built from GPUI mods | Every region below is a layout block: a mod, `{agent:"focused"}` or `{terminal:…}`. No HTML, no second OS window, nothing drawn inside a terminal pane |
| P2 | The center is a native terminal block | Default mode is Herdr's own Ghostty pane: zero rendering work, full fidelity |
| P3 | Clean mode is a mod pane over the Claude transcript, input via `hc send` to the same terminal; the toggle swaps blocks | Switching never starts an agent, resets, or interrupts. Permission and question prompts need a fallback |
| D1 | Lavender = action and focus | Primary buttons, focus rings, "Ready for review" |
| D2 | Sky = working, ochre = needs you | Most frequent state gets the calmest hue; ochre never shares red with errors |
| D3 | Scales live in gh44-theme | Type, space, radius, motion come from the theme, as `02` section 2.3 |
| D4 | Plain glyphs by default, astronauts optional | Comps use the plain set; astronauts are a Settings choice |
| D5 | New `needs_you` state | Shown everywhere as its own state, never as `blocked` |
| T | Tasks, custom views and factory pipelines live in hc docs (`doc.get` / `doc.set`) | One shared, evented store for every client |
| X | GitHub, Linear and On-call panels are dropped for now | No nav entries, no panels. `#refs` typed in New Work stay plain text context |

---

## 2. Shared foundation

Everything in this section is identical in A and B. The directions differ only in how they arrange it.

### 2.1 Data model

| Thing | Source | Notes |
|---|---|---|
| Agents | `terminal.list` with labels, then `events.subscribe` | One call with labels (fixes the N+1 `hc get` from the audit). Status from `Terminal.status`, never from regex |
| Team | `omnia.lead`, `omnia.role`, `omnia.n`, `omnia.name` labels, hc parent as fallback | Unchanged label contract |
| Spaces | Herdr spaces, colors from the theme's `spaces` list | Machine is a filter on spaces, not a level |
| Task | hc doc `omnia.task.<id>` | New. See 2.2 |
| Custom views | hc doc `omnia.views` | Moves from `shared("agents.views")`; same shape (views, nested sections), membership stays in `omnia.section.<view>` labels |
| Conversation | `revive.session` + `revive.cwd` → `~/.claude/projects/<slug>/<session>.jsonl` | Clean mode reads user strings and assistant text only |
| Changes | `git` in each agent's worktree, scoped by the agent's Edit and Write calls | Grouped by agent, then by task |
| Factory | hc doc `omnia.factory.<id>` | Later. Tickets, stage per ticket, dependencies, gates |

### 2.2 The task doc: stable progress

The audit's main gap is that nothing records a task. Overview today follows the focused agent and changes every second. The fix is a small doc per task that changes at milestones only.

```json
{
  "id": "T1",
  "title": "Omnia redesign",
  "objective": "Decide Omnia's standalone direction and land its design foundation.",
  "space": "gh44-omnia",
  "lead": "t41",
  "steps": [
    { "title": "Audit the current system", "state": "done", "owner": "t42", "at": "2026-12-17" },
    { "title": "Clean view: transcript in a mod pane", "state": "needs", "owner": "t43" },
    { "title": "Pick a direction", "state": "todo", "owner": "you" }
  ],
  "decisions": [{ "q": "Allow 2 · clean-view to run readview.py?", "state": "open", "from": "t43" }],
  "blockers": [],
  "next": "Lead merges the children's commits, then asks you to pick a direction."
}
```

- Written by the lead with a new CLI, `omnia-task step <n> done|working|blocked`, using `doc.set` with compare-and-set. The lead brief gets one line: update the plan when a step starts or ends.
- Written by the user from Overview (add a step, mark a decision answered).
- `decisions` with `state: open` are filled from `status.kind = permission | question` of team members, so the Overview "Needs you" list is never a second source of truth.
- A solo agent has no doc: Overview shows its first prompt as the objective and an empty state that explains how to get a plan.
- Activity (turn ends, child reports) is kept apart and collapsed. It never moves the plan.

### 2.3 States and glyphs

| State | Glyph | Color | Source |
|---|---|---|---|
| Working | open ring with a turning arc | sky | `status.state = working` |
| Working, quiet | dashed ring, "no output for 12m" | sky | working and no turn for N minutes (Daintree's Quiet band) |
| Needs you | filled circle with a mark, plus a reason: Permission, Question | ochre | `status.state = blocked`, `kind = permission | question` |
| Blocked | filled rounded square with a cross, reason Error | red | `status.state = error`, or a child reporting `blocked` |
| Done | ring with a check | sage | `done` |
| Idle | plain ring | fg-subtle | `idle` |

Shape carries the state; color repeats it. Only needs-you and blocked get a tinted badge, so tint always means "look here" (Orca's rule). Leads differ by position and weight, not by a crown or a color.

### 2.4 Default and clean modes

| | Default | Clean |
|---|---|---|
| Block | `{agent:"focused"}` (Herdr terminal) | `gh44-clean` mod pane |
| Shows | Everything Claude Code prints | Your prompts, the agent's replies, child reports as one line, a working line. Tool calls, thinking and timings are left out |
| Look | Lilex 13/1.5 on `bg` | The same surface: Lilex 13/1.6 on `bg`, text up to about 110ch. Prompt: a `surface` band with a 2px lavender bar and a lavender `❯`, semibold. Reply: a clay dot, text in `fg`, inline code in sky |
| Input | The terminal itself | The terminal's prompt line (`❯`), sent with `hc send <terminal> "<text>"` |
| Toggle | `⌘\` or the Terminal / Clean control in the pane header | Same |

Round 1 changed clean mode from a chat-like reading view (Plex Sans 15, prompt blocks, centered 72ch column) to a filter on the terminal look, per `feedback/round-1.md` and `ref-clean-mode.png`. No bubbles, no avatars; full chat may come later. Both comps render it with the same code: `shared/clean.js` and `shared/clean.css`.

Rules:

- The toggle swaps which block fills the center. The terminal keeps running behind it; nothing is started or reset. Scroll position per agent and mode is kept.
- Clean mode reads the transcript incrementally (append-only file, read from the last byte offset through `exec`, since `readTextFile` caps at 1 MiB). Refresh on hc `turn` and `status` events; a 1s timer only if the mod runtime cannot subscribe.
- Child reports (`[omnia] child <name> (<addr>) done|blocked|needs-permission: …`) are user strings in the transcript. Clean mode draws them as a one-line report with the child's glyph, not as your prompt.
- **Permission and question fallback.** When `status.kind` is `permission`, clean mode shows the request inline: tool, command, and buttons Allow once (`1`), Allow for the session (`2`), Deny (`3`), Open in terminal (`⌘\`). The buttons send the same keys with `hc keys`. For an AskUserQuestion menu, options become buttons the same way. A plain question (reply ends with `?`) needs nothing: the normal input answers it. Anything the comp cannot map (auth, an unknown menu) shows only "Open in terminal".
- A preference picks the start mode for a newly selected agent: last used, terminal or clean.

### 2.5 New Work: one flow

The New agent box already is the flow the brief asks for (audit 4, "New work"). Both directions keep its model and change its shell:

- One field: describe the work. `/` picks a skill, `@` a file. `#171` or a pasted link stays plain text in the prompt (decision X); no lookup, no chips.
- Pickers: space (repo), checkout (`+ new worktree` default), machine, type (Agent, Lead, Under the current lead).
- `↵` starts with `omnia-work` or `omnia-child`; the new agent is selected at once and named by Haiku a few seconds later.
- `⌘⇧N` opens it from anywhere. The difference between A and B is where it opens.

### 2.6 Changes

Kept from today: per-hunk stage, discard and undo, commit, comment to the agent (`hc send`, queued while it works). Changed: grouped by the agent that made them, inside the task, with a status per group (In progress, Ready for review, Committed). "Ask for a PR" sends `/gh44-create-pr` to that agent. Herdr's own `changes` mod is not in the layout, so there is one place to look.

### 2.7 Settings that earn a place

| Group | Settings |
|---|---|
| General | Open at start (needs you first, last agent); what `⌘W` does to a lead with children |
| New work | Default type; default checkout; rename with Haiku |
| Terminal and clean | Start mode; child reports in clean mode; clean reading width |
| Keyboard | The bindings in the keyboard tables below, editable |
| Appearance | Theme (system, dark, light); agent icons (plain glyphs, astronauts); density |
| Factory | Later: concurrency, which skills per stage, where it stops for you |

Dropped: GitHub, Linear and On-call settings, the case editor.

---

## 3. Direction A · Roster

Revised in round 1 (`feedback/round-1.md`): island layout, a calmer sidebar in today's Spaces › Agents › Terminals order, custom views and drag and drop back, search and New work in the sidebar, icon tabs top right, and a clean mode that looks like the terminal.

### 3.1 Philosophy

**Everything you run is always in view.** The sidebar is the whole organization of work: machines and spaces, then every agent (leads with their children), then every terminal. The center island is the terminal of whatever you selected. The side island is the plan or the changes of that agent's team. You never ask "where is X"; you look.

It keeps today's mental model and today's sidebar (the three sections of `gh44-spaces`, `gh44-agents` and `gh44-running`, with views and drag and drop), and makes it quieter: one line per row, actions only on hover, state color only where something waits on you.

### 3.2 Layout: main workspace

1440 × 900. Sidebar 288px (full height, collapsible), then a work column: a tab row (40px), the islands, a status bar (26px). The terminal island gets about 768px (53%) with the side island open, 79% with it closed, 99% with the sidebar collapsed too.

```
┌───────────────────────────┬───────────────────────────────────────────────────────────────────────────────┐
│ ● ● ●                     │ ◌ Omnia redesign 4 ×   ○ fix new-agent focus   +            ☰ ±⁶ ▢ ≋ │ ⚙      │  tab row
│ [⌕ Search or run      ⌘K] ◧│ ╭───────────────────────────────────────────────╮ ╭──────────────────────╮ │
│ + New work           ⌘⇧N  │ │ ◌ Omnia redesign ~/…/omnia-v2  61k [Term│Clean]│ │ Overview           × │ │
│                           │ ├───────────────────────────────────────────────┤ ├──────────────────────┤ │
│ ⌄ Spaces               +  │ │ > Lead the Omnia redesign phase 2. Children…  │ │ Omnia redesign       │ │
│ ⌄ ▭ This computer      ●  │ │ ✻ Thought for 6s                              │ │ Decide Omnia's…      │ │
│   ● gh44-omnia      ! 6   │ │ ● I'll split this into three children…        │ │ Plan updated 9m ago  │ │
│   │ ⎇ omnia-v2            │ │ ● Bash(omnia-child --name clean-view …)       │ │                      │ │
│   │ ⎇ main                │ │   ⎿ started 2 · clean-view (t43)              │ │ Progress 2 of 7      │ │
│   ● gh44-theme   ⊠ ↓3 3   │ │ > [omnia] child audit (t42) done: …           │ │ ✓ Audit the current… │ │
│   ● gh44-brain      ! 2   │ │ ● 1 · audit is done. Three children…          │ │ ! Clean view…  2·cv  │ │
│ ⌄ ▤ mini ssh           ●  │ │ ✻ Waiting on children… (14m 02s)              │ │ ◌ Task doc CLI 3·td  │ │
│   ● herdr-mods        1   │ │                                               │ │ ┄ Pick a direction   │ │
│ ───────────────────────── │ │                                               │ │ Needs you 1          │ │
│ ⌄ Agents · By space  + ☰  │ │                                               │ │ Allow 2 · clean-…    │ │
│ ⌄ ● gh44-omnia 6       !  │ │                                               │ │ [Answer in 2 · cv]   │ │
│   ⌄ ◌ Omnia redesign      │ │                                               │ │ Blockers 0           │ │
│     ├ ✓ 1 · audit         │ │                                               │ │ Next                 │ │
│     ├ ! 2 · clean-view 6m │ │                                               │ │ Lead merges the…     │ │
│     ├ ◌ 3 · task-doc      │ │                                               │ │ Decided 2            │ │
│     └ ◌ 4 · directions    │ │ ┌───────────────────────────────────────────┐ │ │ › Recent activity 3  │ │
│     ○ fix new-agent focus │ │ │ >                                         │ │ │                      │ │
│ ⌄ ● gh44-theme 3       ⊠  │ │ └───────────────────────────────────────────┘ │ │                      │ │
│ …                         │ ╰───────────────────────────────────────────────╯ ╰──────────────────────╯ │
│ › Recently closed 2       │ ▭ This computer  ⎇ omnia-v2  12 agents  3 need you        ⌘K search  ⌘⇧N   │  status bar
│ ⌄ Terminals · By space +  │                                                                            │
│   ● gh44-omnia 2          │                                                                            │
│     ▭ python3 -m http… :4444                                                                           │
└───────────────────────────┴───────────────────────────────────────────────────────────────────────────────┘
```

- **Chrome vs islands.** The sidebar, tab row and status bar sit on `bg-subtle`. Islands are `bg` (the terminal surface) with a subtle border, `r-lg` corners and 8px gaps. The focused island gets the stronger border.
- **Tab row.** Left: the top-level agents (tasks) of the selected agent's space as tabs, with glyph, name, child count and close; `+` starts new work in this space. Right: icon tabs Overview, Changes (with a file count), Files and Factory (both later, shown disabled or as placeholders), a separator, then Settings.
- **Sidebar toggle.** The panel icon next to search, or `⌘B`. Collapsed, the toggle moves into the tab row, right of the traffic lights.

Herdr layout (sketch):

```json
{ "titlebar": "none", "root": { "row": [
  { "mod": "omnia-sidebar", "size": 288, "toggle": "⌘B" },
  { "column": [
    { "mod": "omnia-tabrow", "size": 40 },
    { "row": [
      { "column": [ { "mod": "omnia-pane-head", "size": 38 }, { "agent": "focused", "swap": "omnia-clean" } ] },
      { "mod": "omnia-side", "size": 360, "toggle": "⌘⇧O" }
    ], "gap": 8, "island": true },
    { "mod": "omnia-status", "size": 26 }
  ] }
] } }
```

`gap` and `island` are new: whether Herdr can draw blocks as rounded panels with gaps is platform check C7 (section 6). Without it, the islands become flat blocks split by 1px borders; the structure does not change.

### 3.3 Navigation

- One level of navigation: the sidebar. No pages; Overview and Changes are icon tabs that open the side island, scoped to the selected agent's team.
- **Search or run** sits at the top of the sidebar (`⌘K`). Typing filters the sidebar in place into Agents, Spaces, Terminals and Commands; `↑` `↓` and `↵` pick. A sentence with no match offers "Start new work: …", which opens New work prefilled.
- **New work** is the first row under search (`⌘⇧N`), in the action color.
- The tab row says where you are: the space's tasks, the selected one raised. The pane head adds the agent and its lead as a link.

### 3.4 Agents and the leader/child hierarchy

- **Views.** The Agents header names the view ("Agents · By space"). Its menu (☰, or `⌃1` to `⌃9`) offers Group by **By status**, **By space**, **By lead**, then the custom views with an edit button each, then **New view…**.
- **Rows.** One line each: fold chevron (leads only), state glyph, name (leads semibold), then on the right only what matters: the wait time in ochre or red when an agent needs you or is blocked, and a space chip in views that mix spaces. Status text moves to the row's tooltip and to the pane head. Children nest under their lead with tree lines and keep their numbers (`2 · clean-view`).
- **By status** keeps a Needs you group on top, flat, each row with its lead's name, so the urgent list reads in one glance. Other groups list teams.
- **Recently closed** ends the Agents section, folded; a row reopens with `claude --resume`.
- **Custom views** (round 1 asked for them back). The view sheet sets a name and sections: color (click the dot to cycle), rename in place, add a subsection (3 levels), delete (its agents go to Unsorted), `⌥↑` `⌥↓` to reorder. In the sidebar a custom view shows its sections with counts, members as full teams, then **Unsorted** for every top-level agent not filed. Stored in the hc doc `omnia.views` (the comp uses localStorage).
- **Drag and drop** (works in the comp), with the rules of today's `drop.js`:

| Drag | Onto | Result |
|---|---|---|
| Any agent | An agent row in the same space | Becomes its child (re-parent); notes go to it, its old lead and its new lead |
| A child | Its space header (By space) or "No lead" (By lead) | Becomes top level |
| A top-level agent | A custom-view section header | Filed in that section |
| A top-level agent | Between two top-level rows in a section | Filed there at that rank (drop line) |
| A top-level agent | Unsorted | Removed from the view |
| Anything | Another space, itself, its own child, a status group | Refused, the ghost says why ("Stays in gh44-theme: a pane can't change space", "Status comes from the agent") |

A lavender ring marks the target row or header, a 2px lavender line marks a rank slot, the dragged rows dim, and a ghost follows the pointer with the outcome in words. Every drop shows a toast with `⌘Z` undo.

- **Dozens of agents.** Spaces, teams and sections fold; By status flattens; search narrows. The sidebar scrolls under a fixed search and New work.

### 3.5 Spaces

The Spaces section is today's machine › space › worktree tree. A machine row (This computer, `mini` over ssh) with an online dot; under it each space with its color, a worst-state glyph only when something needs you or is blocked, a behind count (`↓3`) when its base moved, and the agent count; under a space with more than one checkout, its worktrees with the current one brighter. Clicking a space selects its first task. `+` starts new work in a new space.

The Terminals section lists non-agent terminals by space: command, then the port as a chip (`:4444`).

### 3.6 Terminal placement and proportions

The terminal is the main island, between the sidebar and the side island. About 53% of the window with everything open, 79% with the side island closed (click the active icon tab, or its `×`), 99% with the sidebar collapsed as well. The pane head carries the glyph, the agent's name, its lead as a link, the worktree path, context size and the Terminal / Clean control.

### 3.7 Default and clean modes in A

Round 1 replaces the chat-like clean mode in 2.4: clean mode now looks like the terminal. Same island, same Lilex 13, same background, so the toggle reads as a filter, not a new surface. It keeps only your prompts and the agent's replies and highlights both:

```
│ ! 2 · clean-view  in Omnia redesign   ~/…/omnia-v2     [Terminal│Clean] │
├─────────────────────────────────────────────────────────────────────────┤
│ ▌❯ Spike clean mode: render the transcript in a mod pane               │  ← prompt: surface band, lavender bar, semibold
│                                                                         │
│  ● I'll read the session id from the revive.session label and parse    │  ← reply: clay dot, fg text, code in sky
│    the JSONL with the existing read-view parser first…                 │
│  ● The parser already splits prompt, reply, tool, child and notice…    │
│                                                                         │
│ ┌ ! 2 · clean-view wants to run Bash ─────────────────────────────────┐ │
│ │   python3 ~/…/readview.py --session 7f3e2c1a --blocks prompt,reply  │ │  ← ochre border
│ │ [1 Allow once] [2 Allow python3 this session] [3 Deny] [⌘\ terminal]│ │  ← hc keys on the same terminal
│ │ Runs a script outside this worktree. Claude Code waits for you.     │ │
│ └─────────────────────────────────────────────────────────────────────┘ │
│ ───────────────────────────────────────────────────────────────────────│
│ ❯ _                                                                     │  ← hc send
│ Clean view of 2 · clean-view · same session · hc send   ↵ send · ⌘\    │
```

- Tool calls, thinking and output are left out; a child report is one dimmed line with the child's glyph; while the agent works, one `✻ Working…` line shows.
- The prompt band uses `surface` with a 2px lavender inset bar; the reply marker is the clay dot, the same dot Claude Code prints. The text column caps at about 110ch on wide islands.
- Full chat (attachments, editing, rich replies) is out of scope for now.

### 3.8 New Work in A

The "New work" row, `+` in the tab row, `+` on the Agents header, or `⌘⇧N` opens a centered overlay prefilled with the selected agent's space. The new agent appears in the sidebar, selected, with its terminal in the center.

```
                 ┌──────────────────────────────────────────────┐
                 │ New work   Starts a Claude agent in its own…  │
                 │                                              │
                 │ Fix the #171 review comments in the layout   │
                 │ recipe_                                      │
                 │                                              │
                 │ / skill   @ file   # PR or issue, as text    │
                 ├──────────────────────────────────────────────┤
                 │ Space        Checkout        Machine  Type    │
                 │ [gh44-omnia] [+ new worktree] [local] [Agent] │
                 ├──────────────────────────────────────────────┤
                 │ Recent: /gh44-address-review #171            │
                 │                         Cancel esc  [Start ↵] │
                 └──────────────────────────────────────────────┘
```

### 3.9 Overview in A

The first icon tab opens the side island: title, objective, "Plan updated 9 min ago by the lead", then Progress (steps with glyph, owner or date), Needs you (open decisions, each with "Answer in <agent>"), Blockers, Next, Decided, and Recent activity folded. It follows the selected agent's **team**, so it changes only when you move to another task. A solo agent shows its first prompt as the objective and how to make it a lead.

### 3.10 Changes in A

The second icon tab. Changes are grouped by the agent that made them. Selecting a file widens the side island to 46% and shows the diff under it, with Stage, Discard and "Comment to <agent>" (prefills the input of that agent); the terminal island narrows and drops the path and context chip from its head.

```
╭──────────────────────────────────╮ ╭──────────────────────────────────────────────────╮
│ ◌ Omnia redesign   [Term│Clean]  │ │ Changes                                        × │
│                                  │ │ ◌ 3 · task-doc                 Ready for review  │
│ (terminal, narrower)             │ │   gh44-omnia/bin/omnia-task            +88 −0    │
│                                  │ │   ┌ bin/omnia-task  Stage Discard [Comment to 3]┐│
│                                  │ │   │ @@ -0,0 +1,88 @@                            ││
│                                  │ │   │ + #!/usr/bin/env bash                       ││
│                                  │ │   └─────────────────────────────────────────────┘│
│                                  │ │   [Ask for a PR]  Open agent                     │
│                                  │ │ ! 2 · clean-view                    In progress  │
│                                  │ │ ✓ 1 · audit                   Committed 0c3d929  │
╰──────────────────────────────────╯ ╰──────────────────────────────────────────────────╯
```

### 3.11 Settings in A

The icon at the far right of the tab row, or `⌘,`, opens a sectioned overlay: General, Sidebar (start view, space chips, how long closed agents stay), New work, Terminal and clean, Keyboard, Appearance, Factory (later). Settings is visited rarely, so it takes no island.

### 3.12 Factory room in A

The Factory icon tab (later) opens the pipeline doc in the side island: stages, the ticket list, the gates that wait for you. A running pipeline also shows in the sidebar as a group under Agents, like a space: its tickets as rows, each ticket's agent nested under it while it runs. So the factory reuses the sidebar, the side island and the terminal; nothing new to learn.

```
│ ⌄ ≋ Billing tickets   4   │   side island: Factory
│   ! WEB-212  plan approval│   Backlog 4 · Ready 2 · In progress 1
│   ◌ WEB-207  implement    │   Needs you 1 · Done 3
│   ┄ WEB-215  ready        │   WEB-212 waits for plan approval  [Approve plan]
```

### 3.13 Keyboard model in A

| Key | Action |
|---|---|
| `⌘K` | Search or run, in the sidebar |
| `⌘⇧N` | New work |
| `⌘\` | Terminal / Clean |
| `⌘B` | Collapse or show the sidebar |
| `⌥↑` / `⌥↓` | Previous / next agent in the sidebar |
| `⌘⇧A` | Next item that needs you |
| `⌃1` to `⌃9` | Agents view (3 built in, then custom views) |
| `⌘⇧O` / `⌘⇧D` | Side island on Overview / Changes (press again to close) |
| `⌘Z` | Undo the last move (drag and drop) |
| `⌘,` | Settings |
| `1` `2` `3` | Answer a permission prompt in clean mode (focus in the prompt) |

`⌘1` to `⌘9` (jump to space) is dropped: spaces are one click away and Herdr keeps those keys for its own tabs.

### 3.14 Strengths

- Zero hunting: every agent, its state and its team are visible at once, the closest match to "understand which agents belong together".
- It is today's sidebar, made calm: same sections, same views, same drag and drop, so the move costs no relearning, and the mod code grows out of `gh44-agents`, `gh44-spaces` and `gh44-running`.
- Islands give the terminal a clear frame and let the side island come and go without the layout jumping.
- Clean mode is a filter on the same terminal look, so switching costs no reorientation.
- Overview is one click from the terminal and stays put while you move inside a team.

### 3.15 Trade-offs

- The terminal gets 53% with the side island open. Long Claude Code lines wrap; closing the side island fixes it, at the cost of hiding Overview.
- Two navigations for one agent: the sidebar row and the tab row (tasks of the current space). The tab row is a shortcut, not a second model, but it repeats.
- Drag and drop needs care: re-parenting sends notes to three agents, so a slip has side effects. Undo and the ghost's words reduce the risk; they do not remove it.
- At 30+ agents the sidebar scrolls; folding and By status help, but the "see everything" promise weakens.
- Islands depend on a Herdr feature not yet confirmed (C7).

---

## 4. Direction B · Desk

Reworked in round 1. The first B (a rail, a team strip over a full-width terminal, a bottom drawer and tray) did not land. The new B keeps what worked in A (island layout, sidebar with search and New work, icon tabs top right, the terminal-look clean mode) and switches one thing: **the unit in the center is a whole team, live**, not one terminal.

Round 2 (`feedback/round-2.md`): Gentrit picked B as the foundation and kept its layout. This round changed four things: New work is a dialog, the sidebar gets the sectioned view from `ref-sidebar-sections.png`, the top five sidebar gaps from [04-sidebar-ideas.md](04-sidebar-ideas.md) are in (attention line, row actions, not seen dots, keyboard tree, multi-select), and every surface uses one set of sizes and states (4.17). Children, their numbered rows, their reason line and the tile actions are unchanged.

Round 3 (`feedback/round-3.md`), the last polish before implementation, changed eight things: an error shows as its icon only on agent rows; the attention line is gone (the Agents section already shows who waits); the sidebar has two layouts, Sections and Merged, picked with one switch in its head; diffs on the stage take line comments that Submit sends as one message; the lead carries a Lead mark and guide lines tie its children's tiles to it; A's icons and space tile replace B's; a folded space shows its most urgent state; and rows indent under their space as in A. Section 4.18 lists the decisions.

### 4.1 Philosophy

**See the team work, talk to one member.** A lead and its children run in parallel; in A you watch one terminal at a time and learn about the others from glyphs. B puts the whole team on the desk: the member you talk to is the main island (the stage), every other member is a live tile beside it with its last lines scrolling. You see a child finish, stall or ask, without switching. Click a tile and it morphs onto the stage.

Three moves make it work:

- **A tab is a team.** Tabs are not the tasks of one space (A); each tab holds one team you opened, from any space. Four tabs can be four teams in three repos.
- **The desk is a canvas of islands.** Stage, Grid and Focus layouts (`⌘⇧L`) arrange the team. A diff picked in Changes opens as an island on the desk next to the agent that wrote it, not inside a side panel.
- **Attention lives in the rows.** Who needs you shows where the agent is: its glyph and wait time in the sidebar, the most urgent state on a folded space, an ochre or red tile on the desk. `⌘⇧A` opens the oldest wait, then the next. (Round 2's attention line was removed in round 3.)

The sidebar stays the map (spaces, agents, terminals, views, drag and drop), one line per row like A. Daintree's multi-agent grid and Orca's "tint means look here" are the references; B takes the grid and keeps Omnia's hierarchy on it.

### 4.2 Layout: main desk

1440 × 900. Sidebar 272px (collapses to a 56px rail), then a work column: tab row (40px), the desk with the right island (344px), status bar (28px). Gaps 8px. Default layout is Stage with Overview open: the canvas is about 800px wide, which is under the 900px container break, so the team tiles sit in a strip under the stage and the stage keeps the full canvas width (about 56% of the window).

```
┌──────────────────────────┬──────────────────────────────────────────────────────────────────────────────────┐
│ ● ● ●  Omnia  [☰│⊢]    ◧ │ ! Omnia redesign 5 ×  ⊠ State tokens 3  ! learn tidy  +     ▣ ⊞ ▢ │ ☰¹ ±⁶ ≋ │ ⚙ │  tab row
│ [⌕ Search            ⌘K] │ ╭──────────────────────────────────────────────────╮ ╭──────────────────────╮ │
│ + New work          ⌘⇧N  │ │ ! 2 · clean-view  child of Omnia…  [Term│Clean] ⤢ │ │ Overview           × │ │
│                          │ ├──────────────────────────────────────────────────┤ ├──────────────────────┤ │
│ › Spaces                 │ │ ▌❯ Spike clean mode: render the transcript…      │ │ Omnia redesign       │ │
│ ⌄ Agents · By space    ☰ │ │  ● I'll read the session id from the revive…     │ │ Decide Omnia's…      │ │
│ ⌄ ● Omnia v2           6 │ │  ● The parser already splits prompt, reply…      │ │ ▬▬▬▬▬▬▬ 2 of 7 steps │ │
│ ⌄ ◌ Omnia redesign [omnia]│ │ ┌ ! 2 · clean-view wants to run Bash ─────────┐  │ │ Plan 7               │ │
│   ├ ✓ 1 · audit •        │ │ │ python3 …/readview.py --session 7f3e2c1a …  │  │ │ ✓ Audit the current… │ │
│   ├ ! 2 · clean-view  6m │ │ │ [1 Allow once] [2 Allow python3] [3 Deny]   │  │ │ ! Clean view   2·cv  │ │
│   │   Permission  Bash…  │ │ └─────────────────────────────────────────────┘  │ │ ◌ Task doc CLI 3·td  │ │
│   ├ ◌ 3 · task-doc       │ │ ❯ 1 allow once · 2 allow for the session · 3 deny│ │ ┄ Pick a direction   │ │
│   └ ◌ 4 · directions     │ ╰──────────────────────────────────────────────────╯ │ Needs you 1          │ │
│   ○ fix new-agent… [omnia]│ ╭───────────╮╭───────────╮╭───────────╮╭───────────╮ │ [Allow once] Deny    │ │
│ ⌄ ● Theme              3 │ │◌ Omnia re…││✓ 1 · audit││◌ 3 · task…││◌ 4 · dir… │ │ Blockers 0           │ │  live tiles
│ ⌄ ● Chores             2 │ │ waiting…  ││ Committed…││ ✔ step up…││ Wrote 412…│ │ Next · Decided 3     │ │
│ › Recently closed      2 │ ╰───────────╯╰───────────╯╰───────────╯╰───────────╯ ╰──────────────────────╯ │
│ ⌄ Terminals · By space   │ ▭ This computer  ⎇ gh44-omnia · omnia-v2  12 agents · 6 working             │  status bar
└──────────────────────────┴──────────────────────────────────────────────────────────────────────────────────┘
```

- **Chrome vs islands.** As in A: sidebar, tab row and status bar on `bg-subtle`; islands on `bg` with a subtle border, `r-lg` corners and 8px gaps. The stage island has the lavender focus line; tiles that need you get an ochre border, blocked tiles a red one.
- **Tab row.** Left: one tab per open team (glyph is the team's worst state, then the lead's name and child count), `+` for a new tab (a terminal in the shown space, as `⌘T`). Right: the three layout buttons (Stage, Grid, Focus), a separator, the icon tabs Overview (a 6px ochre dot, clear of the icon, when a decision or blocker is open) and Changes (the file count after the icon), a separator, Settings. Factory stays hidden until it ships (4.13).
- **Sidebar head.** The layout switch (Sections or Merged, 4.5) and the panel icon, or `⌘B`. Collapsed, the sidebar becomes a 56px rail: search, New work, one tile per space in A's space-tile style with its most urgent state as a badge. At 36px the rail tile carries the space's first two letters in place of the dot, so spaces of one color stay apart.
- **Status bar** keeps only machine, branch and counts; round 2 removed the needs-you pill and the shortcut hints.
- **Tiles are tails, not terminals.** A tile shows the member's header, a one-line note and its last ten lines, refreshed on hc events. Only the stage is a real terminal block, so B needs no more live terminal blocks than A.

Herdr layout (sketch). The canvas is a nested layout the desk mod rewrites when the layout or the stage member changes:

```json
{ "titlebar": "none", "root": { "row": [
  { "mod": "omnia-sidebar", "size": 272, "toggle": "⌘B", "collapsed": { "mod": "omnia-rail", "size": 56 } },
  { "column": [
    { "mod": "omnia-tabrow", "size": 40 },
    { "row": [
      { "column": [
        { "column": [ { "mod": "omnia-pane-head", "size": 38 }, { "agent": "t43", "swap": "omnia-clean" } ] },
        { "mod": "omnia-tiles", "size": 112, "of": ["t41", "t42", "t44", "t45"] }
      ], "gap": 8 },
      { "mod": "omnia-side", "size": 344, "toggle": "⌘⇧O" }
    ], "gap": 8, "island": true },
    { "mod": "omnia-status", "size": 28 }
  ] }
] } }
```

The stage names an agent directly (`"agent": "t43"`), not `focused`: each tab keeps its own stage member. Whether a layout can be rewritten live without restarting the stage terminal is part of C1 and C2; islands are C7.

### 4.3 Navigation

Two levels, the sidebar for finding and the tabs for working:

| Level | Control | Keys |
|---|---|---|
| Team | Tab row: one tab per open team, from any space; drag to reorder, `×` closes with Undo | `⌘1` to `⌘9` |
| Member | Click a tile (it morphs onto the stage), or a row in the sidebar | `⌥←` / `⌥→` along the team, `⌥↑` / `⌥↓` along the sidebar |
| Anything | Search at the top of the sidebar | `⌘K` |
| What waits | Glyphs and wait times in the sidebar, a folded space's state | `⌘⇧A` (oldest, then the next) |

- Clicking an agent in the sidebar switches to its team's tab, or opens one at the end of the tab row, and puts that agent on the stage. A terminal row opens as a plain shell tab (no clean mode).
- **Peek.** Hovering a sidebar row of an agent that is not on the desk shows its last lines in a popover, so a quick check costs no tab. A setting turns it off.
- Search filters the sidebar in place across agents, spaces and terminals; a sentence with no match offers "Start … as new work".
- The stage member's row is selected in the sidebar, so the tab and the map agree on where you are.

### 4.4 Agents and the leader/child hierarchy

- **Sidebar.** As in A: leads indent under their space header (the lead's twisty under the space tile), children under their lead on tree lines, in both sidebar layouts (4.5). One line per row; a second line appears only for an agent that needs you (a Permission or Question tag and the request), because round 2 asked to keep the children as they are. An error shows as its icon and red wait time only (round 3); its text is in the tooltip, the peek, the tile and the agent itself.
- **Desk.** The hierarchy becomes the team on the canvas: lead and children in number order, the stage member big. Each tile has the glyph, `n · name` and wait time, a one-line note, then its last lines. A tile that waits on a permission carries Allow and Deny right on it.
- **Who leads (round 3).** The lead carries a neutral **Lead** mark: after its name in the stage head and in a grid island, at the start of the note line on its tile (where a child's reason tag sits, so the name keeps its room). With the lead on the stage, guide lines in the sidebar's tree-line color tie the children's tiles to it: under the stage they drop from the lead's glyph and branch to each child's glyph; beside the stage they run down the gap like the sidebar tree. With a child on the stage the head reads "child of <lead>" and the lead's tile carries the mark; no lines, because the stage is not the lead.
- **Owners light up.** Hovering a plan step or a change group in the right island outlines the tile of the agent that owns it.
- A solo agent fills the desk; its first child appears as a tile when the lead starts one.
- Sub-teams deeper than one level are not in the comp; the plan is a `+n` chip on the child's tile that opens its sub-team as a new tab.

### 4.5 Sidebar: sections, views, actions and drag and drop

Two layouts, the user's choice (round 3). One quiet two-icon switch in the sidebar head picks it (also Settings › Sidebar), and it is kept between visits (the comp keeps it in `localStorage`; Omnia would keep it in its settings). **Sections** is the default:

- **Spaces** (folded by default), with A's icons: a machine row with a laptop or server icon (`mini` over ssh, with an online dot), its spaces as A's space tile (a rounded square in the space's subtle color holding its dot), the most urgent state, `↓n` when the base moved, and the agent count. A space with more than one worktree lists them under it on tree lines with A's branch icon. A space row opens its tab, or its first team.
- **Agents · <view>** with the view menu (☰, or `⌥1` to `⌥9`): **By space** (the default, the quietest view), **By status**, then custom views, **New view…**, **Edit view…**. Space groups use the space tile, custom sections their color dot; the count sits by the name and the state on the right, as in A, on Spaces rows too. Pointing at a group head keeps its state: the state steps left and `⋯` takes the corner. Leads carry their numbered children on tree lines; a neutral space chip (like the port chip, no space color) sits on the right of each lead in views that mix spaces; a quick view shows its team or space without a section header, since the Agents header names it; elapsed time shows only on rows that wait, in ochre or red. A custom view ends with **Unsorted**; every view ends with a folded **Recently closed**. A **Pinned** group sits on top when something is pinned.
- **Terminals · By space**: plain terminals grouped by space, the port as a chip.

**Merged**: one tree of spaces, each holding its teams (leads with their children) and then its terminals, with Pinned on top and Recently closed at the end. Views live in Sections, so Merged has no view menu, no Save as view, no Quick view and no Move to section; search and filter chips work the same.

**A group's state (round 3).** A group header shows its most urgent state on the right: error, then needs you, then working, then done until that done agent has been opened. Unfolded, it shows only error and needs you, since its rows show the rest; folded, it shows all four. The same rule feeds the Spaces rows and the rail tiles.

Round 2 adds the five recommended items of `04-sidebar-ideas.md`:

| # | Item | In the comp |
|---|---|---|
| ★1 | Attention line | Removed in round 3: the Agents section already shows who needs you. `⌘⇧A` stays and walks the waits oldest first |
| ★2 | Row actions | `⋯` on hover, right-click or `⇧F10`: Open, Rename (`F2`, inline), New child (leads), Move to section, Pin, Copy session id, Stop, Close (a lead closes its team). Terminals: Open, Open localhost, Restart, Stop. Group headers: Close done (n), Mark all seen, Edit view, New work in this space |
| ★3 | Not seen | A lavender dot on agents that finished or replied since they were last on the stage; putting one on the stage clears it. By status gets a "Done, not seen" group |
| ★4 | Keyboard tree | One Tab stop for the whole tree (`role="tree"`, roving tabindex: the last focused row, else the open agent); inside it `↑` `↓` move, `←` `→` fold and go to the parent, `Home` `End`, `↵` opens, `Space` selects, `⌥↑` `⌥↓` move a team to the section above or below, letters and digits jump by name |
| ★5 | Multi-select | `⌘`-click and `⇧`-click; a bar under the tree offers Move, Pin, Close as text buttons and a clear `×`; `esc` clears |

Closing, moving, pinning and renaming each show a toast with Undo. The toast sits bottom-left over the status bar, clear of the tiles and their Allow and Deny.

- **Custom views.** The view editor sets a name and sections: color (click the dot to cycle), indent and outdent to nest (3 levels), delete (its agents go to Unsorted), add section. Stored in the hc doc `omnia.views` (the comp keeps it in memory).
- **Faster ways to make a view** (section 2 of `04-sidebar-ideas.md`, plus its gap 7). The editor stays for fine edits; these four make the first step cheaper:

| # | Item | In the comp |
|---|---|---|
| V1 | Rules (smart sections) | A section can hold rules as well as dragged teams: `space`, `status` (needs you, blocked, working, idle, done, not seen), `lead`, `machine`, `name contains`. Rules on one field match either; different fields must all hold; a chip's field flips `is` / `is not`. A team joins the first section, top to bottom, where any of its agents matches, and leaves when none does. A team you dragged in stays there. Membership is computed, so it costs no `hc label` writes. Add rules in the editor (funnel button per section) or from a section's `⋯` › Add a rule. A rule section shows a small funnel by its name; "Theme" in This week is one (`space is gh44-theme`) |
| V2 | Filter tokens, Save as view | Search takes `is:needs`, `space:theme`, `lead:"State tokens"`, `on:mini`, with `-` to exclude. A finished token (space or `↵`) becomes a chip; the funnel in the field picks them from a menu; `⌫` removes the last one. With a filter on, results show "n agents match" and **Save as view**: a view with one section holding those rules, its name field open in the Agents header |
| V3 | Quick view | A lead's `⋯` › Quick view of this team, or a space header's `⋯` › Quick view of this space. It opens a temporary view under a dashed "Quick view, not saved" bar with Keep and Discard. Switching to another view discards it |
| V4 | Drop on the Agents header | Dragging a row shows a dashed "+ New view" target on the Agents header. Dropping makes a view with that agent's team in one section and opens its name field in place |

Views made by V2 and V3 hide teams that are in no section, with one quiet "n other teams · Show" line; the editor's "Teams in no section" switches between Hide and Show in Unsorted. V5 (from a multi-selection) is not in the comp.
- **Drag and drop** follows today's `drop.js`, plus the tab row:

| Drag | Onto | Result |
|---|---|---|
| An agent row | A lead row in the same space | Becomes its child (re-parent), notes to it and both leads; toast with Undo |
| A child row | Its space header | Becomes top level |
| A top-level agent | A custom-view section header | Filed in that section |
| Any agent row | The tab row | Opens its team as a tab (or shows it if open) with that agent on the stage |
| A tab | Another place in the tab row | Reorders the tabs |
| Anything | Another space, itself, its own child | Refused; the hint under the pointer says why |

### 4.6 Terminal placement and proportions

The stage is the terminal. Its width depends on the layout and on what is open (1440 wide):

| Layout | Right island open | Right island closed | Sidebar collapsed too |
|---|---|---|---|
| Stage | ~56%, tiles in a strip under it | ~60%, tiles in a 272px column beside it | ~76% |
| Focus | ~56% | ~80% | ~95% |
| Grid | every member ~380px, 2 columns | 3 columns | 3 columns |

At 1280 the sidebar is 256px and the right island 320px; Stage keeps the strip. The stage head carries the glyph, `n · name`, "child of <lead>" as a link, the branch and context size, the Terminal / Clean control and a Focus button (`⤢`).

### 4.7 Default and clean modes in B

Clean mode is the shared one from 2.4 (`shared/clean.js`): same island, same Lilex, prompts in a lavender-barred band, replies with the clay dot. B adds:

- The mode is per member and kept while you move around the team; tiles always show the terminal tail, so the canvas never mixes two looks for one agent.
- A permission prompt can be answered in four places that all send the same `hc keys`: the clean-mode block (`1` `2` `3`), the tile's Allow and Deny, the peek, and Needs you in Overview.
- The input line lines up with the content: its `❯` sits on the terminal's text column, and in clean mode on the prompt band's `❯`. Round 2 removed the hint line under it.
- A setting hides child reports in clean mode for leads with many children.

### 4.8 New Work in B

New work is a dialog over the desk (round 2; round 1 had it as a tab): `⌘⇧N`, the New work row in the sidebar, a space's or a lead's menu, or a search with no match. The composer is the same one, and the pickers read as a sentence:

```
            ╭────────────────────────────────────────────────────────────────╮
            │ New work  Describe it, pick where, press ↵.                    │
            │                                                                │
            │ Fix the #171 review comments in the layout recipe_             │
            │                                                                │
            │ / skill   @ file   #171 or a link stays text in the prompt     │
            ├────────────────────────────────────────────────────────────────┤
            │ Start in [gh44-omnia ⌄] on [+ new worktree ⌄] as [an agent ⌄]  │
            │ on [this computer ⌄]                                           │
            ├────────────────────────────────────────────────────────────────┤
            │ Recent /gh44-address-review #171  /gh44-learn tidy             │
            │                                       Cancel esc   [Start ↵]   │
            ╰────────────────────────────────────────────────────────────────╯
```

"as" offers an agent, a lead, or a child of the current tab's lead (`omnia-child`); "New child of …" in a lead's menu preselects it. `↵` closes the dialog and opens the new agent's team as a tab at the end of the row (a child joins its lead's tab), named from the prompt until the agent names itself. `esc` closes the dialog and keeps the draft for next time.

### 4.9 Overview in B

The first icon tab opens the right island for the active **tab's** team, so moving the stage between members does not change it. Content as in A: title, objective, "Plan updated … by the lead", progress pips, Plan with owners, Needs you (answer in place: Allow once, Deny, Open), Blockers, Next, Decided, Recent activity folded. Hovering an owner outlines its tile on the desk.

### 4.10 Changes in B

The second icon tab lists the team's files grouped by agent, with a status per agent (In progress, Ready for review, Committed) and "Ask for a PR". Selecting a file puts its **diff on the stage** as an island with **Stage** (it toggles to Unstage) and **Discard file**, which throws away the file's changes with an Undo that brings back the file, its pending comments and the diff. Each line shows its old and new line number in a mono gutter, so a comment on "line 5" can be checked. The whole team, the author included, moves to the tiles, so you review the diff while watching the author work. `esc` or clicking a tile returns the stage.

**Review comments (round 3).** Click a line (or its `+` in the gutter, also reachable with Tab) to open a comment box under it; `↵` adds the comment, `⇧↵` breaks the line, `esc` cancels. Add as many as you like, on any file by the same author; each shows under its line as a note (a lavender rule on a quiet tint, "line n", Delete), not a card, and the composer is a borderless field in the same note. Once one exists, a bar at the foot of the diff says "3 comments on 2 files for 3 · task-doc" with **Discard comments** (with Undo) and **Submit review**. Until you submit, Changes shows "n pending" on the author and a count on each file that holds comments. Submit sends them to that author as one message (`hc send`), each as `path, line n: comment`, removed lines as `removed line n`. Comments wait while you switch files or close the diff, until you submit or discard. This replaces round 2's single comment field.

### 4.11 Attention line

Removed in round 3. Who needs you is in the rows (glyph and wait time), on a folded space (its most urgent state, 4.5), on the rail tiles and on the desk tiles; `⌘⇧A` still opens the oldest wait, then the next. The By status view is the long form.

### 4.12 Settings in B

The icon at the far right, or `⌘,`, opens a sectioned overlay like A's: General (start mode), Desk (layout for new tabs), Sidebar (Sections or Merged, peek on hover, not seen dots), New work, Terminal and clean (child reports in clean mode), Keyboard, Appearance (theme). Choosing a section swaps only the pane, so keyboard focus stays on the section you picked.

### 4.13 Factory room in B

Hidden in the comp until it ships (no icon tab, no Settings section). Once it ships, a Factory icon tab opens the pipeline in the right island. A ticket that runs is a team like any other: it opens as a tab, its agents become tiles, and its gates show as needs-you rows in the sidebar. A pipeline view could use the Grid layout to show one tile per running ticket.

### 4.14 Keyboard model in B

| Key | Action |
|---|---|
| `⌘K` | Search in the sidebar |
| `⌘⇧N` | New work (dialog) |
| `⌘\` | Terminal / Clean for the stage member |
| `⌘B` | Collapse the sidebar to the rail, or show it |
| `⌘1` to `⌘9` | Tab n |
| `⌥←` / `⌥→` | Previous / next team member onto the stage |
| `⌥↑` / `⌥↓` | Previous / next agent in the sidebar (on a focused row: move its team a section up or down) |
| `⌥1` to `⌥9` | Agents view: by space, by status, then custom views (Sections layout) |
| `⌘⇧L` | Cycle layout: Stage, Grid, Focus |
| `⌘⇧A` | Open the oldest wait, then the next |
| `⌘⇧O` / `⌘⇧D` | Right island on Overview / Changes (press again to close) |
| `⌘,` | Settings |
| `↑` `↓` `←` `→` `Home` `End` | Move and fold in the sidebar tree; letters jump by name |
| `F2` / `⇧F10` | Rename the focused agent / its actions |
| `⌘`-click, `⇧`-click, `Space` | Select several agents |
| `is:` `space:` `lead:` `on:` in search, `⌫` | Add a filter chip / remove the last one |
| `1` `2` `3` | Answer a permission prompt in clean mode |
| `esc` | Closes one layer: menu, peek, rename, selection, diff on stage, dialog |

### 4.15 Strengths

- A team that works in parallel is seen in parallel: a child that finishes, stalls or asks is visible without a click. This is the closest match to "understand which agents belong together" while they work.
- Teams from different spaces sit side by side as tabs, which matches how a day actually runs (a redesign here, a review there).
- Review happens on the desk: the diff takes the stage while its author keeps working in a tile.
- Attention shows where the agent is (row, folded space, rail tile, desk tile) and is answerable in place on the tile or in the peek.
- Keeps A's sidebar, views, drag and drop and clean mode, so most of `gh44-agents` and `gh44-spaces` carries over; the new parts are the desk and tiles.

### 4.16 Trade-offs

- With Overview open, the stage gets about 56% and the tiles are short (112px strip). Seeing the team well means closing the right island or using Grid.
- Live tiles are motion in the corner of your eye; a busy team can distract from the stage member. Tiles show tails only and do not animate beyond new lines.
- Tabs are a second organizing axis next to the sidebar; a team can be open as a tab and folded in the sidebar at once. Users must close tabs; the comp keeps Undo for that.
- A tile tail is not a terminal: scrolling back or typing needs the stage.
- Rewriting the Herdr layout per tab and per stage change depends on C1, C2 and C7.
- The sidebar now does more (row menus, selection, keys). Each piece is a known pattern, but there is more to discover; Settings › Keyboard lists it.

### 4.17 One system (round 2)

Round 2 unified sizes and states across the sidebar, tabs, islands, menus, dialogs and clean mode, in `b/desk.css`:

| Token | Value | Used by |
|---|---|---|
| `--head-h` | 40px | Sidebar top, tab row, island heads, dialog heads |
| `--row-h` | 28px | Every list row: sidebar rows and group headers, section headers, menu items, settings nav, changed files, closed rows |
| `--ctl-h` | 28px | Buttons, tabs, search, New work, fields (selects and text inputs share one style), segmented controls (outside), the toast |
| `--ctl-h-sm` | 24px | Every small control: buttons inside rows, tiles and island heads, row and group `⋯`, tab `×`, the search filter button, comment Delete, dialog close, segmented control buttons (Sections / Merged, Terminal / Clean), inline rename and view-name fields, switches (40 × 24) |
| Tags | 18px | Reason tags, the Lead mark, space and port chips: labels, not controls |
| Icons | 16 / 14 / 12px | 16 in tab row buttons, 14 in rows, menus and small buttons, 12 for chevrons |
| Gutter | 8px | Sidebar, menus, popovers; 16px inside islands and dialogs |

States are the same everywhere: hover `surface-hover`, selected `surface-active`, multi-selected `lavender-subtle`, keyboard focus a 2px lavender ring drawn inside the item so scroll areas never clip it, the active island a lavender border. Noise removed: the hint line under every input, the shortcut hints and needs-you pill in the status bar, the peek footer text, the queue explanation line, the full search placeholder; after the round 3 review also the New work subtitle and hint row, the "Select a file" line in Changes and "Synthetic data" in the status bar.

**Contrast (round 3 review).** Small text reaches 4.5:1 in both themes, using gh44 values only:

- Secondary text steps up one level where `fg-subtle` falls short: `fg-muted` in dialogs, menus, the peek head and on hovered rows. On a selected row (`surface-active`) secondary text is `fg-muted` in dark and `fg` in light (`--o-on-active`).
- State text has its own variants for wait times, reason tags and state headers: `--o-needs-text` is ochre in dark and ochre mixed 60% with `fg` in light; `--o-blocked-text` is red mixed 70% with `fg` in both. Glyphs, borders and dots keep the plain state colors.
- The Lead mark uses `fg` on `surface-active`.

### 4.18 Round 3 decisions

Round 3 was the last polish before implementation; no new visual language, only the eight items. Calls made without Gentrit, to confirm or reverse:

| # | Item | Decision |
|---|---|---|
| 1 | Errors | Only error rows lose the text line. Needs-you rows keep their Permission or Question line, since round 2 asked to keep the children rows as they are |
| 2 | Attention box | Removed, and with it the rail's needs-you count; the rail tiles carry the most urgent state. `⌘⇧A` stays |
| 3 | Two layouts | A two-icon switch in the sidebar head (Sections, Merged), also in Settings › Sidebar, kept between visits. Views, Quick view, Save as view, Move to section and `⌥1` to `⌥9` belong to Sections; round 1's One tree is gone |
| 4 | Review comments | Comments wait per author across files; the bar shows only once one exists; Discard has Undo; round 2's single comment field is gone |
| 5 | Leader and children | The existing neutral tag shape says Lead; guide lines only when the lead is on the stage, in the sidebar's tree-line color; none in Grid or with a diff on the stage |
| 6 | Icons from A | Space tile in every space header, Spaces row and rail tile; custom sections keep their color dot because a section is not a space; laptop and server for machines; branch icon for worktrees; A's pencil and trash |
| 7 | Collapsed state | The rule applies to every agent group, not only spaces; the count moves next to the name, the state to the right |
| 8 | Indentation | 18px so a lead's twisty sits under the header's tile; children keep their tree-line step |

The round 3 design review (`feedback/round-3-review.md`, 29/40) agreed with all eight and asked for 15 fixes, all applied: clean-mode lists render one item per line (shared `clean.css`, so A gets it too); the diff gains a line-number gutter and honest Stage, Discard file and Discard comments; comments are notes, not cards; Changes counts pending comments; light-theme contrast (above); By space is the default with neutral chips; every small control is 24 and dialog heads 40; Spaces rows put the count by the name; the selection bar fits; Settings keeps focus; the toast moved over the status bar; tab row signals no longer sit on their icons and Factory is hidden; the leftover copy is gone and a reply that quotes a multi-line message no longer shows raw `**`; and quick transitions skip cleanly. From its "left out" list: the tree is one Tab stop, and a group head keeps its state on hover. Decisions taken there: By space default with neutral chips (not the space tile), Factory hidden, light text variants blended from gh44 values, letters kept on the rail tiles.

---

## 5. Side by side

| | A · Roster | B · Desk |
|---|---|---|
| Center of the window | One terminal (the selected agent) | One team: the stage member's terminal plus live tiles of the rest |
| Tabs | Top-level agents of the selected agent's space | One per open team, from any space; reorder by drag |
| Sidebar | Spaces, Agents and Terminals as three sections, Agents with views | The same three sections with row actions and a keyboard tree, or Merged (one tree of spaces) as the user picks (round 3) |
| Hierarchy | Tree with lines in the sidebar | Tree in the sidebar, the team as tiles on the desk |
| Custom views | Agents view menu (`⌃1`–`⌃9`), view sheet | Lens menu (`⌥1`–`⌥9`), view editor |
| Drag and drop | Re-parent, detach, file into a section, rank slots | Re-parent, detach, file into a section, open as tab, reorder tabs |
| Terminal width at 1440 | ~53% (79% side island closed, 99% sidebar collapsed too) | Stage ~56% (60% / 76%), Focus up to 95%, Grid ~380px per member |
| Needs you | Wait time on rows, Needs you in Overview, `⌘⇧A` jumps | Wait time on rows, most urgent state on folded spaces, answer in place on tiles, `⌘⇧A` jumps |
| Overview | Side island, team of the selected agent | Right island, team of the active tab |
| Changes | Side island; the diff opens in it and widens it to 46% | Right island lists files; the diff opens on the stage, author moves to a tile |
| New Work | Centered overlay | Dialog with a sentence composer |
| Clean mode | Shared terminal look (2.4) | Same, plus answers from tile, queue and Overview |
| Settings | Overlay | Overlay |
| Factory | A sidebar group plus the side island | Right island; tickets run as team tabs |
| Best at | Supervising many teams; calm, one terminal at a time | Watching one team work in parallel; reviewing while it works |
| Weakest at | Seeing children work without switching | Terminal room with Overview open; visual motion |
| Carries over from today | Most of `gh44-agents`, `gh44-spaces`, `gh44-running` | The same sidebar code; the desk and tiles are new mods |

Both share: the island layout, search and New work in the sidebar, icon tabs top right, the sidebar toggle (`⌘B`), the task doc, the label contract, `omnia-work` / `omnia-child`, the terminal-look clean mode and its permission fallback, the state glyphs and tokens, custom views and the drag rules of `drop.js`.

---

## 6. Platform checks before Phase 3

Things both directions assume about Herdr that were not verified in this phase. Each is a small spike.

| # | Check | Why it matters | Fallback |
|---|---|---|---|
| C1 | A layout block can swap between `{agent:"focused"}` and a mod pane on a key, keeping the terminal alive | The clean toggle in both | Two tabs per agent (terminal tab, clean tab) and a focus switch |
| C2 | A mod block can be shown, hidden or resized from a key (`toggle`, `size: 0`) | A's task column, B's drawer, composer and tray | Overlays (`openOverlay`) for B's drawer |
| C3 | A mod can subscribe to hc events, or must poll | Clean mode refresh, roster and tray updates | 1s timer reading appended bytes |
| C4 | Selecting an agent in a mod focuses it so `{agent:"focused"}` shows its terminal, across Herdr tabs and spaces | Selection in both | `herdr-app do` focus command |
| C5 | Herdr accepts a `needs_you` theme key (D5) | State color in Herdr's own chrome | Omnia draws its own state; Herdr shows `blocked` |
| C6 | Reading the tail of a 38 MB transcript through `exec` stays under 50 ms | Clean mode on long sessions | Cache parsed blocks per session in `hub/` |
| C7 | Herdr can draw layout blocks as islands: rounded panels with gaps on a chrome background | The island layout from round 1 | Flat blocks with 1px borders, same structure |

---

## 7. Comps

`docs/redesign/comps/` is a small static site: plain HTML, CSS and JavaScript, no build step. Colors come from a vendored copy of `gh44-theme/palette/gh44.css` (at `816c4dc`; re-copy, do not edit), fonts are the installed Lilex and IBM Plex Sans. All data is synthetic, shaped like `terminal.list`, the task doc and git status.

Start it (already running as the `omnia-decision` terminal):

```sh
hc run --bg --outlive-parent --name omnia-decision "python3 -m http.server 4444 --directory docs/redesign/comps"
```

Open http://localhost:4444/.

| File | What |
|---|---|
| `index.html` | Decision page: switch A and B with `1` / `2` or the toggle, light and dark, a notes field per direction saved to localStorage |
| `direction-a.html` | A · Roster |
| `direction-b.html` | B · Desk |
| `shared/data.js` | Synthetic agents, sessions, tasks, changes |
| `shared/session.js` | One store and one session per agent; default and clean modes render the same entries, and both inputs append to them |
| `shared/base.css` | Type, space, radius and motion scales, state aliases (`--o-working: var(--gh44-sky)`), terminal styles |
| `shared/clean.js` | Terminal-look clean mode for both comps: prompt band, reply dot, child reports, permission block (overrides `Omnia.renderClean`) |
| `shared/clean.css` | Styles for the clean mode above |
| `shared/islands.css` | A's island shell: sidebar, tab row, islands, icon tabs, status bar |
| `b/desk.css` | B's shell: sidebar and rail, tab row, canvas layouts (Stage, Grid, Focus), tiles, right island, queue, peek, dialogs |
| `b/desk.js` | B's desk: tabs per team, stage and tiles, lens menu and view editor, drag and drop, New work tab, attention queue, settings |
| `b/desk-data.js` | B-only synthetic data: the "This week" custom view, shell output for the two terminals |

What works in both comps: select agents, fold leads, Terminal / Clean (`⌘\`), answer the clean-mode permission prompt, send a message in either mode and see it in the other, New Work (`⌘⇧N`), Overview (`⌘⇧O`), Changes with a diff (`⌘⇧D`), search (`⌘K`), needs you (`⌘⇧A`), custom views with an editor, drag and drop with Undo, sidebar collapse (`⌘B`), Settings. B also: a theme switch in Settings, tabs per team, Stage, Grid and Focus layouts (`⌘⇧L`), tile to stage morph (View Transitions, off under reduced motion), peek on hover. A browser may keep some `⌘` keys for itself (`⌘⇧N` opens a private window in most browsers); the comps accept `⌃` for every `⌘` binding.

What the comps do not show: real hc data, the astronaut icon set, the factory beyond its placeholder, sub-teams deeper than one level.

---

## 8. Process notes

- Impeccable mode: **Operate**. The visual world is pinned (GH44 palette, Lilex and IBM Plex Sans, D1 to D5), so the exploration is structural: navigation model, how the work areas divide the window, what leads, and where attention lands.
- `impeccable concept-seed` refused to deal structures without a `PRODUCT.md`. Per `02` section 4, `PRODUCT.md` is written in Phase 3 and this phase commits only `docs/redesign/`, so the two structures here come from the brief and the audit (seed: none, unavailable).
- Contrast: all text uses `fg`, `fg-muted` or `fg-subtle` (4.2:1 or better on every surface in both variants, per `02` 1.6); `fg-faint` only draws the dashed "to do" glyph.
- Daintree and Orca: taken from them are the attention order and Quiet state (Daintree), "tint means look here" and per-space layout memory (Orca). B's round 1 rework also takes Daintree's grid of live agents, scoped to one team. Not taken: their boards, multiple attention surfaces, and the separate chat surface (Omnia's clean mode is the same session).
