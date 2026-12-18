# 03. Two directions for a standalone Omnia

Phase 2 of the Omnia redesign: two product and UX directions that differ in structure, not in color. Both run on the same platform, data and tokens. This document does not pick a winner.

- **A · Roster**: everything in view. A tree of spaces, leads and children on the left, the terminal in the center, the selected team's task on the right. Navigation is spatial: look, then click or step.
- **B · Desk**: one task in view. Spaces on a thin rail, the selected task's team as a strip above a full-width terminal, attention collected in a tray at the bottom. Navigation is focus and jump: switch task, the whole desk changes.

Clickable comps: `docs/redesign/comps/` (see [Comps](#7-comps)). Sources: the brief (`gh44-omnia-redesign-prompt.md`, sections 3 to 11 and 14), [01-audit.md](01-audit.md), [02-design-foundation-input.md](02-design-foundation-input.md), daintree.org and orca.dev.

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
| Shows | Everything Claude Code prints | Your prompts, the agent's replies, child reports as one line, a working line |
| Type | Lilex 13/1.5 | Plex Sans 15/1.6, 72ch measure; code stays Lilex |
| Input | The terminal itself | A text field that runs `hc send <terminal> "<text>"` |
| Toggle | `⌘\` or the Terminal / Clean control in the pane header | Same |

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

### 3.1 Philosophy

**Everything you run is always in view.** The left column is the whole organization of work, from the most urgent item down to the last idle agent: spaces, leads, children, terminals. The center is the terminal of whatever you selected. The right column is the plan of the team that agent belongs to. You never ask "where is X"; you look.

It keeps today's mental model (sidebar, terminal, panel) and makes each part do one job: the roster replaces the Spaces, Agents and Terminals lists; the task column replaces the Omnia panel's five tabs with two.

### 3.2 Layout: main workspace

1440 × 900. Roster 296px, task column 368px (collapsible), terminal gets the rest (~776px, 54%).

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ● ● ●  ◐ Omnia   ● gh44-omnia › Omnia redesign            [⌕ Jump to agent, space, command ⌘K] [New work ⌘⇧N] ⚙ │
├────────────────────────┬────────────────────────────────────────────────┬────────────────────────────┤
│ [Spaces│Status│Review] │ ◌ Omnia redesign  ⎇ omnia-v2  61k ctx  [Terminal│Clean] ⌘\  ▣ │ Overview │ Changes 6      │
│                        ├────────────────────────────────────────────────┼────────────────────────────┤
│ ! Needs you   3 oldest │ > Lead the Omnia redesign phase 2. Children…   │ Omnia redesign             │
│ ! 2 · clean-view    6m │ ✻ Thought for 6s                               │ Decide Omnia's standalone  │
│   Permission  Bash …   │ ⏺ I'll split this into three children…         │ direction and land its…    │
│ ⊠ 2 · herdr-theme  11m │ ⏺ Bash(omnia-child --name clean-view …)        │ Plan updated 9 min ago     │
│   Error  Herdr rejects │   ⎿  started 2 · clean-view (t43)              │                            │
│ ! learn tidy        2m │ ⏺ Bash(omnia-task step 3 working …)            │ Progress  2 of 7 steps     │
│   Question  Merge two… │   ⎿  task T1 updated (v14)                     │ ✓ Audit the current…  Dec 17│
│                        │ > [omnia] child audit (t42) done: …            │ ✓ Design foundation…  Dec 17│
│ ⌄ ● gh44-omnia   ⌘1    │ ⏺ 1 · audit is done. Three children…           │ ! Clean view…   2·clean-view│
│   1 needs you · 3 work │ ⏺ Bash(hc wait --children any)                 │ ◌ Task doc CLI   3·task-doc │
│ ◌ Omnia redesign    4  │ ✻ Waiting on children… (14m 02s)               │ ◌ Two directions 4·directions│
│ │ Waiting on 3 children│                                                │ ┄ Pick a direction      you │
│ ├ ✓ 1 · audit      1h  │                                                │ ┄ Phase 3: tokens PR        │
│ ├ ! 2 · clean-view 6m  │                                                │                            │
│ ├ ◌ 3 · task-doc   4m  │                                                │ Needs you 1                │
│ └ ◌ 4 · directions 9m  │                                                │ Allow 2 · clean-view to…   │
│ ○ fix new-agent focus  │                                                │ [Answer in 2 · clean-view] │
│ ▭ omnia-decision :4444 │                                                │ Blockers 0 · None.         │
│ › ● gh44-theme   ⌘2    │                                                │ Next                       │
│ › ● gh44-brain   ⌘3    │                                                │ Lead merges the children's │
│ Recently closed 2      │ ┌────────────────────────────────────────────┐ │ commits, then asks you…    │
│ ≋ Factory        later │ │ >                                          │ │ › Recent activity 3        │
└────────────────────────┴─┴────────────────────────────────────────────┴─┴────────────────────────────┘
```

Herdr layout (sketch):

```json
{ "titlebar": "none", "root": { "column": [
  { "mod": "omnia-titlebar", "size": 40 },
  { "row": [
    { "mod": "omnia-roster", "size": 296 },
    { "column": [ { "mod": "omnia-pane-head", "size": 40 }, { "agent": "focused", "swap": "omnia-clean" } ] },
    { "mod": "omnia-task", "size": 368, "toggle": "⌘⇧O" }
  ] }
] } }
```

### 3.3 Navigation

- One level of navigation: the roster. There are no pages; Overview and Changes are tabs of the right column, scoped to the selected agent's team.
- The roster has views (segmented control, `⌃1` to `⌃9`): **Spaces** (default tree), **Status** (flat by state, lead name as a prefix), and each **custom view** with its nested sections. The Needs you group stays pinned on top in every view.
- `⌘K` Jump: agents, spaces, terminals and commands in one list. Typing a sentence with no match offers "Start as new work".
- The title bar shows where you are: space › lead › agent.

### 3.4 Agents and the leader/child hierarchy

- A lead is a bold row with a child count; children nest under it with tree lines and keep their numbers (`2 · clean-view`). Disclosure folds a team to one row.
- Each row has two lines: name and wait time, then what it is doing now (the status message), with a reason badge for needs-you and blocked.
- Drag a row onto a lead to re-parent (existing behavior, labels plus notes to the three agents). Drag onto a custom-view section to file it.
- Dozens of agents: spaces fold, teams fold, Status view flattens, a Compact density drops the second line. The Needs you group never folds.

### 3.5 Spaces

Spaces are sections of the roster with a color dot, branch, a counts line ("1 needs you · 3 working · 1 done") and their non-agent terminals with ports. Machine shows in the counts line when it is not local. `⌘1` to `⌘9` jump to a space.

### 3.6 Terminal placement and proportions

Center column, between two persistent side columns. About 54% of the width with both open; about 79% with the task column closed (`▣` in the pane header, or `⌘⇧O` / `⌘⇧D` to reopen on a tab). The pane header carries the agent's name, its lead (a link), branch, context size and the mode toggle.

### 3.7 Default and clean modes in A

The toggle sits in the pane header, where the terminal is. Clean mode keeps the same column and measures replies at 72ch centered. A permission prompt shows inline in the conversation:

```
├────────────────────────────────────────────────┤
│ ! 2 · clean-view  in Omnia redesign   [Terminal│Clean] ⌘\ │
├────────────────────────────────────────────────┤
│   ┌────────────────────────────────────────┐   │
│   │ Spike clean mode: render the transcript│   │  ← your prompt, surface block
│   └────────────────────────────────────────┘   │
│   I'll read the session id from the            │  ← reply, Plex Sans 15
│   revive.session label and parse the JSONL…    │
│                                                │
│   ┌ ! 2 · clean-view wants to run Bash ─────┐  │
│   │ python3 …/readview.py --session 7f3e…   │  │
│   │ [Allow once 1] [Allow python3 2] Deny 3 │  │  ← hc keys on the same terminal
│   │ ▭ Open in terminal ⌘\                   │  │
│   └─────────────────────────────────────────┘  │
│   ┌─────────────────────────────────────────┐  │
│   │ Message 2 · clean-view              [↑] │  │  ← hc send
│   └─────────────────────────────────────────┘  │
│   Same session as the terminal · hc send       │
```

### 3.8 New Work in A

A centered overlay over the whole window, like today's box, prefilled with the selected agent's space. The new agent appears in the roster, selected, with its terminal in the center.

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

The right column's first tab: title, objective, "Plan updated 9 min ago by the lead", then Progress (steps with glyph, owner or date), Needs you (open decisions, each with "Answer in <agent>"), Blockers, Next, Decided, and Recent activity folded. It answers the brief's seven questions top to bottom in one scroll. It follows the selected agent's **team**, so it only changes when you move to another task, not on every focus change inside a team.

### 3.10 Changes in A

The right column's second tab. Selecting a file widens the column to 46% and shows the diff under the file; the terminal narrows but stays in the center.

```
├──────────────────────────────┬───────────────────────────────────────────────────┤
│ ◌ Omnia redesign [Term│Clean]│ Overview │ Changes 6                              │
│                              │ Omnia redesign                                    │
│ (terminal, narrower)         │ ◌ 3 · task-doc                  Ready for review  │
│                              │   gh44-omnia/bin/omnia-task             +88 −0    │
│                              │   ┌ bin/omnia-task  Stage Discard [Comment to 3]┐ │
│                              │   │ @@ -0,0 +1,88 @@                            │ │
│                              │   │ + #!/usr/bin/env bash                       │ │
│                              │   │ + doc="omnia.task.$(hc label get …)"        │ │
│                              │   └─────────────────────────────────────────────┘ │
│                              │   tests/omnia-task.test.js              +64 −0    │
│                              │   [Ask for a PR]  Open agent                      │
│                              │ ◌ 2 · clean-view                     In progress  │
│                              │ ✓ 1 · audit                    Committed 0c3d929  │
```

### 3.11 Settings in A

`⌘,` opens a sectioned overlay (sections from 2.7 on the left, rows on the right). Settings is a place you visit rarely, so it does not take a column.

### 3.12 Factory room in A

A factory pipeline becomes a roster group, like a space: the pipeline's name, a counts line per stage, its tickets as rows (each ticket's agent nested under it when running). The task column shows the pipeline doc: stages, the ticket list, and the gates that wait for you. The roster entry "Factory · later" marks the place today.

```
│ ≋ Billing tickets   ⌘4   │   right column: Pipeline
│   2 ready · 1 running ·  │   Backlog 4 · Ready 2 · In progress 1
│   1 needs you            │   Needs you 1 · Done 3
│ ! WEB-212  plan approval │   WEB-212 waits for plan approval
│ ◌ WEB-207  implement     │   [Approve plan] [Open agent]
│ ┄ WEB-215  ready         │
```

### 3.13 Keyboard model in A

| Key | Action |
|---|---|
| `⌘K` | Jump to agent, space, terminal or command |
| `⌘⇧N` | New work |
| `⌘\` | Terminal / Clean |
| `⌥↑` / `⌥↓` | Previous / next row in the roster (`⌘[` / `⌘]` too) |
| `⌘⇧A` | Next item that needs you |
| `⌘1` to `⌘9` | Jump to space |
| `⌃1` to `⌃9` | Roster view |
| `⌘⇧O` / `⌘⇧D` | Task column on Overview / Changes (press again to close) |
| `⌘,` | Settings |
| `1` `2` `3` | Answer a permission prompt shown in clean mode (focus in the prompt) |

### 3.14 Strengths

- Zero hunting: every agent, its state and its team are visible at once, which is the closest match to "understand which agents belong together".
- Familiar shape (sidebar, editor, inspector), so it reads as a working tool on day one; mod code for the roster can grow out of `gh44-agents` and `gh44-spaces`.
- Overview is always on screen next to the terminal, so progress is visible without a keystroke.
- Leads and children are drawn as a tree, the most direct picture of the hierarchy.

### 3.15 Trade-offs

- The terminal gets about 54% of the width with both columns open. Long Claude Code lines wrap; closing the task column fixes it, at the cost of hiding Overview.
- Three columns all the time. It is the shape the brief calls "competing columns" in today's Omnia, now with clearer jobs, but still dense.
- The Needs you group repeats rows that also sit in the tree. Two places for one agent, on purpose, but still a repeat.
- At 30+ agents the roster scrolls; folding helps, but the "see everything" promise weakens.
- Diff review squeezes the terminal further (46% column).

---

## 4. Direction B · Desk

### 4.1 Philosophy

**One task at a time; attention comes to you.** The unit you work in is a task: a lead and its children, or a solo agent. The desk shows that task: its team across the top, the selected member's terminal across the full width, and the plan in a drawer under it when you want it. Everything that needs you, in any space, collects in one tray at the bottom with numbered answers. Switching task swaps the whole desk.

It drops the persistent list on purpose. The brief asks for no overwhelming dashboard and for clarity at dozens of agents; B gets there by showing less, not by folding more.

### 4.2 Layout: main desk

1440 × 900. Rail 56px, header 96px (task line plus team strip), tray 38px collapsed. The terminal gets the full remaining width (~1384px, 96%) and about 75% of the height.

```
┌────┬─────────────────────────────────────────────────────────────────────────────────────────────────┐
│●●● │ ● gh44-omnia omnia-v2  Omnia redesign ⌄ ⌘O  ▬▬▬▬▬▬▬  2 of 7  Decide Omnia's standalone…  [⌕ Jump ⌘K] [New work ⌘⇧N] │
│[om]│ ┌──────────────────┐   ┌───────────────┐ ┌────────────────┐ ┌──────────────┐ ┌──────────────┐  [Terminal│Clean] ⌘\  │
│ !  │ │◌ Omnia redesign ⌘0│ ─ │✓ 1 · audit ⌘1 │ │! 2 · clean-view│ │◌ 3 · task-doc│ │◌ 4·directions│  ☑ Overview 1  ± Changes 6 │
│[th]│ │ Waiting on 3 child│   │ 01-audit.md…  │ │ Permission · …  │ │ Writing bin/…│ │ Drafting 03… │             │
│ ⊠  │ └──────────────────┘   └───────────────┘ └────────────────┘ └──────────────┘ └──────────────┘             │
│[br]├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ !  │ ◌ Omnia redesign  Working · 14m  ⎇ omnia-v2  61k ctx                                               │
│[he]├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ +  │ > Lead the Omnia redesign phase 2. Children for the audit follow-ups: clean view spike, task doc…  │
│    │ ✻ Thought for 6s                                                                                  │
│    │ ⏺ I'll split this into three children and keep the plan in the task doc.                          │
│    │ ⏺ Bash(omnia-child --name clean-view "Spike clean mode: render the transcript in a mod pane")      │
│    │   ⎿  started 2 · clean-view (t43)                                                                 │
│    │ …                                                                                                 │
│    │ ✻ Waiting on children… (14m 02s · hc wait --children any)                                        │
│ ≋  │ ┌──────────────────────────────────────────────────────────────────────────────────────────────┐ │
│ ⚙  │ │ >                                                                                            │ │
├────┼─┴──────────────────────────────────────────────────────────────────────────────────────────────┴─┤
│    │ ! 3 need you  2 · clean-view · gh44-omnia · Permission · Bash python3 readview.py · 6m      ⌘⇧A ⌃ │
└────┴──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

Herdr layout (sketch):

```json
{ "titlebar": "none", "root": { "row": [
  { "mod": "omnia-rail", "size": 56 },
  { "column": [
    { "mod": "omnia-desk-head", "size": 96 },
    { "mod": "omnia-composer", "size": 0, "toggle": "⌘⇧N" },
    { "agent": "focused", "swap": "omnia-clean" },
    { "mod": "omnia-drawer", "size": "46%", "toggle": "⌘⇧O" },
    { "mod": "omnia-tray", "size": 38 }
  ] }
] } }
```

### 4.3 Navigation

Three levels, each one control, all on screen:

| Level | Control | Keys |
|---|---|---|
| Space | Rail tile (color, two letters, badge when something inside needs you or is blocked) | `⌥1` to `⌥9` |
| Task | Task switcher on the task line (popover) | `⌘O`, arrows, `↵` |
| Agent | Team strip member | `⌘0` lead, `⌘1` to `⌘9` children, `⌥←` / `⌥→` |

- The task switcher popover has three tabs: **this space** (tasks, terminals, recently closed), **all spaces** (tasks grouped by space), and each **custom view** (sections from `omnia.views`). Custom views live here, as lenses over tasks.
- Each space remembers its last task and agent (Orca's per-worktree memory), so `⌥2` returns you exactly where you were.
- `⌘K` Jump covers agents, tasks, spaces and commands for anything the three controls do not reach.

### 4.4 Agents and the leader/child hierarchy

- The team strip draws the hierarchy left to right: the lead first, a connector, then its children in number order, each a two-line member (name with its key, then what it is doing). Needs-you and blocked members get an ochre or red outline.
- A child's own children (grandchildren) show as a breadcrumb member at the end of the strip ("+2 under 3 · task-doc") that opens that sub-team in the strip.
- A solo agent's strip holds one member and a hint that children appear there when it starts one.
- Re-parent: drag a member onto another task in the switcher, or "Move to lead…" in Jump.
- Dozens of agents: only the current team (usually 1 to 6) is drawn. The rest is one keystroke away and summarized by the rail badges and the tray.

### 4.5 Spaces

Spaces are rail tiles. A badge shows the worst state inside (needs you, then blocked). Hover shows name and counts. `+` on the rail opens New Work in a new space (`omnia-work`). Terminals with ports live in the task switcher under "Terminals" for that space.

### 4.6 Terminal placement and proportions

Full width under the header: about 96% of the width and 75% of the height with drawer and composer closed. Opening the drawer takes 46% of the height under the terminal; the terminal never leaves the top-center. A who-line above the terminal names the agent, its state, wait time, branch and context size.

### 4.7 Default and clean modes in B

The toggle sits at the right of the team strip, so it is next to the agent you picked. Clean mode uses the same full-width area with the 72ch column centered. The permission fallback is the same block as in A, and it is also reachable without switching agents from the tray (see 4.11).

```
├────────────────────────────────────────────────────────────────────────────────────┤
│ ! 2 · clean-view  Needs you · 6m  ⎇ omnia-v2  42k ctx                               │
├────────────────────────────────────────────────────────────────────────────────────┤
│                ┌──────────────────────────────────────────────┐                    │
│                │ Spike clean mode: render the transcript…     │                    │
│                └──────────────────────────────────────────────┘                    │
│                I'll read the session id from the revive.session label…            │
│                ┌ ! 2 · clean-view wants to run Bash ──────────┐                    │
│                │ python3 …/readview.py --session 7f3e…        │                    │
│                │ [Allow once 1] [Allow python3 2] Deny 3  ▭ Open in terminal ⌘\    │
│                └──────────────────────────────────────────────┘                    │
│                ┌──────────────────────────────────────────┐                        │
│                │ Message 2 · clean-view               [↑] │                        │
```

### 4.8 New Work in B

An inline composer that drops in above the terminal, under the team strip; the terminal stays visible below it. The pickers read as a sentence. `↵` starts and the desk switches to the new task (or adds the new member to the strip for "Child of …").

```
├────────────────────────────────────────────────────────────────────────────────────┤
│ Add a needs_you key to the Herdr theme schema_                  [Start ↵] Cancel esc│
│ in [gh44-omnia ⌄] on [+ new worktree ⌄] as [New task (agent) ⌄] on [local ⌄]        │
│                                                    / skill  @ file  # passed as text│
├────────────────────────────────────────────────────────────────────────────────────┤
│ ◌ Omnia redesign  Working · 14m  (terminal continues below)                         │
```

### 4.9 Overview in B

A bottom drawer (`⌘⇧O`, or the Overview button on the strip with the count of open decisions and blockers). Its shape is a horizontal track: the plan reads left to right like the team strip above it, then four columns.

```
├──────────────────────────────────────────────────────────────────────────────────────┤
│ (terminal, 54% height)                                                               │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ [Overview ⌘⇧O] Changes ⌘⇧D                                                        ✕ │
│ Omnia redesign  Decide Omnia's standalone direction…              Plan updated 9 min │
│  ✓───────────✓───────────!───────────◌───────────◌───────────┄───────────┄          │
│  Audit the   Design      Clean view  Task doc    Two         Pick a      Phase 3:   │
│  current…    foundation  2·clean-view 3·task-doc  directions  direction   tokens PR  │
│  Dec 17      Dec 17                               4·directions you                   │
│                                                                                      │
│  Needs you 1             Blockers 0         Next                    Recent 3         │
│  Allow 2 · clean-view…   None.              Lead merges the         1 · audit… 1h    │
│  [Answer in 2·clean-view] Decided 2         children's commits…     2 · clean… 6m    │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ ! 3 need you …                                                                       │
```

Like A, it follows the task, not the focused member, so moving between children does not change it.

### 4.10 Changes in B

The same drawer, second tab: file list grouped by agent on the left, the diff on the right at full drawer width. The terminal stays above at about 54% height.

```
│ Overview  [Changes ⌘⇧D]                                                           ✕ │
│ ◌ 3 · task-doc    Ready for review │ gh44-omnia/bin/omnia-task  Stage Discard [Comment to 3] │
│   bin/omnia-task         +88 −0    │ @@ -0,0 +1,88 @@                                 │
│   tests/omnia-task.test  +64 −0    │ + #!/usr/bin/env bash                            │
│   [Ask for a PR]                   │ + # omnia-task: read and update the task doc…    │
│ ◌ 2 · clean-view       In progress │ + doc="omnia.task.$(hc label get …)"             │
│ ✓ 1 · audit     Committed 0c3d929  │ + hc doc set "$doc" --if-version "$version" …    │
```

### 4.11 The tray: one attention surface

Collapsed, it is one line: count, then the oldest item. `⌘⇧A` opens it and focuses the list; digits jump to an item. Permission items can be answered in place (Allow, Deny send `hc keys`), without leaving the current task. It replaces A's pinned group and Herdr's "needs you" space marker: one list, ordered Permission, Error, Question, longest wait first.

```
├──────────────────────────────────────────────────────────────────────────────────────┤
│ ! 3 need you  2 · clean-view · gh44-omnia · Permission · Bash python3 readview.py  ⌘⇧A ⌄│
│ [1] ! 2 · clean-view gh44-omnia  Permission  Bash · python3 readview.py  6m [Allow] Deny [Open] │
│ [2] ⊠ 2 · herdr-theme gh44-theme Error  Herdr rejects theme key needs_you 11m      [Open] │
│ [3] ! learn tidy gh44-brain      Question  Merge two sections of code.md?  2m      [Open] │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

### 4.12 Settings in B

The drawer again (`⌘,` or the rail's sliders button): three columns of settings under the terminal. Every secondary surface in B lives in the same drawer, so there is one place things open and one way to close them (`esc`).

### 4.13 Factory room in B

The rail's factory button opens a pipeline as a drawer tab: stages as columns (Backlog, Ready, In progress, Needs you, Done) with tickets in them. A running ticket is a task like any other: selecting it puts its agent team on the strip and its terminal in the center, and its gates arrive in the tray. The factory reuses the desk instead of adding a screen.

### 4.14 Keyboard model in B

| Key | Action |
|---|---|
| `⌘K` | Jump to agent, task, space or command |
| `⌘⇧N` | New work (inline composer) |
| `⌘\` | Terminal / Clean |
| `⌘O` | Task switcher |
| `⌘0` / `⌘1` to `⌘9` | Lead / child n in the team strip |
| `⌥←` / `⌥→` | Previous / next team member |
| `⌥1` to `⌥9` | Space (returns to its last task) |
| `⌘⇧A` | Open the tray; then `1` to `9` jump to an item |
| `⌘⇧O` / `⌘⇧D` | Drawer on Overview / Changes (press again to close) |
| `⌘,` | Settings in the drawer |
| `esc` | Closes one layer: popover, composer, tray, drawer |

### 4.15 Strengths

- The terminal gets nearly the whole window; Claude Code's long lines and tables fit. It is the most literal reading of "the terminal is the heart".
- Quiet at any scale: 5 agents or 50, the screen shows one team. Attention from everywhere still reaches you through the tray and rail badges.
- One attention surface (the tray) and one place for secondary content (the drawer). No repeated rows.
- The hierarchy reads as a team (lead, then numbered children) with direct keys, matching how leads and `omnia-child` already number children.
- New Work and the factory reuse the desk instead of adding overlays or screens.

### 4.16 Trade-offs

- You cannot see every agent at once. "What is everything doing" takes the task switcher's All spaces tab or `⌘K`; the rail shows only the worst state per space.
- More modes to learn: rail, task switcher, strip, drawer, tray. Each is simple; together they are less obvious than one list on day one.
- Overview is one keystroke away instead of always visible; progress is summarized only by the pips and "2 of 7" on the task line.
- The team strip runs out of width at about 7 children on a laptop and scrolls.
- Further from today's code: rail, desk head, drawer and tray are new mods; less of `gh44-agents` carries over as is.

---

## 5. Side by side

| | A · Roster | B · Desk |
|---|---|---|
| Unit on screen | Everything you run | One task (a team) |
| Navigation | Spatial: one tree, views over it | Focus: space › task › agent, one control each |
| Hierarchy | Vertical tree with lines | Horizontal team strip, numbered keys |
| Spaces | Roster sections | Rail tiles with a worst-state badge |
| Custom views | Roster views (`⌃1`–`⌃9`) | Tabs in the task switcher |
| Terminal width at 1440 | ~54% (79% with the task column closed) | ~96% |
| Needs you | Group pinned on top of the roster | Tray at the bottom, answer in place |
| Overview | Right column, always visible | Bottom drawer, horizontal track |
| Changes | Right column, widens to 46% | Bottom drawer, list and diff side by side |
| New Work | Centered overlay | Inline composer above the terminal |
| Settings | Overlay | Drawer |
| Factory | A roster group plus the task column | A drawer tab; tickets run as tasks on the desk |
| Best at | Supervising many teams at a glance | Working deeply in one team while staying reachable |
| Weakest at | Terminal room; density | Seeing everything at once |
| Carries over from today | Most of `gh44-agents`, `gh44-spaces` | Pure logic and CLIs; most mods are new |

Both share: the task doc, the label contract, `omnia-work` / `omnia-child`, the clean-mode mod, the permission fallback, the state glyphs and tokens, Jump, and the New Work model.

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
| `shared/base.css` | Type, space, radius and motion scales, state aliases (`--o-working: var(--gh44-sky)`), terminal and clean styles |

What works in both comps: select agents, fold leads (A) or move along the team (B), Terminal / Clean (`⌘\`), answer the clean-mode permission prompt, send a message in either mode and see it in the other, New Work (`⌘⇧N`), Overview (`⌘⇧O`), Changes with a diff (`⌘⇧D`), Jump (`⌘K`), next needs you (`⌘⇧A`), Settings. A browser may keep some `⌘` keys for itself (`⌘⇧N` opens a private window in most browsers); the comps accept `⌃` for every `⌘` binding.

What the comps do not show: real hc data, drag to re-parent, the astronaut icon set, the factory beyond its placeholder, sub-teams deeper than one level.

---

## 8. Process notes

- Impeccable mode: **Operate**. The visual world is pinned (GH44 palette, Lilex and IBM Plex Sans, D1 to D5), so the exploration is structural: navigation model, how the work areas divide the window, what leads, and where attention lands.
- `impeccable concept-seed` refused to deal structures without a `PRODUCT.md`. Per `02` section 4, `PRODUCT.md` is written in Phase 3 and this phase commits only `docs/redesign/`, so the two structures here come from the brief and the audit (seed: none, unavailable).
- Contrast: all text uses `fg`, `fg-muted` or `fg-subtle` (4.2:1 or better on every surface in both variants, per `02` 1.6); `fg-faint` only draws the dashed "to do" glyph.
- Daintree and Orca: taken from them are the attention order and Quiet state (Daintree), "tint means look here" and per-space layout memory (Orca). Not taken: their boards, multiple attention surfaces, and the separate chat surface (Omnia's clean mode is the same session).
