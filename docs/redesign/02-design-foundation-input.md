# 02. Design foundation input

Phase 1 input for the Omnia redesign: what the GH44 design system gives today, what the agent workspace needs on top of it, the Impeccable design context, and what to take from Daintree and Orca.

Sources read:

- Brief `gh44-omnia-redesign-prompt.md`, sections 4, 5, 12, 14 and 15.
- `gh44-theme` at `816c4dc`: `palette/tokens.json`, `palette/gh44.css`, `scripts/build.mjs`, `shadcn/gh44.css`, `herdr/gh44-*.json`, `fonts/README.md`.
- Omnia on `omnia-v2`: `docs/*.png`, `docs/preview.html`, `gh44-omnia/mods/**` (color, type and radius usage).
- https://daintree.org (home, canopy, docs: features, ui-layout, agents/states, review-hub) and https://orca.dev (home, docs, changelog, agents-sessions, tabs-panes-splits, notifications). Text only: no screenshots, CSS or fonts were visible from either site.

This document is input, not decisions. Open decisions are marked **Decide** and collected at the end.

---

## 1. GH44 token inventory

### 1.1 Structure

`palette/tokens.json` (v1.1.0) is the single source. `scripts/build.mjs` reads it and writes every integration (Zed, Warp, Herdr, GitHub, Linear, Slack, Telegram, Chrome, shadcn, `palette/gh44.css`).

| Layer | What it holds | Where |
| --- | --- | --- |
| Fonts | `mono` Lilex, `sans` IBM Plex Sans, with fallback stacks | `tokens.json > font` |
| Radius | One value, `0.5rem` | `tokens.json > radius` |
| Neutrals | 13 per variant, named by job (`bg` ... `fg`) | `tokens.json > variants.*.neutral` |
| Hues | 8 per variant, named by color | `tokens.json > variants.*.hue` |
| Roles | 6 aliases from role to hue | `tokens.json > roles` |
| Derived steps | `-solid` (light-variant hue in both modes), `-subtle` (hue at 15% light / 30% dark alpha), `on-solid` | generated in `build.mjs` |
| Code colors | added sage, deleted red, modified sky, line and word tints | `build.mjs > codeColors()` only |
| ANSI 16 | normal from hues, bright mixed 25% to white (dark) or 18% to black (light) | `build.mjs > ansi()` |
| App state colors | `working`, `blocked`, `done`, `idle`, `unknown` | `build.mjs > herdrTheme()` only |

### 1.2 Neutrals

| Token | Dark | Light | Job |
| --- | --- | --- | --- |
| `bg` | `#101114` | `#FAF7F3` | App and terminal background |
| `bg-subtle` | `#17181C` | `#F2ECE5` | Chrome, sidebar (Herdr `canvas`/`chrome`/`surface`) |
| `surface` | `#1D1F22` | `#EAE2D9` | Popovers, raised controls |
| `surface-hover` | `#24262B` | `#E2D8CD` | Hover |
| `surface-active` | `#2B2D33` | `#D9CDC0` | Selected row, pressed, terminal selection |
| `border-subtle` | `#232428` | `#E4DAD0` | Hairlines inside a region |
| `border` | `#33353B` | `#D2C4B6` | Region edges, inputs |
| `fg-disabled` | `#55585F` | `#B3ACA4` | Disabled text |
| `fg-faint` | `#5C5F66` | `#A39C94` | Decoration only (fails 3:1, see 1.6) |
| `fg-subtle` | `#868A92` | `#6E6A66` | Secondary text, idle |
| `fg-muted` | `#A8ABB2` | `#5F6269` | Tertiary labels that still need reading |
| `fg-code` | `#CCCED3` | `#2B2D30` | Code and terminal body |
| `fg` | `#DFE1E5` | `#2B2D30` | Primary text |

Note: in light, `fg-muted` is darker than `fg-subtle`; in dark it is lighter. Both read as "less than fg", but the order flips. Omnia should pick one of them per job, not rely on their order.

### 1.3 Hues and roles

| Hue | Dark | Light | Role today |
| --- | --- | --- | --- |
| `clay` | `#C59172` | `#B64309` | `brand` (Zed/Warp accent, cursor, focus border) |
| `ochre` | `#D4B25E` | `#916913` | `warning` |
| `sage` | `#9EBF7A` | `#4C7B1D` | `success`, diff added |
| `seafoam` | `#5CB8A2` | `#157E77` | none (ANSI cyan, default space color) |
| `sky` | `#75ADDB` | `#0A6BA3` | `info`, diff modified, Herdr `accent` |
| `lavender` | `#C1A0F4` | `#744DB8` | `primary` (shadcn primary and ring) |
| `rose` | `#F08BA2` | `#B73A68` | none (string escapes, space color) |
| `red` | `#FD5D62` | `#D30A15` | `danger`, diff deleted |

### 1.4 Generated CSS (`palette/gh44.css`)

- `--gh44-font-sans`, `--gh44-font-mono`, `--gh44-radius`.
- Every neutral as `--gh44-<name>`, every hue as `--gh44-<hue>`, `-solid`, `-subtle`, plus `--gh44-on-solid`.
- Roles as aliases: `--gh44-primary`, `--gh44-brand`, `--gh44-success`, `--gh44-warning`, `--gh44-danger`, `--gh44-info`, each with `-solid` and `-subtle`.
- Follows `prefers-color-scheme`; `class="dark|light"` or `data-theme` forces a variant.
- The dark block is written twice (explicit class and media query). Fine for a generated file; Omnia should import it, never copy it.

### 1.5 Integrations: one accent per tool

The theme does not agree on what "the accent" is:

| Integration | Action / accent | Focus | Cursor |
| --- | --- | --- | --- |
| `tokens.json` roles, shadcn | lavender (`primary`) | lavender (`ring`) | n/a |
| Zed | clay (`text.accent`, `icon.accent`) | clay (`border.focused`) | clay (first player) |
| Warp | clay | n/a | clay |
| Herdr | sky ("blue, like Linear's") | n/a | clay |
| Telegram | sky | sky | n/a |

Omnia today runs on the Herdr theme, so every action button is sky (`t.accent`, 97 uses). A standalone Omnia should pick one, from `tokens.json` roles. **Decide (D1).**

### 1.6 Contrast (WCAG ratio, computed from `tokens.json`)

| Color | Dark on `bg` / `bg-subtle` / `surface` | Light on `bg` / `bg-subtle` / `surface` |
| --- | --- | --- |
| `fg` | 14.4 / 13.6 / 12.6 | 12.9 / 11.8 / 10.8 |
| `fg-muted` | 8.2 / 7.7 / 7.2 | 5.7 / 5.2 / 4.8 |
| `fg-subtle` | 5.5 / 5.1 / 4.8 | 5.0 / 4.6 / 4.2 |
| `fg-faint` | **3.0 / 2.8 / 2.6** | **2.5 / 2.3 / 2.1** |
| `clay` | 6.9 / 6.5 / 6.0 | 5.2 / 4.7 / 4.3 |
| `ochre` | 9.3 / 8.7 / 8.1 | 4.6 / 4.2 / **3.9** |
| `sage` | 9.2 / 8.6 / 8.0 | 4.7 / 4.3 / **3.9** |
| `seafoam` | 7.9 / 7.5 / 7.0 | 4.6 / 4.2 / **3.8** |
| `sky` | 7.9 / 7.4 / 6.9 | 5.4 / 4.9 / 4.5 |
| `lavender` | 8.6 / 8.1 / 7.6 | 5.6 / 5.1 / 4.7 |
| `rose` | 8.0 / 7.5 / 7.0 | 5.2 / 4.7 / 4.3 |
| `red` | 6.2 / 5.8 / 5.4 | 5.1 / 4.7 / 4.3 |

`-solid` fills with `on-solid` text: 4.6 to 5.6 in both modes, all pass AA.

Rules that follow:

- `fg-faint` is decoration only (tree lines, separators, placeholder glyphs). Omnia reads `t.unknown` (= `fg-faint`) 68 times today, some of it as text. Closed agents and timestamps need `fg-subtle`.
- In light mode, small hue text (status words under 14px) belongs on `bg` or `bg-subtle`, not `surface`. Icons and dots pass 3:1 everywhere.

### 1.7 What Omnia does today (drift from GH44)

| # | Where | What | Effect |
| --- | --- | --- | --- |
| 1 | `mods/*/crew.js` `STATE_HEX` (copied into 6 mods) | Agent icons use their own hex: working `#5b9cff`, needs `#ff8a3d`, done `#4fbf86`, error `#ef5d5d`, crown `#f7c948`, plus a fixed Pilot palette | The most visible color in the app is off-palette |
| 2 | Herdr theme vs icons | Herdr `working` is ochre, icons draw working blue; Herdr has no "needs you", so `gh44-pane` shows a "Needs you" pill in `blocked` red | Same state, two colors; needs-you and error look alike |
| 3 | `gh44-spaces/spaceColors.js` | Clay and rose are kept as dark hex because Herdr themes expose only ANSI names; light step is patched in code | Palette knowledge duplicated in Omnia |
| 4 | `docs/preview.html` | `#1b1c1e`, `#5bb8a0`, IBM Plex Mono, a radial gradient | Gallery card is off-palette and off-font |
| 5 | `mods/**` | 12 text sizes (8.5 to 16px, mostly 11, 11.5, 12, 12.5), 8 radii (1 to 8px) | No scale; density comes from many near-equal sizes |

### 1.8 Gaps for an agent workspace

| Need | Exists? | Gap |
| --- | --- | --- |
| Agent states: working, needs you, blocked/error, done, idle, closed | Partly, Herdr-only, and `working` disagrees with Omnia | No state roles in `tokens.json`; no "needs you" at all |
| Quiet (working but silent for minutes) | No | Better as text and time than a new color |
| Lead vs agent vs sub-agent | No (icons use a gold crown) | Shape, not color |
| Space colors | ANSI names plus two hex | Hue list lives in Omnia, not the theme |
| Diff colors (Changes) | `build.mjs` only | Not in `gh44.css` |
| Terminal roles (cursor, selection, prompt line, tool output) | Cursor clay, selection `surface-active` in Herdr | No names for clean mode (prompt vs reply) |
| Focus ring | shadcn `ring` only | No `--gh44-focus` |
| Type scale, line heights, weights | No | Only families |
| Spacing scale | No | None |
| Radius scale | One value | Omnia uses 8 |
| Elevation / shadow | No | Popover is a surface step only |
| Motion (durations, easing) | No | Spinner period is a constant in code |

---

## 2. Extending `tokens.json` without inventing colors

Principle: every new token is an alias to an existing neutral or hue name. No new hex. `build.mjs` resolves aliases the same way it resolves `roles` today, so all integrations (Herdr included) pick them up.

### 2.1 Proposed `states` block

```json
"states": {
  "working": "sky",
  "needs-you": "ochre",
  "blocked": "red",
  "done": "sage",
  "idle": "fg-subtle",
  "closed": "fg-subtle"
}
```

Why these:

- **needs-you = ochre.** It is the existing `warning` role, the sidebar's "Needs you" space icon is already ochre, and both inspiration products use amber for "waiting on you". It must never share red with errors.
- **blocked = red.** Errors and failed runs. Keeps `danger` meaning danger.
- **working = sky.** Calm and frequent: most agents are working most of the time, so the most common state gets the quietest saturated hue. Matches today's blue spinner in the icons. Conflicts with Herdr's action accent (sky) and Herdr's `working` (ochre): resolved by D1 and D2.
- **done = sage.** Existing `success`.
- **idle, closed = fg-subtle.** Idle and closed differ by glyph (open ring vs minus), not by color, because `fg-faint` fails contrast.

Generated output (proposal):

- `gh44.css`: `--gh44-state-working`, `-solid`, `-subtle` for each hue-backed state; neutral-backed states get the base only.
- Herdr: `herdrTheme()` reads `states` instead of its hard-coded map, and adds `needs_you` beside `blocked` if Herdr accepts unknown keys (check before building on it).
- shadcn: `--state-*` plus `@theme inline` entries, like `success`/`warning`/`info` today.

### 2.2 Other aliases worth adding

| Key | Value | Use |
| --- | --- | --- |
| `roles.focus` | `primary` or `brand` (D1) | Focus ring everywhere |
| `roles.cursor` | `brand` (clay) | Terminal cursor; already clay in Herdr and Warp |
| `diff.added` / `deleted` / `modified` | `sage` / `red` / `sky` | Move from `codeColors()` into tokens so Changes reads `gh44.css` |
| `spaces` | `["seafoam", "sky", "sage", "ochre", "clay", "rose"]` | Space color list, moved out of `spaceColors.js`. Excludes `red` (blocked) and `lavender` (leads today; primary if D1 picks it) |
| `terminal.prompt` | `surface` | Background of a user prompt block in clean mode |
| `terminal.meta` | `fg-subtle` | Tool lines and timings in default mode |

### 2.3 Non-color tokens to add (scales, not palette)

These are not colors, so the brief's "no new palette" rule does not block them. Values are a starting point for Phase 3, derived from today's usage.

```json
"type": {
  "size": { "xs": 11, "sm": 12, "base": 13, "md": 15, "lg": 18 },
  "mono": { "size": 13, "line": 1.5 },
  "weight": { "regular": 400, "medium": 500, "semibold": 600 }
},
"space": [2, 4, 6, 8, 12, 16, 24, 32],
"radius": { "sm": "0.25rem", "md": "0.375rem", "lg": "0.5rem" },
"motion": { "fast": 120, "base": 180, "slow": 260, "easing": "cubic-bezier(0.2, 0, 0, 1)" }
```

- Collapses 12 sizes to 5 and 8 radii to 3. `lg` keeps today's `0.5rem`, so existing integrations do not change.
- Where these live (theme repo vs Omnia) is **Decide (D3)**: the theme repo is right if other GH44 tools will use them; otherwise Omnia owns them and imports colors only.

### 2.4 Extension order

1. Add `states`, `diff`, `focus`, `cursor` aliases to `tokens.json`; resolve in `build.mjs`; emit to `gh44.css`, shadcn and Herdr.
2. Point Omnia's icons (`crew.js` `STATE_HEX`, crown gold) at the theme. The Pilot's own white/navy body can stay as illustration if D4 keeps the astronaut.
3. Move the space hue list into the theme; delete the hex patch in `spaceColors.js`.
4. Re-render `docs/preview.html` from `gh44.css` and Lilex.

---

## 3. Typography

| Family | Source | Use in Omnia |
| --- | --- | --- |
| IBM Plex Sans (variable, also "IBM Plex Sans Var") | `fonts/IBMPlexSans`, OFL | All chrome: lists, labels, headers, settings, clean-mode replies |
| Lilex (variable) | `fonts/Lilex`, OFL | Terminal (both modes' input line), code, diffs, branch names, ports, IDs |

Same pair Zed ships as `.ZedSans` / `.ZedMono`, so Omnia reads like the editor next to it.

Observations and input for Phase 3:

- Today Omnia sets mono with `font_family(MONO_FONT)` 64 times and leaves sans to Herdr. A standalone shell sets `--gh44-font-sans` once at the root.
- Weights in use: medium 43, semibold 28, regular 8, bold 5. Three weights are enough: regular, medium, semibold. Drop bold.
- Clean mode is reading, not scanning: replies in Plex Sans at `md` (15px) with about 1.55 line height and a 68 to 76 character measure; prompts in Plex Sans medium on `terminal.prompt`. Code inside replies stays Lilex.
- Default mode keeps Lilex at 13px / 1.5 for output. Tool lines in `fg-subtle`, the agent's prose in `fg-code`.
- Mono for data that is copied or compared (IDs, ports, branches, counts); sans for names and sentences. Today's sidebar already does this for ports.
- `docs/preview.html` uses IBM Plex Mono, which is not a GH44 font. Replace with Lilex.

---

## 4. Impeccable design context

Impeccable's `context` reported no `PRODUCT.md` and no `DESIGN.md`. Its `init` step writes `PRODUCT.md` at the repo root after a short interview. This phase may only write in `docs/redesign/`, and the brief already answers the interview questions, so the record below is inferred from the brief and the repository. Items marked *(inferred)* need confirmation before they move to `PRODUCT.md` in Phase 3.

### 4.1 Product record (draft for `PRODUCT.md`)

**Platform:** web technology in a desktop shell (today: Herdr mods). *(inferred: the brief says standalone application, not a new stack)*

**Users.** One senior engineer (the owner) running 5 to 30 AI coding agents at once across several repos and machines. They switch between supervising (who needs me), directing (prompting one agent), and reviewing (what changed). Long sessions, keyboard on, mouse occasional. *(inferred: scale from the sidebar demo and "dozens of agents")*

**Product purpose.** A standalone workspace to start, supervise and talk to many agents, organised into spaces, with the terminal of the selected agent always in the center. Success: the user knows within two seconds which agent needs them, gets to it in one keystroke, and starts new work with `Cmd+Shift+N` without leaving the keyboard.

**Positioning.** Built on the owner's own stack: Herdr sessions, `gh44-brain` skills and rules, lead and child agents, GH44 theme across every tool. A generic agent manager cannot copy the lead/child model, the skills-per-ticket flow, or the one-palette ecosystem.

**Operating context.** Runs beside Zed, Warp, GitHub, Linear, Slack, all themed GH44. Worktrees per task, dev servers with ports, PRs and tickets as links, not destinations.

**Capabilities and constraints.**

- Terminal is always central; two presentation modes (default full output, clean prompt/reply) of one session. Switching never restarts, resets or forks the agent.
- Leads and children, spaces, custom views and sections, Overview, Changes, recently closed, terminals with ports, New Work.
- GitHub and Linear are integrations, not top-level navigation.
- GH44 palette is the only color source. No new framework without reason.
- Room for a future "software factory" (pipelines of agents).

**Brand commitments.** GH44 name and palette; Lilex and IBM Plex Sans; Omnia's planet mark (seafoam disc with orbit, `docs/preview.html`). The astronaut "Pilot" icons are an existing asset; keeping them is **Decide (D4)**.

**Evidence on hand.** Demo mode with made-up data (`herdr-app do gh44-omnia.demo-on`); screenshots in `docs/`. No user research, no metrics beyond the owner's use. Do not invent usage numbers.

**Product principles.** *(inferred)*

1. Attention first: a state that needs the user outranks everything else on screen.
2. One session, many views: presentation never changes execution.
3. Links, not destinations: external tools are one keystroke away, never a home.
4. Scales to dozens without a dashboard: density through hierarchy, not through more panels.
5. Fast start: new work is one shortcut and one field.

**Accessibility.** Keyboard-complete; AA text contrast on both variants (see 1.6); state never by color alone (glyph plus color); reduced motion respected. *(inferred)*

### 4.2 Mode, tone and anti-goals

- **Impeccable mode: Operate.** The user completes tasks; scanability, consistency and the real usage scene lead. Ambition shows as precision and restraint. Known patterns (tree, list, command palette, split) earn their place.
- **Tone:** quiet, exact, workmanlike. A well-made instrument, not a product tour. Copy is short and literal ("Needs you", "3 working"), like today's labels.
- **Scene:** a 14 to 16 inch laptop or a 27 inch display, dark mode most of the day, light mode in daylight. Glanced at between other tools, then worked in for long stretches.

Anti-goals:

- Generic SaaS dashboard: KPI tiles, charts of agent counts, card grids.
- Cards for every row (today's Overview and GitHub panels wrap each item in a bordered card with a colored side bar).
- Borders as the default separator; prefer spacing and `bg` / `bg-subtle` steps.
- Decorative gradients and glows (today's `preview.html` radial).
- Chat-app clichés in clean mode: avatars on every message, bubbles, typing dots.
- Multiple surfaces for the same information (inbox plus board plus banner plus dock pill).
- Color as the only state signal; off-palette hex anywhere.

### 4.3 Current visuals: evidence and anti-reference

From `docs/hero.png`, `sidebar.png`, `omnia-overview.png`, `new-agent.png`, `omnia-icons.png`:

Keep (product truth):

- Agents grouped by status with counts ("Needs you 1", "Done 1", "Working 3", "Idle 1"), leads with children nested under tree lines.
- Branch/space chips on agent rows; ports as mono chips on terminals.
- New agent box: one task field with `/ skills`, `@ files`, `# PRs`, then machine / repo / checkout / agent type as a breadcrumb, recents below, `↵ start`.
- Spaces with a state glyph per space (needs you, error, working, done, idle, no agents).
- Status bar: machine, branch, agent count, `⇧⌘P commands`.

Replace (look):

- Three narrow columns of equal weight: sidebar (spaces, agents, terminals stacked), terminal, Omnia panel with four integration tabs. The terminal is center but competes with two dense side columns.
- Bordered cards with full-height colored side bars in Overview and GitHub.
- Section headers in uppercase with icons and counts on every block.
- Filled sky action buttons with split dropdowns on every row.
- Off-palette state colors in icons (1.7).
- 12 text sizes between 8.5 and 16px.

---

## 5. Inspiration takeaways

Both are open-source desktop apps that run many CLI agents (Claude Code, Codex and others) in parallel, one git worktree per task. Only text was readable; layout and states below come from their docs.

### 5.1 Daintree (daintree.org)

- **Layout:** top toolbar with a project switcher pill; left sidebar of worktrees (350px default, resizable, `⌘B`); center panel grid of terminals and viewers; bottom dock with launcher and status pills; right assistant panel.
- **States:** Idle, Working, Waiting, Directing, Completed, Exited. Waiting carries a reason badge: Approval (amber), Error (red), Question, bare prompt. Worktree rows summarise ("3 sessions: 2 working, 1 waiting"). Sidebar filters: Working, Attention, Finished.
- **Attention:** "Pilot" view across projects with ordered bands, including a "Quiet" band for runs silent 10+ minutes. Order: approval, error, question, prompt; longest wait first.
- **Terminal:** raw terminal panels; no clean or chat view. "Canopy" inbox summarises each agent in one row and lets the user answer with number keys.
- **Keys:** `⌘K` chord prefix (`⌘K ⌘G` stage, `⌘C` commit, `⌘P` push), `⇧⌘D` changes, Escape closes one layer per press. Review Hub with merge-readiness rail (Ready / Needs attention / Blocked).
- **Caveat:** states are inferred from the PTY stream and lag a second or two; the docs say so.

### 5.2 Orca (orca.dev)

- **Layout:** left sidebar Projects > worktrees > agent rows; center pane tree of tabs that split by dragging to an edge; each worktree keeps its own pane tree, swapped on switch. `/` in an empty pane searches agents or files.
- **States:** spinner working, amber question mark "waiting on you", emerald done, red blocked/failed, gray idle, no glyph for a plain shell. Counts use "Needs You". Optional board (Needs You / Working / Done / Idle) tints only Needs You (amber) and Done (green): "tint means look here".
- **Terminal:** central, tabbed, splits with diff, browser, editor. A separate "Chat UI" surface switches with the terminal ("Chat or terminal").
- **Keys:** Quick Open & Jump palette across repos and hosts; `⌘⇧]` / `⌘⇧[` tabs, `Ctrl+Tab` recent; "Copy Tab ID" to point an agent at a tab.
- **Notifications:** system ping, sound, Dock badge, header bell, "Mark unread", per-workspace mute.

### 5.3 Borrow

| # | Idea | From | Fits Omnia because |
| --- | --- | --- | --- |
| 1 | Tint reserved for attention: only needs-you (and done until seen) get color; everything else stays neutral | Orca | Makes D2 states readable at 30 agents; matches principle 1 |
| 2 | Reason on needs-you (approval, question, error) and an ordered attention queue, longest wait first | Daintree | Omnia already knows permission prompts from hooks; ranks the "Needs you" group |
| 3 | "Quiet" as a working sub-state shown with elapsed time, not a new color | Daintree | Surfaces stuck agents without palette growth |
| 4 | Per-space layout memory: switching restores the exact terminal and splits | Orca | Supports switching between many spaces |
| 5 | One jump palette over agents, spaces, terminals and commands; `/` in empty space to search | Orca | Keyboard-first; one entry point |
| 6 | Chord prefix with one-layer Escape; single-key answers from a list | Daintree | Fast replies to needs-you without opening the terminal |
| 7 | Chat view as a mode of the same session | Orca (as a separate surface) | Omnia does it better: same session, one toggle (brief section 5) |

### 5.4 Avoid

| # | Pattern | Seen in | Why |
| --- | --- | --- | --- |
| 1 | Many surfaces for the same information (inbox, board, dock pills, banners, bell, activity center) | Both | Brief asks for no duplication; one attention surface |
| 2 | Confident state labels from screen-scraping | Daintree | Omnia gets state from Claude Code hooks; show uncertainty (`unknown`) honestly |
| 3 | Board/kanban as the main view | Orca (experimental) | A dashboard pulls the terminal off center |
| 4 | Remote/cloud and multi-host sprawl in the main chrome | Both | Machines are a filter on spaces, not a top-level concept |
| 5 | Marketing metaphors in UI copy ("habitat") | Daintree | Tone is literal |
| 6 | Full-autonomy agent flags on by default | Orca | Safety default stays opt-in |

---

## 6. Open decisions for Phase 3

| # | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| D1 | Omnia's action and focus color | lavender (`roles.primary`), clay (`brand`, Zed), sky (Herdr) | Lavender: it is what `tokens.json` says, it frees sky for `working`, and clay stays the brand mark and cursor |
| D2 | `working` color, theme-wide | sky (Omnia icons today), ochre (Herdr theme today) | Sky; change `herdrTheme()` to read `states`. Ochre must mean needs-you |
| D3 | Home of type, space, radius, motion scales | `gh44-theme` tokens, Omnia only | Theme, if Zed/Herdr/shadcn will use them; otherwise Omnia, colors only from theme |
| D4 | Astronaut "Pilot" icons | keep as illustration on palette colors, replace with glyph set | Keep as an option in Settings; default to a plain glyph set in the dense list |
| D5 | Where `needs-you` lives in Herdr | new `needs_you` key, reuse `blocked` | New key, if Herdr accepts it |

Next: Phase 2 explores two layouts on this foundation; Phase 3 confirms D1 to D5, writes `PRODUCT.md` from section 4.1, and lands the `tokens.json` extension in `gh44-theme` as its own PR.
