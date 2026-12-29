# 05. Implementation plan: Omnia Desk

Phase 3 of the Omnia redesign: build Desk (direction B) for real, as a new Herdr layout beside today's `gh44-omnia` layout.

- **Status:** approved by default. Gentrit was away and asked for no stop, so every open question has the recommended answer (section 2). Reverse any of them in the morning; each names the slices it touches.
- **Branch:** `omnia-v2` in `~/.herdr/worktrees/gh44-omnia/omnia-v2`. One commit per slice, no push.
- **Spec, in order of authority:** the Desk prototype (removed from the repo on 29 Dec 2026, still in git at `c073eb4`; `comps/direction-b.html`, `comps/b/*`, `comps/shared/*`, live at http://localhost:4444/direction-b.html), then [03-directions.md](03-directions.md) section 4 (with 4.18), then [04-sidebar-ideas.md](04-sidebar-ideas.md), then `feedback/round-1..3.md`. Platform facts: [01-audit.md](01-audit.md), `~/.config/herdr-app/AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`, `herdr-app --skill`, `hc schema`. Behavior to keep: `gh44-omnia/RECIPE.md`. Tokens: [02-design-foundation-input.md](02-design-foundation-input.md).
- **Binding:** platform A (full-window layout, `titlebar: none`, built from mods); tasks, views and factory state in hc docs; GitHub, Linear and On-call panels dropped; Desk is the only direction.

## Contents

1. [Goal, approach, seams](#1-goal-approach-seams)
2. [Decisions made overnight](#2-decisions-made-overnight)
3. [Architecture](#3-architecture)
4. [Verification](#4-verification)
5. [Trying Desk in the morning](#5-trying-desk-in-the-morning)
6. [Phases and slices](#6-phases-and-slices)
7. [Rules for every implementer](#7-rules-for-every-implementer)
8. [Slice briefs](#8-slice-briefs)
9. [Feature map: every prototype feature to a slice](#9-feature-map)
10. [Animation map](#10-animation-map)
11. [Out of scope](#11-out-of-scope)
12. [Risks](#12-risks)
13. [Summary](#13-summary)

---

## 1. Goal, approach, seams

**Goal:** Omnia Desk running in Herdr with the prototype's features, behavior and motion, on real hc data, while today's `gh44-omnia` layout keeps working.

**Approach:**

- One new mod, `gh44-desk`, placed in several layout blocks with a `part` prop (sidebar, rail, tabrow, stagehead, tiles, clean, diff, right, status, toast, plus overlay parts for menus, peek and dialogs). One mod means its files import each other freely, which sidesteps the "mods cannot import mods" limit.
- One new layout, `gh44-desk`, plus a `layout:gh44-desk` keys section. A pure function builds the canvas part of the layout from Desk state; a conductor writes it only when its shape changes. The stage shows the stage member through `{agent:"focused"}` and `agent.focus`.
- Existing pure logic is reused as byte-identical copies under `gh44-desk/lib/`, kept in step by `tools/sync-shared.mjs`. New logic is pure modules under `gh44-desk/model/` with `node --test` tests. Platform checks C1 to C7 come first as spikes, each with its fallback.

**Tested at (three seams):**

1. `node --test tests/*.test.js`: every new pure module under `gh44-desk/model/` and the `omnia-task` core, plus a copy check for `gh44-desk/lib/`.
2. `herdr-app check gh44-omnia/mods/gh44-desk`: under `checking()`, `main.js` renders every part once with the demo world, so check validates every builder.
3. Render check: `tools/desk-shot.sh <scene>` switches a Herdr window to Desk in demo mode, sets up a scene, saves `herdr-app shot` to `.shots/<scene>.png`, then switches back. The implementer reads the PNG and compares it with the prototype.

---

## 2. Decisions made overnight

Each answer is the recommended one. "Touches" lists the slices to redo if it is reversed.

| # | Question | Answer taken | Touches |
|---|---|---|---|
| Q1 | One mod with parts, or one mod per region? | One mod `gh44-desk` with a `part` prop. Herdr supports one mod in many blocks (localStorage is per mod + props) and overlays of the same mod (today's `gh44-omnia` does it). No copy-sync between Desk regions | all |
| Q2 | How to reuse pure logic from today's mods? | Byte-identical copies under `gh44-desk/lib/<area>/`, listed in a new `DESK_COPIES` manifest in `tools/sync-shared.mjs`, checked by `tests/desk-lib-copies.test.js`. Masters stay where they are, with their tests | 1.1 |
| Q3 | Names | Layout `gh44-desk`, mod `gh44-desk`, keys section `layout:gh44-desk`, shared keys `omnia.desk.*`, CLI `omnia-task`, docs `omnia.views` and `omnia.task.<id>` | 1.1 |
| Q4 | How does the stage show a member? | `{agent:"focused"}` block plus `run("agent.focus",{terminal})` (C4). Grid cells and shell tabs use `{terminal:"tN"}` blocks written by the conductor. Fallback: write the stage block as `{terminal:"tN"}` too | 1.2, 3.1, 3.2 |
| Q5 | State colors | Defined in Omnia: `model/tokens.js` holds the gh44 hex for dark and light from 02 §1.2 and §1.3 and the role aliases from `comps/shared/base.css` (`--o-*`). Theme PR #8 is parked, so nothing waits on gh44-theme. Herdr's `theme().needs_you` is not relied on | 1.1 |
| Q6 | Where state lives | Views and tasks in hc docs (decision T). UI state that should survive a restart in `shared()` under `omnia.desk.*`: tabs, modes, fold, sidebar layout, settings, seen, pins of views, review drafts, New work draft and recents. Per-part scroll in `localStorage`. Team structure stays in today's labels | 1.1, 2.8, 5.1 |
| Q7 | Desk tabs vs Herdr tabs | Desk tabs are Omnia's own (`omnia.desk.tabs`). Herdr's spaces and tabs keep existing underneath and are not drawn; `omnia-child` and `omnia-row` keep working unchanged | 1.3 |
| Q8 | Where the needs-you reason (Permission, Question) and its text come from | hc `terminal.list` status `{state, kind, msg}` through `hc connect` (C10), refreshed when `agents()` changes. Fallback: parse the last screen lines (`hc read`) | 1.2 |
| Q9 | Source of the red Blocked state | hc `status.state = error`, or a child's last report `blocked`. `omnia-alert` also sets an additive label `omnia.report=<done\|blocked\|needs-permission>` on the child, so Desk reads it without parsing the lead's transcript | 1.2 |
| Q10 | Tile-to-stage morph (View Transitions in the comp) | A ghost overlay that tweens `left/top/width/height` from the tile's box to the stage's box in 260ms when C11 finds element bounds. Fallback: the stage head, clean or diff surface and the tiles fade in with a 4px rise over 260ms | 7.1 |
| Q11 | Color and border transitions (GPUI animates only opacity, width, height, left, top) | Hover, selection, focus and drop rings are layers whose opacity transitions (120ms). Chevron rotation is a crossfade of two chevrons. Same timing and easing as the comp | 1.1 |
| Q12 | Render check without a headless renderer | Primary: a second Herdr window with its own `HERDR_APP_HOME` on the same hc core (C8). Fallback: the live window, switched to `gh44-desk` and back to `gh44-omnia` within one script run | 0.1 |
| Q13 | What happens to today's layout and mods | Untouched in behavior. No deletions on this branch. Cutover (Desk replaces `gh44-omnia`, old mods removed) is a later decision after Gentrit tries Desk | 8.1 |
| Q14 | Commits | One commit per slice on `omnia-v2`, Conventional Commits (`feat(desk): …`, `docs(desk): …`, `test(desk): …`), no push. This overrides `/gh44-implement`'s "leave changes uncommitted", per Gentrit | all |
| Q15 | Per-hunk stage and discard (03 §2.6) next to the comp's file-level buttons | Both: file-level Stage and Discard in the diff head (comp), per-hunk actions on each hunk header (§2.6), each with Undo | 5.4 |
| Q16 | Settings › Keyboard "editable" (03 §2.7) vs the comp's read-only list | Read-only list read from the keys section, as in the comp. Editing stays in `keys.json` | 6.2 |
| Q17 | 1280px sizes (sidebar 256, right 320) | Out of scope: a mod cannot read the window size. Dividers between sidebar, canvas and right island are user-resizable instead | 1.1 |
| Q18 | Demo world | Yes: `gh44-desk.demo` toggles a synthetic world ported from `comps/shared/data.js` and `comps/b/desk-data.js`. Render checks use it, so a shot matches the comp scene | 1.2 |
| Q19 | Keys that a focused terminal also needs (`⌥←→↑↓`, digits) | They go to the terminal when it has focus, as the comp ignores them while typing. Bound in the `mod:gh44-desk` keys section, not `layout:`. `⌘1`–`⌘9`, `⌘,`, `⌘K`, `⌘B`, `⌘\`, `⌘⇧*` go in `layout:gh44-desk` and override Herdr's own there | 1.1 |
| Q20 | Overview "Recent activity" source | The lead's child reports (`[omnia] child …` lines in its transcript) plus step changes recorded in the task doc. Never moves the plan | 5.2 |
| Q21 | Factory | Placeholder only, as in the comp: icon tab, right-island empty state, disabled Settings entry | 5.2 |
| Q22 | Noticing hc doc changes from a mod (no events binding) | Poll `doc.get` every 2s while the doc is shown; use the long-poll `hc events --json --doc` if C3 shows it works | 0.2, 2.8, 5.2 |
| Q23 | Theme switch in Settings | Switches Herdr's appearance between `gh44-dark` and `gh44-light` with Herdr's settings and theme commands; Desk tokens follow `settings().appearance` | 6.2 |
| Q24 | Astronaut icons | Settings › Appearance › Agent icons offers them through a copy of `crewIcon.js` and `crew.js`; plain glyphs stay the default (D4) | 6.2 |
| Q25 | How Desk learns the address of an agent it just started | `omnia-work` and `omnia-child` get an additive `--label k=v` option. Desk tags `omnia.start=<nonce>` and opens the tab when that terminal shows in `terminals()` | 6.1 |
| Q26 | Quiet state ("no output for 12m") | Working and no screen change for 10 minutes. Use an hc output timestamp if C10 finds one; otherwise hash `hc read --lines 3` of working agents every 30s | 1.2 |
| Q27 | Toasts | Desk draws its own bottom-center toast (comp `.b-toast`) in a floating part from `shared("omnia.desk.toasts")`, with Undo and `⌘Z` (today's behavior). Herdr `notify()` from other mods keeps its own toast | 1.3 |
| Q28 | Tiles position at the 900px canvas break | By the right island, which is how the comp lands at 1440: right island open, tiles in a strip under the stage; closed, a 272px column beside it | 3.1 |
| Q29 | Conflict with the global `structure.md` (React units, co-located tests) | The repo's conventions win: plain JS mods, tests in `tests/` | all |

---

## 3. Architecture

### 3.1 Files

```
gh44-omnia/
  layouts/gh44-desk.json            the window (canvas subtree rewritten by the conductor)
  layouts/gh44-desk.keys.json       the layout:gh44-desk and mod:gh44-desk key sections
  bin/omnia-task                    task doc CLI (node, imports mods/gh44-desk/model/taskDoc.js)
  mods/gh44-desk/
    mod.json                        place none, focusable, palette entries, link handler
    main.js                         router: props().part → parts/*.js; under checking() renders every part
    commands.js                     command name → part table (every command known from 1.1)
    store.js                        every omnia.desk.* shared key and hc doc name, with defaults
    model/                          PURE, node-testable (no herdr, no gpui imports)
      tokens.js  states.js  team.js  urgent.js  unseen.js  attention.js  rules.js
      sidebar.js  treeNav.js  menus.js  drop.js  tabs.js  deskLayout.js  tiles.js
      clean.js  permission.js  changes.js  reviewDraft.js  taskDoc.js  overview.js
      newWork.js  settings.js  search.js  motion.js  demo.js  badges.js
    io/                             herdr and hc access, thin
      hc.js (rpc via hc connect, labels, send, keys, read, interrupt, run)
      docs.js (doc.get/set with compare-and-set and poll)  live.js (agents, terminals, spaces → model input)
      git.js  transcript.js (incremental tail)  ports.js  clipboard.js
    ui/                             gpui builders
      kit.js (row, button, iconButton, seg, switch, select, field, kbd, chip, hover and ring layers)
      glyphs.js (state glyphs, spinning arc)  icons.js + icons/*.svg  motion.js (pop, fade, rise, crossfade)
    parts/
      sidebar.js rail.js tabrow.js stagehead.js gridhead.js tiles.js clean.js diff.js
      right.js (overview, changes, factory) status.js toast.js menu.js peek.js
      newWork.js settings.js viewEditor.js conductor.js (lives in the tabrow part)
    lib/                            COPIES, never edited here (tools/sync-shared.mjs)
      agents/  running/  spaces/  pane/  review/  context/
tests/desk-*.test.js
tools/desk-shot.sh                  render check
desk-try.sh                         link Desk from this worktree (section 5)
docs/redesign/06-spike-results.md   written by phase 0
```

`lib/` copies (masters and their existing tests unchanged): from `gh44-agents`: `leads.js`, `closed.js`, `ranks.js`, `names.js`, `newAgent.js`, `triggers.js`, `skills.js`, `views.js`, `stores.js`, `requests.js`, `agentLink.js`, `crew.js`, `crewIcon.js`. From `gh44-running`: `running.js`. From `gh44-spaces`: `spaceColors.js`, `worktreeList.js`, `machineNames.js`, `spaceGit.js`. From `gh44-pane`: `context.js`. From `gh44-omnia`: `review/diff.js`, `review/blocks.js`, `review/comments.js`, `review/feedback.js`, `review/agent.js`, `context/transcript-read.js`, `guards.js`, `time.js`. Slice 1.1 copies each master's own relative imports too, keeping the folder shape.

### 3.2 Layout

The fixed frame (written once by 1.1), with the canvas subtree as the conductor writes it for Stage with the right island open:

```
row #root  titlebar none · traffic_lights · background chrome · floating [ toast part, bottom center ]
├─ stack #side  272px, resizable  →  block #sidebar {gh44-desk part sidebar} | block #rail {part rail} (56px)
└─ column #work
   ├─ block #tabrow 40px {part tabrow}  window_drag
   ├─ row #desk  gap 8 · padding 0 8
   │  ├─ column #canvas  weight 1                  ← conductor owns this subtree
   │  │  ├─ column #stage-isl  corners 8 · border · focus border lavender
   │  │  │  ├─ block #stagehead 40px {part stagehead}
   │  │  │  └─ stack #stage-body active term|clean|diff
   │  │  │     ├─ block #term {agent:"focused"}     (shell tab: {terminal:"tN"})
   │  │  │     ├─ block #clean {part clean}
   │  │  │     └─ block #diff {part diff}
   │  │  └─ block #tiles 120px {part tiles}        (gap 0 above: tiles draws its own 8px and the guide lines)
   │  └─ block #right 344px {part right}  hidden when closed, resizable
   └─ block #status 28px {part status}
```

Other canvas shapes from `model/deskLayout.js`:

- **Stage, right island closed:** `row [ #stage-isl, #tiles 272px ]`.
- **Focus:** `#stage-isl` only.
- **Grid:** one island per member, 2 columns with the right island open and 3 closed. Each is `column [ block {part gridhead, props {member}}, stack [ {terminal:"tN"}, {part clean, props {member}} ] ]`. With a diff on the stage, the diff island comes first.
- **No tab:** a block with `{part tiles, props {empty:true}}` that draws the empty desk.

The conductor writes the layout file (`writeTextFile` under the app home, or `layout.set`, per C9) only when the shape key changes: layout, right island open, grid member list, shell vs team, diff present. Stage member changes use `agent.focus`. Mode and diff use `layout.select {stack:"stage-body"}`. Right island and sidebar use `layout.toggle/show/hide/select` (C2).

### 3.3 Data flow

- `io/live.js` turns `agents()`, `terminals()` (with labels) and `spaces()` into one model input. Mods re-render when these change, so there is no poll for them. hc status detail (kind, msg) comes from one batched `terminal.list` via `hc connect`, refreshed when `agents()` changes and every 3s while an agent is blocked.
- `model/team.js` builds teams from the label contract (`omnia.lead`, `omnia.role`, `omnia.n`, `omnia.name`, hc parent as fallback; `lib/agents/leads.js`). `model/states.js` maps hc status into Desk states (`working`, `quiet`, `needs`, `blocked`, `done`, `idle`) with reason and wait time.
- Every part reads the same `store.js` keys, so a change in one part re-renders the others (shared() change). Requests from overlay parts (menus, dialogs) go through the queue in `lib/agents/requests.js`, as today.
- Tiles and peek read tails with `hc read <t> --lines 10` for visible members only, on change plus a 2s timer while working.
- Clean mode tails the transcript (`revive.session` + `revive.cwd` → `~/.claude/projects/<slug>/<session>.jsonl`) from the last byte offset through `exec` (`readTextFile` stops at 1 MiB).

---

## 4. Verification

| Seam | Command | Run in |
|---|---|---|
| Pure logic | `node --test tests/*.test.js` (today 816 tests, all pass) | every slice |
| Mod builds | `herdr-app check gh44-omnia/mods/gh44-desk` | every slice from 1.1 |
| Copies | `node tools/sync-shared.mjs && git diff --exit-code gh44-omnia/mods/gh44-desk/lib` | slices that add a copy |
| Shell | `bash -n` and `shellcheck` on new or changed scripts | 1.1, 5.1, 6.1, 8.1 |
| Render | `tools/desk-shot.sh <scene>`; read `.shots/<scene>.png`; compare with the prototype at the same state | every UI slice; scenes listed per brief |

- The repo has no typecheck or lint step. "Verify" means the rows above. The `gh44-verifier` agent runs them.
- `herdr-app check` does not lay out or run async states. The render check covers layout, and `checking()` must guard `exec`, `hc` and file writes.
- **Comparing with the prototype:** open the comp at http://localhost:4444/direction-b.html (the `omnia-decision` terminal serves it; start it with the command in 03 §7 if it is gone). If Chrome is installed, `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --screenshot=.shots/comp.png --window-size=1440,900 <url>` gives the default scene to read side by side. Match sizes from `b/desk.css` (§4.17 tokens) and copy from `b/desk.js` verbatim.
- `.shots/` is gitignored; only slice 8.2 commits a chosen set to `docs/redesign/shots/`.

---

## 5. Trying Desk in the morning

The live install links `~/.config/herdr-app/mods/gh44-*` to the main checkout `~/Code/Gentrit/gh44-omnia`. **Never run `install.sh` or `setup.sh` from this worktree:** they repoint all seven `gh44-*` links, the `omnia-*` commands, the rules hook and the Claude plugin to the worktree.

`desk-try.sh` (slice 1.1, at the repo root) installs only what is new:

```sh
cd ~/.herdr/worktrees/gh44-omnia/omnia-v2
./desk-try.sh             # link and check, the window stays on gh44-omnia
./desk-try.sh --switch    # also switch the window to Desk
./desk-try.sh --demo      # Desk on the synthetic world from the prototype
./desk-try.sh --reload    # after an edit: hot reload does not follow symlinks
./desk-try.sh --remove    # undo all of it and switch back to gh44-omnia
```

| It touches | How | Undo (`--remove`) |
|---|---|---|
| `~/.config/herdr-app/mods/gh44-desk` | Symlink to this worktree's mod. Refuses if the path exists and points elsewhere | Removes the link if it points here |
| `~/.config/herdr-app/layouts/gh44-desk.json` | Copy with `$HOME` filled in | Deleted |
| `~/.config/herdr-app/keys.json` | Backup to `keys.json.bak-<stamp>`, then a jq merge of only the `layout:gh44-desk` and `mod:gh44-desk` sections | Both sections deleted with jq |
| `~/.local/bin/omnia-task` | Symlink, only if the name is free | Removed if it points here |
| hc docs `omnia.views`, `omnia.task.*` | Created by Desk on first use. `omnia.views` is seeded from `shared("agents.views")`, which stays as is | Left in place: harmless, and today's layout does not read them |

It does not touch the `gh44-*` mod links, the other `omnia-*` commands, `settings.json`, themes, the SessionStart rules hook or the Claude plugin. Two additive CLI changes (`omnia-work --label`, the `omnia.report` label from `omnia-alert`) and the lead brief line live in the worktree's copies. They reach the live install only after a merge to main and a normal install. Desk works without them: a new agent is then found by its task text, and Blocked shows from hc errors only.

If anything looks wrong: `ctrl-alt-shift-escape` resets the window to Herdr's `main` layout, or run `herdr-app do layout.switch '{"name":"gh44-omnia"}'`.

---

## 6. Phases and slices

36 slices in 9 phases. Each slice is a tracer bullet: it touches every layer it needs (pure model, io, part, test, render check), works on its own, and is one commit. Order respects dependencies. **Tracks** S, C, R and D can run in parallel after phase 1 on disjoint files (section 7 lists the shared-file rule).

| Slice | Title | After | Track |
|---|---|---|---|
| **Phase 0 · Spikes** | | | |
| 0.1 | Render harness and layout spikes: C8, C7, C1, C2, C4, C9 | | live app |
| 0.2 | Data spikes: C3, C5, C6, C10 | | headless, parallel with 0.1 |
| 0.3 | Interaction spikes: C11 bounds, C12 cross-mod drag, motion primitives | 0.1 | live app |
| **Phase 1 · Skeleton** | | | |
| 1.1 | Mod scaffold, tokens, glyphs, kit, motion, lib copies, layout, keys, try script, shot script | 0 | |
| 1.2 | Live model and demo world; sidebar rows; click puts an agent on the stage | 1.1 | |
| 1.3 | Desk tabs, tab row, right island shell, status bar, toasts with Undo, empty desk | 1.2 | |
| **Phase 2 · Sidebar** (track S) | | | |
| 2.1 | Sections sidebar: Spaces, Agents · By space, Terminals, urgent state, Recently closed | 1.3 | S |
| 2.2 | By status view and not-seen dots | 2.1 | S |
| 2.3 | Merged layout and the Sections or Merged switch | 2.2 | S |
| 2.4 | Rail: collapse to 56px with `⌘B` | 2.3 | S |
| 2.5 | Menus and row actions: open, rename, pin, copy id, stop, close | 2.4 | S |
| 2.6 | Keyboard tree and multi-select | 2.5 | S |
| 2.7 | Search and filter tokens | 2.6 | S |
| 2.8 | Custom views: `omnia.views` doc, lens menu, rules, view editor | 2.7 | S |
| 2.9 | Drag and drop | 2.8 | S |
| 2.10 | Faster views: Save as view, Quick view, drop on the Agents header, inline naming | 2.9 | S |
| 2.11 | Peek on hover | 2.10 | S |
| **Phase 3 · Desk canvas** (track C) | | | |
| 3.1 | Conductor, Stage layout, tiles, full stage head, lead mark | 1.3 | C |
| 3.2 | Grid and Focus layouts, `⌘⇧L`, `⤢` | 3.1 | C |
| 3.3 | Team navigation: `⌥←→`, `⌥↑↓`, `⌘⇧A` | 3.2, 2.1 | C |
| 3.4 | Guide lines and owner highlight | 3.3 | C |
| 3.5 | Answer permissions on tiles | 3.4 | C |
| 3.6 | Shell tabs | 3.5 | C |
| **Phase 4 · Clean mode** (track C) | | | |
| 4.1 | Clean view and the Terminal / Clean toggle | 3.6 | C |
| 4.2 | Clean input, permission block, question menus | 4.1 | C |
| **Phase 5 · Right island** (track R) | | | |
| 5.1 | Task doc and `omnia-task` | 1.3 | R |
| 5.2 | Overview and the Factory placeholder | 5.1 | R |
| 5.3 | Changes list | 5.2 | R |
| 5.4 | Diff on the stage, stage and discard | 5.3, 3.1 | R |
| 5.5 | Review comments | 5.4 | R |
| **Phase 6 · Dialogs** (track D) | | | |
| 6.1 | New work dialog | 1.3 | D |
| 6.2 | Settings dialog | 6.1 | D |
| **Phase 7 · Motion and polish** | | | |
| 7.1 | Morph between tile and stage, layout and tab motion | 2.11, 4.2, 5.5, 6.2 | |
| 7.2 | Polish audit: esc layers, focus, sizes, reduced motion, copy | 7.1 | |
| **Phase 8 · Ship** | | | |
| 8.1 | Install, sync, uninstall, README and RECIPE | 7.2 | |
| 8.2 | Final verification, screenshots, acceptance checklist | 8.1 | |

**Parallel groups:**

- **G0:** 0.1 with 0.2.
- **G1:** after 1.3, tracks S (2.1–2.11), C (3.1–4.2), R (5.1–5.3, then 5.4 once 3.1 is in) and D (6.1–6.2).
- Phase 7 and phase 8 run alone.

---

## 7. Rules for every implementer

Read this section before any brief. A brief plus this section is the whole spec for its slice.

1. **Where:** this worktree only. Never run `install.sh`, `setup.sh` or `sync.sh` here (section 5). To see Desk live, use `./desk-try.sh` and `tools/desk-shot.sh`.
2. **Runtime facts** (from `~/.config/herdr-app/AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`; read the parts you use):
   - Plain JS, gpui-kit builders, no HTML/DOM/Node APIs, no `setTimeout` (use `cx.timer.after/every`, `cx.sleep`), never keep a `cx` across callbacks.
   - `exec` returns only when the program exits (8 MiB, 30s default timeout). `readTextFile` stops at 1 MiB. Writes only under `~/.config/herdr-app`.
   - Mods re-render when agents, terminals, spaces, focus, theme or `shared()` change: do not poll those.
   - hc docs: no JS binding and no `hc doc` CLI. Use `io/hc.js`, which pipes JSON-RPC into `hc connect`.
   - Animations: `.transition(prop, {duration, easing})`, `.spring`, `.loop`, `.frames`, `svg().spin(ms)`. Only `opacity|width|height|left|top`. Everything else goes through section 10.
   - Drag and drop between elements is custom (`on_mouse_down`, `on_window_mouse_move`, `on_window_mouse_up`).
   - A mod draws only inside its block; menus, peek and dialogs are `openOverlay` of `gh44-desk` with `props {part: …}`.
3. **Pure vs io vs view:** `model/*.js` imports nothing from `herdr` or `gpui-*` and starts with `// Pure, so tests/ can load it.` Every new pure function gets tests in `tests/desk-<area>.test.js` (ESM, `node:test`, `node:assert/strict`, relative import from `../gh44-omnia/mods/gh44-desk/model/…`). `io/` wraps herdr and hc, with no logic worth testing. `parts/` and `ui/` render and handle events only.
4. **Never edit `lib/`.** Change the master in its mod, run `node tools/sync-shared.mjs`, and run that master's tests.
5. **Shared files:** `main.js`, `commands.js`, `store.js`, `mod.json`, `layouts/gh44-desk*.json` and `ui/kit.js` are created complete in 1.1. A later slice edits one only by appending its own entries. When two tracks run in parallel, a slice that must touch a file another track owns commits before the other track's next slice starts. Each slice commits only its own files.
6. **Copy and look:** text comes verbatim from `comps/b/desk.js` (labels, toasts, tooltips, empty states). Sizes, colors and states come from `comps/b/desk.css`, `comps/shared/base.css` and 03 §4.17, through `model/tokens.js`. No hex outside `tokens.js`.
7. **Code style** (repo plus Gentrit's `code.md` where it fits plain JS): named exports; a function with 2+ parameters takes one object; `handle*` handlers; `is*`/`has*`/`should*` booleans; named constants for magic numbers and strings; every `catch` handles, rethrows or reports; `await` every promise or mark it `void`; status unions over boolean pairs; a `switch` over a union has a `default` that throws on an unknown value; comment only complicated logic.
8. **Behavior to keep:** the label contract (`omnia.*`, `link.*`, `revive.*`), `omnia-work` and `omnia-child` as the only ways to start, notes on re-parent, reopen with `claude --resume`, the lead brief. Read `gh44-omnia/RECIPE.md` for the area you touch.
9. **Done for a slice:**
   - Its acceptance criteria hold.
   - `node --test tests/*.test.js` passes.
   - `herdr-app check gh44-omnia/mods/gh44-desk` passes.
   - Its render scenes were shot and compared with the prototype.
   - Then commit with the given message, only the slice's files, and report one line.
10. **Blocked:** if a platform fact turns out false, apply the fallback from `06-spike-results.md` or this plan. Record the change under "Changes from the plan" in `06-spike-results.md`, in the same commit, and keep going. Stop only if no fallback exists, then write the blocker there.

---

## 8. Slice briefs

Brief format: **Goal** · **Read** · **Build** · **Tests** · **Render scenes** · **Done when** · **Commit**.

### Phase 0 · Spikes

Spike code lives in `docs/redesign/spikes/<cN>/` (a probe mod or layout and a README with the result). Every spike appends its result to `docs/redesign/06-spike-results.md` in this shape: check, what was tried, result (pass, partial, fail), evidence (command output, shot path), the choice for later slices (primary or fallback), and the exact API to use.

#### 0.1 Render harness and layout spikes (C8, C7, C1, C2, C4, C9)

- **Goal:** know how to see Desk, and which layout mechanics work, before any Desk code.
- **Read:** AGENTS.md (layouts 261–349, options 416–447, commands 880–892, check and shot 58–76, overlays 1446), `layouts/main.json` and `gh44-omnia/layouts/gh44-omnia.json` (islands options), 03 §6.
- **Build** a probe mod `desk-probe` (a colored box showing its props, a timer counter, buttons that call `run()`) and a probe layout `desk-probe.json`. Link both like `desk-try.sh` will (new names only).

| Check | Try | Pass when | Fallback |
|---|---|---|---|
| C8 render harness | (a) A second window: `HERDR_APP_HOME=<scratch home> open -n /Applications/Herdr.app`, with the probe linked in that home, then `HERDR_APP_HOME=<scratch home> herdr-app shot x.png`. (b) The live window: `layout.switch desk-probe`, `herdr-app shot`, switch back to `gh44-omnia` | (a) shows the same hc terminals and the shot captures it | (b), always switching back in the same script, with a trap on exit |
| C7 islands | Chrome background, `corners {radii:[8,8,8,8], outside:"chrome"}`, `border`, `gap 8` on rows, a `focus` border | Rounded panels with gaps like `ref-layout-islands.png` | Flat blocks split by 1px borders, same structure |
| C1 clean swap | A `stack #stage-body` with `{agent:"focused"}` and a mod child; `layout.select {stack, child}` from a key and from `run()` | The terminal keeps running and keeps its scrollback after 10 swaps; the mod keeps its state | `layout.toggle` on two sibling blocks; then a layout rewrite |
| C2 show, hide, resize | `layout.toggle/show/hide {id}` and `layout.resize {id, px}` on the right island and on the side stack, from a key and from `run()`; check whether resize animates | Works from both; note whether width animates | A layout rewrite with `hidden`; and if nothing animates, Desk fades the content (section 10, A8) |
| C4 stage member | A layout with no `{tab:"active"}` block and one `{agent:"focused"}` block; `run("agent.focus",{terminal})` for agents in two other spaces and tabs | The block shows that agent, typing goes to it, and nothing else visible changes | Write the stage block as `{terminal:"tN"}` through the conductor |
| C9 live rewrite | Rewrite the probe layout file 20 times (writeTextFile and `layout.set`) while 3 `{terminal}` blocks and 2 mod blocks show; time to apply | Terminals stay alive, unchanged mod blocks keep state, applied in about 1s or less | Change structure less: keep a fixed 3×2 grid and hide unused cells with `hidden` and `layout.hide/show` |

- **Also:** write `tools/desk-shot.sh` in its first form (harness (a) or (b)) so 1.1 can reuse it.
- **Done when:** each row has a result and a choice in `06-spike-results.md`, with shots in `docs/redesign/spikes/c*/`.
- **Commit:** `docs(desk): spikes C1 C2 C4 C7 C8 C9 and the render harness`

#### 0.2 Data spikes (C3, C5, C6, C10), parallel with 0.1

- **Goal:** know how Desk gets live detail without a socket.
- **Read:** `hc schema` (terminal.list, events.subscribe, doc.get/set, terminal.read), AGENTS.md 1269–1280, `gh44-omnia/mods/gh44-omnia/context/transcript-read.js`.
- **Build:** node or shell probes under `docs/redesign/spikes/data/`.

| Check | Try | Pass when | Fallback |
|---|---|---|---|
| C3 changes | (a) Do `agents()`/`terminals()` re-renders carry status changes within 1s? (b) Doc change detection: poll `doc.get` through `hc connect` at 2s and measure the cost of one call; long-poll `hc events --json --doc omnia.probe` piped to `grep -m1 '"doc"'` inside `exec` with a 10 min timeout | (a) yes; (b) poll costs under 30ms, or the long-poll returns on a `doc.set` | Poll at 2s, only while the doc is shown |
| C5 needs_you key | A theme with `colors.needs_you`; read `theme().needs_you` in a live window | Present | Desk colors from `model/tokens.js` (the plan's default anyway, Q5) |
| C6 transcript tail | `exec("tail",["-c","+<offset>",file])` on the largest file in `~/.claude/projects/**` (find one over 30 MB); time the first read of the last 256 KB and of a 4 KB increment | Under 50ms | Cache parsed blocks per session under `~/.config/herdr-app/hub/desk/` and read only the tail on open |
| C10 status detail | `terminal.list` with `all:false` through `hc connect`: fields of `status` (state, kind, msg, progress), `turn`, any output or activity timestamp, `labels`; one agent in a permission prompt, one asking a question, one errored | kind and msg present for the blocked one | Parse the last 20 screen lines (`hc read`) for Claude Code's permission menu and question; quiet via screen hash (Q26) |

- **Also:** record the exact JSON request and response shapes. `io/hc.js` and `model/states.js` are built from them.
- **Done when:** results and choices are in `06-spike-results.md`. Both spikes append their own sections to that file, and each commits only its own section and probes; whoever commits second keeps the other's section intact.
- **Commit:** `docs(desk): spikes C3 C5 C6 C10, live data without a socket`

#### 0.3 Interaction spikes (C11, C12, motion primitives)

- **Goal:** know how to build the morph, cross-block drag and the comp's motion before UI slices need them.
- **Read:** `gpui-kit.d.ts` sections on `transition`, `spring`, `loop`, `frames`, `spin`, `paint_path`, `on_window_mouse_move`, `HoverCard`, element bounds or `canvas` prepaint; `gh44-agents/dragDrop.js:251` (today's ghost).
- **Build** in the probe mod:

| Check | Try | Pass when | Fallback |
|---|---|---|---|
| C11 bounds | Get a window-space box of an element (canvas prepaint bounds, or mouse event `position` minus `local_position`); open an overlay `frame:"none"` at a box and tween `left/top/width/height` to another box in 260ms ease-out | A ghost moves from a box in one block to a box in another, smoothly | Fade and rise (A10 in section 10) |
| C12 cross-block drag | Start a drag in block A (publish `shared("probe.drag")`); in block B read `on_mouse_move`/`on_mouse_up` while the button is held | B sees the hover and the release | Tab-row drop is not offered; "Open in a tab" stays on click and in the row menu (it already opens the team) |
| Motion | One example each: hover layer (absolute div, opacity 0→1 in 120ms), pop (opacity plus 4px `top` rise in 180ms), chevron crossfade, switch knob `left` 120ms, `svg().spin(1100)` on an arc over a static ring; reduced motion read through `lib/context`'s `readReducedMotion` (or `defaults read -g com.apple.universalaccess reduceMotion`) | Each looks like the comp's CSS | Instant change (only if a primitive fails; note which) |

- **Done when:** results, a shot or short description per primitive, and the chosen API names are in `06-spike-results.md`.
- **Commit:** `docs(desk): spikes C11 C12 and the motion primitives`

### Phase 1 · Skeleton

#### 1.1 Mod scaffold

- **Goal:** an empty but complete Desk window: every region drawn as an island in the right size and color, with the tokens, glyphs, kit and motion helpers every later slice uses.
- **Read:** this plan §3, `06-spike-results.md`, `comps/b/desk.css` (§4.17 sizes), `comps/shared/base.css` (roles, scales, glyph SVGs in `comps/shared/session.js:41-68`), `comps/b/desk.js:15-38` (icons), `gh44-omnia/layouts/gh44-omnia.json`, `tools/sync-shared.mjs`, `setup/files.sh` (to see what not to do).
- **Build:**
  - `mods/gh44-desk/mod.json`: `place none`, `focusable`, palette entries "Omnia Desk: New work" and "Omnia Desk: Demo".
  - `main.js` routes `props().part` to `parts/*.js`. Under `checking()` it renders every part stacked with the demo world.
  - `commands.js`: the full command table: `new`, `search`, `toggleMode`, `toggleSidebar`, `tab1`…`tab9`, `memberPrev/Next`, `rowPrev/Next`, `view1`…`view9`, `cycleLayout`, `attention`, `overview`, `changes`, `settings`, `escape`, `undo`, `demo`, `scene` (render checks). Each command maps to the part that handles it; unbuilt handlers no-op.
  - `store.js`: every `omnia.desk.*` key with its default: `tabs`, `active`, `right`, `collapsed`, `side`, `lens`, `modes`, `lastMode`, `fold`, `seen`, `sel`, `toasts`, `drag`, `hl`, `review`, `nw`, `nwDraft`, `nwRecent`, `settings`, `demo`. Plus doc names `omnia.views` and `omnia.task.<id>`.
  - `model/tokens.js`: dark and light neutrals and hues (02 §1.2, §1.3), the `--o-*` roles from `base.css`, type, space, radius and motion scales, §4.17 sizes; `getTokens({appearance})`.
  - `model/motion.js`: durations (`fast 120`, `base 180`, `slow 260`), easing (`ease-out` for `cubic-bezier(0.2,0,0,1)`), `getMotion({isReduced})` returning zeros when reduced.
  - `ui/glyphs.js`: the seven glyphs as SVG, working as a static ring plus an arc with `.spin(1100)`.
  - `ui/icons.js` with `icons/*.svg`: the comp's set plus A's trash, pencil, laptop, server, branch, sections, tree.
  - `ui/kit.js`: `row`, `button` (`primary`, `ghost`, `sm`), `iconButton`, `seg`, `switchControl`, `select`, `field`, `kbd`, `chip`, `badge`, `hoverLayer`, `ringLayer`, `chevron` (crossfade), each at §4.17 sizes.
  - `ui/motion.js`: `pop`, `fadeIn`, `rise`, `crossfade`, all honoring `getMotion`.
  - `parts/*.js` stubs that draw their island and a placeholder label.
  - `layouts/gh44-desk.json`: the frame from §3.2 with C7's island fields, `titlebar none`, `traffic_lights`, `window_drag` on the sidebar top and tab row, resizable dividers.
  - `layouts/gh44-desk.keys.json`: both sections with every binding from 03 §4.14 and Q19.
  - `tools/sync-shared.mjs`: add the `DESK_COPIES` manifest (§3.1) and copy the files. Check each master's relative imports and copy those too.
  - `desk-try.sh` (section 5, with `--switch --demo --reload --remove` and `set -euo pipefail`).
  - `tools/desk-shot.sh <scene>` from 0.1: try-link, switch, `herdr-app do gh44-desk.demo` and `gh44-desk.scene '{"name":…}'`, wait for render, shot, switch back, with a trap on exit.
  - `.gitignore` gets `.shots/`.
- **Tests:**
  - `desk-tokens.test.js`: every role resolves to a palette value in both appearances, no hex outside the palette, the §4.17 sizes.
  - `desk-motion.test.js`: reduced gives zeros.
  - `desk-lib-copies.test.js`: every `DESK_COPIES` file is byte-identical to its master.
- **Render scenes:** `frame` (dark), `frame-light`.
- **Done when:**
  - [ ] `./desk-try.sh --switch` shows the Desk frame with sidebar, tab row, stage island with head, tiles strip, right island and status bar at comp sizes, as islands on chrome.
  - [ ] `./desk-try.sh --remove` restores everything it touched.
  - [ ] Check passes with every part rendered under `checking()`.
  - [ ] Copy test passes.
- **Commit:** `feat(desk): gh44-desk mod scaffold, gh44-desk layout, tokens, glyphs, kit and try script`

#### 1.2 Live model, demo world, first path

- **Goal:** the tracer bullet. Real agents show in the sidebar grouped by space, and a click puts that agent's terminal on the stage with its head.
- **Read:** 03 §2.1 to §2.3, `lib/agents/leads.js`, `lib/agents/stores.js`, `06-spike-results.md` (C3, C4, C10), `comps/shared/data.js` and `comps/b/desk-data.js` (demo shapes), RECIPE agents section, `gh44-omnia/bin/omnia-alert`.
- **Build:**
  - `io/hc.js`: `rpc(method, params)` through `hc connect`; `listTerminals({all})`, `setLabels`, `send`, `keys`, `read({lines})`, `interrupt`, `answerPermission({terminal, choice})` (`1`, `2`, `3` with `hc keys`).
  - `io/live.js`: one model input from `agents()`, `terminals()`, `spaces()`, plus status detail.
  - `model/states.js`: hc status, labels and quiet input → `{state, reason, msg, since}`. Rules: blocked plus permission or question → `needs`; error or `omnia.report=blocked` → `blocked`; quiet after 10 min (Q26).
  - `model/team.js`: `getTeams`, `getTeam({root})`, `getRootOf`, `getNextN`, `getLabel` (`n · name`).
  - `model/demo.js`: the comp's agents, spaces, sessions, tasks, changes, views, worktrees, terminals and shells, in the same input shape as `io/live.js`.
  - `parts/sidebar.js`: a first By space list (space header and rows: glyph, label, wait time on attention rows).
  - `parts/stagehead.js`: glyph, `n · name`, "child of <lead>" or "n children" or "agent", branch.
  - A click on a row → `run("agent.focus",{terminal})` (or the C4 fallback).
  - `omnia-alert`: add `hc label <child> omnia.report=<kind>` before the send (additive). Extend `tests/omnia-alert.test.js`.
- **Tests:** `desk-states.test.js` (every mapping, quiet, wait time), `desk-team.test.js` (label lead over hc parent, numbering, roots per space, a closed lead), the `omnia-alert` label.
- **Render scenes:** `first-path` (demo: Omnia redesign's `2 · clean-view` on the stage).
- **Done when:**
  - [ ] With real agents, the sidebar lists them by space.
  - [ ] Clicking one shows its live terminal on the stage, and typing reaches it.
  - [ ] The head names it.
  - [ ] Demo mode shows the comp's world.
  - [ ] Tests pass.
- **Commit:** `feat(desk): live agent model, demo world, put an agent on the stage`

#### 1.3 Tabs, tab row, right island shell, status bar, toasts

- **Goal:** a tab is a team. Opening an agent opens or shows its team's tab; tabs close with Undo; the frame around the canvas works.
- **Read:** `desk.js` `openAgent` (1400), `closeTab` (1641), `renderTabs` (635), `renderStatus` (984), `toast` (263), `emptyDesk` (828), 03 §4.2 and §4.3.
- **Build:**
  - `model/tabs.js` (pure reducers): `openTeam({tabs, active, root, focus, layout})` adds at the end of the row, `closeTab` picks the right neighbor then the left, `reorder`, `setFocus`, `getTabInfo` (worst glyph, lead name, member count).
  - `parts/tabrow.js`: tabs with glyph, title, count, `×` (Undo toast "Closed the tab. <name> keeps running in the sidebar."), `+` (New tab, as `⌘T`; first New work), layout buttons (disabled without a team), Overview, Changes, Factory and Settings icon tabs with badges from `model/badges.js` (zeros until 5.2 and 5.3), `⌘1`–`⌘9`.
  - `parts/right.js` shell: head with title, team name, `×`; toggled by the icon tabs and `⌘⇧O`/`⌘⇧D` through `layout.toggle`; "Nothing selected" empty states.
  - `parts/status.js`: machine dot, `space · branch`, "n agents · n working".
  - `parts/toast.js`: one toast bottom center, 5.2s with Undo and 2.6s without, rise and fade (A6), `⌘Z` runs the last Undo.
  - Empty desk ("No tabs open…").
  - Tabs persist in `omnia.desk.tabs`.
- **Tests:** `desk-tabs.test.js` (open twice shows the same tab, insert position, close neighbor, reorder, closed root drops its tab), `desk-badges.test.js` (stub contract).
- **Render scenes:** `tabs` (three demo tabs, Overview open), `empty-desk`, `toast-undo`.
- **Done when:**
  - [ ] Clicking agents of two teams opens two tabs.
  - [ ] `⌘1`/`⌘2` switch tabs.
  - [ ] `×` closes and Undo restores.
  - [ ] Right island toggles with keys and icons.
  - [ ] Status bar shows counts.
- **Commit:** `feat(desk): tabs per team, tab row, right island shell, status bar and undo toasts`

### Phase 2 · Sidebar (track S)

Owned files: `parts/sidebar.js`, `parts/rail.js`, `parts/menu.js`, `parts/peek.js`, `parts/viewEditor.js`, and `model/{sidebar,urgent,unseen,treeNav,menus,rules,search,drop}.js`. Edits to `parts/tabrow.js` only in 2.9.

#### 2.1 Sections sidebar

- **Goal:** the Sections layout of `r3-sectioned-view.png`: Spaces, Agents · By space, Terminals · By space, with A's icons, indentation and the urgent-state rule.
- **Read:** `desk.js` 272–470 (rows, groups, sections, spaces, terminals, closed, pinned), `desk.css` sidebar rules, 03 §4.4, §4.5 and §4.18, round 3 items 1, 6, 7, 8, `lib/agents/closed.js`, `lib/running/running.js`, `lib/spaces/{worktreeList,spaceGit,spaceColors,machineNames}.js`, RECIPE spaces, terminals and closed sections.
- **Build:**
  - `model/urgent.js`: `getUrgentState({agents, isOpen, seen})` (error, needs, working, done until opened; open shows only error and needs).
  - `model/sidebar.js`: `getSectionsTree(input)` returns a row model with kind, depth, fold key, tail, chip, count and menu key. Machines get laptop or server and an `ssh` sub. Spaces get the space tile, urgent state, `↓n` and count. Worktrees show under a space with more than one. Agents go By space with team blocks (lead twisty, numbered children on tree lines, 18px indent). The needs-you second line carries the reason tag and msg. Error rows show icon and red time only. Terminals by space with port chips. Recently closed (folded, last 5 within 24h, `lib/agents/closed.js`) and Pinned (from Herdr `pinned`) when present. Rows of the active tab are `on-desk` and the stage member is current.
  - `parts/sidebar.js` renders it: sidebar top (traffic-light room, brand, layout switch placeholder, collapse button), search field and New work button as static controls (wired in 2.7 and 6.1), fold state in `omnia.desk.fold` (Spaces folded by default, Recently closed folded).
  - Clicks: space row opens its tab, else its first team, else New work in it; terminal row is a no-op until 3.6; closed row reopens with `getReopenArgs`.
  - Ports via `io/ports.js` (the `ps` and `lsof` method, every 5s); behind count via `io/git.js`.
  - Hover reveals `⋯` with an opacity transition (A4); the menu is wired in 2.5.
- **Tests:** `desk-urgent.test.js` (every rule from 03 §4.5 and round 3 item 7), `desk-sidebar.test.js` (sections tree from the demo input matches the comp's rows and order, indentation depth, the needs second line, error without text, worktrees only above one checkout, space chip only on leads in mixed views).
- **Render scenes:** `sidebar-sections`, `sidebar-spaces-open`.
- **Done when:** the sidebar matches the comp's Sections layout on demo data, row for row, and on real data.
- **Commit:** `feat(desk): sectioned sidebar with spaces, teams, terminals and the urgent-state rule`

#### 2.2 By status and not seen

- **Goal:** the By status view and the lavender not-seen dot.
- **Read:** `desk.js` `treeStatus` (474), `urgentGlyph`, `attention` (118), `renderAll` (1778, clearing unseen), 04 ★3.
- **Build:**
  - `model/unseen.js`: `isUnseen({agent, seenAt, isOnStage})` (done or idle or replied since last on the stage); `markSeen`.
  - Seen times live in `omnia.desk.seen`; putting an agent on the stage marks it.
  - `model/attention.js`: oldest wait first.
  - The status groups: Needs you, Blocked, Done not seen, Working, Idle, Done. Rows are flat, with "lead › name" in the tooltip and a space chip. Each group has a menu key.
  - The lens defaults to By space until 2.8 adds the menu. A temporary key `⌥2` switches it.
- **Tests:** `desk-unseen.test.js`, `desk-attention.test.js`, status grouping in `desk-sidebar.test.js`.
- **Render scenes:** `sidebar-status`.
- **Done when:** the dots appear and clear as in the comp, and By status matches the comp.
- **Commit:** `feat(desk): by-status view and not-seen dots`

#### 2.3 Merged layout and switch

- **Goal:** round 3 item 3: one tree of spaces, each with its teams then its terminals; a two-icon switch in the sidebar head, kept between visits.
- **Read:** `desk.js` `treeMerged` (465), `setSide` (143), `buildSide` (273).
- **Build:**
  - `getMergedTree(input)` in `model/sidebar.js`: Pinned on top, Recently closed at the end, empty space "No agents yet.".
  - The `seg` switch with aria labels and tooltips from the comp; `omnia.desk.side`.
  - Merged hides the view menu and everything view-related (enforced in later slices by a `isMerged` flag in the model).
- **Tests:** merged tree in `desk-sidebar.test.js`.
- **Render scenes:** `sidebar-merged`.
- **Done when:** the switch flips layouts, survives a reload, and the merged tree matches the comp.
- **Commit:** `feat(desk): merged sidebar layout and the sections-or-merged switch`

#### 2.4 Rail

- **Goal:** `⌘B` and the collapse button fold the sidebar into a 56px rail with search, New work and one space tile per space with its urgent state.
- **Read:** `desk.js` `renderRail` (600), `desk.css` `.rail` and `.desk.collapsed`, C2 result.
- **Build:**
  - `parts/rail.js`: tiles with the two-letter name, urgent badge and current marker. Search opens the sidebar and focuses search; New work opens the dialog; a tile opens its space.
  - Collapse via `layout.select` on `#side` and resize to 56, per C2.
  - Motion per A8 (fade the incoming content in 180ms if width does not animate).
- **Tests:** rail model (tiles, urgent state) in `desk-sidebar.test.js`.
- **Render scenes:** `rail`.
- **Done when:** `⌘B` toggles both ways, tiles open spaces, state badges match.
- **Commit:** `feat(desk): collapse the sidebar to a rail`

#### 2.5 Menus and row actions

- **Goal:** ★2: `⋯`, right-click and `⇧F10` open the row, terminal and group menus; every item that needs no later slice works, with toasts and Undo.
- **Read:** `desk.js` `showMenu` (999), `rowMenu` (1207), `termMenu` (1235), `groupMenu` (1248), `startRename`/`finishRename` (1496), `togglePin`, `stopAgent`, `closeAgents` (1530), RECIPE close and rename behavior, `lib/agents/{names,leads,closed}.js`.
- **Build:**
  - `model/menus.js`: item lists per context, pure. Labels, icons and kbd hints come from the comp; disabled rules too (Stop when done or idle). "Close the team" applies to a lead.
  - `parts/menu.js`: an overlay `kind:"popup"` at the pointer or anchor. Items are buttons with icon or pre glyph, label, kbd, radio check and danger style. `↑↓ Home End`, `↵`, `esc` closes and refocuses the anchor. Pop motion (A5). Actions return through the request queue.
  - Wire now: Open, Rename (inline field in the row, `↵` keeps, `esc` cancels, blur keeps, toast "Renamed to … (Herdr pane title, kept on resume)." with Undo, via `getRenameLabels` and `pane.rename`), Pin/Unpin (Herdr `terminal.pin`), Copy session id (`revive.session` to the clipboard), Stop (`hc interrupt`, toast with Undo note), Close / Close the team (today's close path, a lead takes its team, toast "Closed … Reopen from Recently closed." with Undo that reopens).
  - Terminal menu: Open (3.6), Open localhost:port (`cx.open_url`), Restart (ctrl+c then the same argv), Stop.
  - Group menu: Close done (n), Mark all seen.
  - Later slices fill in: New child (6.1), Quick view (2.10), Move to section (2.8), rule items (2.8), New work in this space (6.1).
- **Tests:** `desk-menus.test.js` (items per context, disabled rules, Merged hides view items, group member sets for close done).
- **Render scenes:** `menu-row`, `menu-group`, `rename`.
- **Done when:** every listed action works on real agents and is undoable where the comp offers Undo.
- **Commit:** `feat(desk): row, terminal and group menus with rename, pin, stop and close`

#### 2.6 Keyboard tree and multi-select

- **Goal:** ★4 and ★5.
- **Read:** `desk.js` `treeKey` (2118), `selectRow` (1565), `renderSelBar` (588), `selAction` (1578), `moveBetweenSections` (1710).
- **Build:**
  - `model/treeNav.js`: next and previous visible item, fold key, parent item, Home, End, type-ahead match from a buffer.
  - The sidebar takes a focus handle: `↑↓ Home End`, `→` unfolds or moves down, `←` folds or goes to the parent or group header, `↵` opens, `Space` toggles selection, `F2` renames, `⇧F10` or ContextMenu opens the menu, letters and digits jump by name (700ms buffer via `cx.timer.after`).
  - Focus ring drawn inside the row (§4.17).
  - `⌘`-click toggles and `⇧`-click selects a range of visible agent rows. The bar shows at 2+: "n selected", Move (hidden in Merged; menu in 2.8), Pin, Close, clear. `esc` clears.
  - `⌥↑`/`⌥↓` on a row moves its team a section (completed in 2.8; a toast until then: "Teams move between sections in a custom view. Pick one with ⌥3.").
- **Tests:** `desk-tree-nav.test.js`.
- **Render scenes:** `tree-focus`, `multi-select`.
- **Done when:** the sidebar is fully usable from the keyboard, and the selection bar acts on several agents.
- **Commit:** `feat(desk): keyboard tree and multi-select in the sidebar`

#### 2.7 Search and filter tokens

- **Goal:** `⌘K` search across agents, spaces and terminals, with the `is: space: lead: on:` tokens as chips.
- **Read:** `desk.js` 151–215 (rules and tokens), `treeSearch` (517), `unknownToken` (546), `takeTokens` (1099), `rulePicker` and `valueItems` (1062), `renderSearchBox` (571), search key handlers (2018–2050, 2184).
- **Build:**
  - `model/rules.js` (shared with 2.8): `ruleHit`, `matches`, `parseToken`, `tokenText`, `ruleText`, `valueLabel`, status aliases.
  - `model/search.js`: `getSearchResults({input, query, tokens})` returns agent rows, terminal rows, the "Start '…' as new work" row and the empty and unknown-token texts.
  - The search field uses `InputState` tokens for chips: click a chip to flip is / is not, `×` removes it, `⌫` in an empty field removes the last.
  - A token followed by a space, or any token on `↵`, becomes a chip. `↵` without a new token opens the first result, or starts New work with the text.
  - `esc` clears. The funnel button opens the two-step picker (field, then value) in `parts/menu.js`.
  - `⌘K` expands the rail first.
- **Tests:** `desk-rules.test.js` (rule semantics: any-of within a field, all-of across fields, negation, aliases, unknown values), `desk-search.test.js`.
- **Render scenes:** `search-text`, `search-tokens`.
- **Done when:** every comp search behavior works.
- **Commit:** `feat(desk): sidebar search with filter tokens`

#### 2.8 Custom views

- **Goal:** the lens menu, custom views with nested sections and rules, the view editor, Move to section, and views stored in the hc doc `omnia.views`.
- **Read:** `desk.js` `claims` (219), `treeView` (486), `openMenu` (1035), `setLens`, `openViewEditor`/`renderViewEditor`/`saveView`/`deleteView`/`indent` (1359–1397, 1877–1994), `fileInto` (1699), `moveBetweenSections`, `addRule` (1198); `lib/agents/views.js`; 04 V1; RECIPE views.
- **Build:**
  - `io/docs.js`: `readDoc`, `writeDoc` with compare-and-set retry, and `watchDoc` (poll or long-poll per C3). `omnia.views` holds `{views:[{id,name,rest,sections:[{id,name,color,parentId,rules?}]}]}`, seeded once from `shared("agents.views")`.
  - Membership stays in `omnia.section.<view>` labels.
  - `model/rules.js` adds `getClaims({view, teams, membership})` (dragged first, then the first matching section top to bottom).
  - `model/sidebar.js` adds `getViewTree`: sections 3 deep, color dot, rule funnel with tooltip "… fills itself: …", count, urgent state, empty texts, Unsorted, and `rest: hide` with "n other teams · Show".
  - Lens menu: By space `⌥1`, By status `⌥2`, custom views `⌥3`…, New view…, New view from a filter, Edit "…"…; `⌥1`–`⌥9` (Sections only).
  - `parts/viewEditor.js` dialog with every control and text from the comp, including "Delete view" with Undo and the name validation toast.
  - Group menu rule items: Add a rule…, Remove the rule(s), Edit view…, Hide teams in no section.
  - Row menu "Move to section in <view>" (radio). The selection bar's Move. `⌥↑`/`⌥↓` between sections, including "matches the rules of …, so it stays there".
- **Tests:** `desk-views.test.js` (claims order, nested sections, rest hide, delete reassigns to Unsorted, move-between-sections edge cases, seed from the shared shape), doc compare-and-set retry with a fake rpc.
- **Render scenes:** `view-week` (the comp's "This week"), `view-editor`, `lens-menu`.
- **Done when:** a view made in the editor appears, survives a restart, and fills itself by rules.
- **Commit:** `feat(desk): custom views in the omnia.views doc with rules and the view editor`

#### 2.9 Drag and drop

- **Goal:** the drop table of 03 §4.5: re-parent, detach, file into a section, open as a tab, reorder tabs, with refusals in words and Undo.
- **Read:** `desk.js` `dropFor` (1737), `reparent`, `detach`, `fileInto`, drag handlers (2218–2282), `desk.css` drag rules; `lib/agents/leads.js` `getLeadMove`, `getMoveNotes`; RECIPE drag and drop (EXPAND_MS, edge scroll, settle flash); `gh44-agents/dragDrop.js` (ghost); C12 result.
- **Build:**
  - `model/drop.js`: `getDeskDrop({drag, target, input, view})` returns `{isOk, hint, action}` with the comp's hint texts. Rules: lead row, space header, section header, Agents header (handed to 2.10), tab row; refusals for a child target, a lead dragged under a lead, another space, already there.
  - Pointer drag after `DRAG_THRESHOLD`, with a ghost hint near the pointer inside the sidebar (A12): the dragged row dims, the target gets a ring (A11). A folded lead opens after `EXPAND_MS`, the list edge-scrolls, and the moved row flashes (today's settle mark).
  - Release runs the move: labels, rank, notes via `getMoveNotes`, toast with Undo.
  - Tab row: per C12, the tab row reads `omnia.desk.drag` and shows its drop state, or the drop is skipped (fallback). Tabs reorder by drag inside the tab row with a 2px drop line.
- **Tests:** `desk-drop.test.js` (every row of the table and every refusal text).
- **Render scenes:** `drag-reparent` (mid-drag, held by the scene command), `drag-refused`.
- **Done when:** every drop in the table works on real agents, with Undo.
- **Commit:** `feat(desk): drag and drop in the sidebar and tab row`

#### 2.10 Faster views

- **Goal:** V2, V3 and V4 from 04, plus naming a view in place.
- **Read:** `desk.js` `saveFilterAsView` (1134), `quickView` (1150), `keepQuick`/`discardQuick`, `viewFromDrop` (1177), `finishViewName` (1185), `showNewView` (1114), `quickBar` (386), `newViewPill` (383).
- **Build:**
  - With tokens on: "n agents match" and **Save as view** (Sections only), which makes a one-section view with those rules (plus "name contains" for plain text), name from the rules, color from a space rule, `rest: hide`, and the toast.
  - Quick view of a team or space from the row and group menus: a dashed "Quick view, not saved" bar with Keep and Discard; switching views discards it.
  - While dragging a row, a dashed "+ New view" target on the Agents header; dropping makes a view with that team.
  - Naming in the Agents header: `↵` keeps, `esc` cancels, blur keeps.
- **Tests:** in `desk-views.test.js` (view from filter, quick view lifecycle, view from drop).
- **Render scenes:** `save-as-view`, `quick-view`.
- **Done when:** all three paths make views that behave like editor views.
- **Commit:** `feat(desk): save a filter as a view, quick views and new view by drop`

#### 2.11 Peek

- **Goal:** hovering an agent that is not on the desk shows its last lines in a popover with Allow, Deny and Open.
- **Read:** `desk.js` `showPeek` (1289), `hidePeek`, peek handlers (2198–2216), `lines` (235).
- **Build:**
  - `model/tiles.js` `getTailLines({screen, n})` (shared with 3.1, written here if 3.1 has not landed; else reused).
  - `parts/peek.js`: an overlay popup beside the sidebar at the row's height: head (glyph, name, "in <lead> · <space>", wait time), note with reason tag, 6 lines, Allow once and Deny when a permission waits (`answerPermission`), Open.
  - Opens after 450ms hover and closes 180ms after leaving; never during drag or for on-desk agents; hides on scroll; setting `peek`. Pop motion.
- **Tests:** tail lines in `desk-tiles.test.js`.
- **Render scenes:** `peek`.
- **Done when:** the peek matches the comp's timing and answers a real permission prompt.
- **Commit:** `feat(desk): peek on hover`

### Phase 3 · Desk canvas (track C)

Owned files: `parts/{conductor,stagehead,gridhead,tiles}.js`, `model/{deskLayout,tiles}.js`, and the canvas subtree of the layout. Edits to `parts/tabrow.js` only in 3.6.

#### 3.1 Conductor, Stage, tiles

- **Goal:** the Stage layout. The stage member's terminal is big, the rest of the team are live tiles under it (right island open) or beside it (closed), with the full stage head and the lead mark.
- **Read:** §3.2 of this plan, `desk.js` `island` (666), `tile` (688), `renderCanvas` (832), `leadMark` (664), `desk.css` `.isl`, `.tile`, `.tiles`, the 900px container block, 03 §4.2, §4.4, §4.6; C1, C2, C4, C9 results; `lib/pane/context.js`.
- **Build:**
  - `model/deskLayout.js`: `getCanvasTree({tab, team, isRightOpen, layout})` returns the canvas subtree JSON, and `getShapeKey` for it.
  - `parts/conductor.js` (inside the tabrow part): on a store change, a changed shape key writes the layout; otherwise it calls `agent.focus` and `layout.select`.
  - `parts/stagehead.js` complete: glyph, `n · name`, Lead mark, context ("child of <lead>" as a link, or "n children", or "agent") · branch · `83k ctx` (`getContextTokens` every 10s), Terminal / Clean seg (wired in 4.1), Focus button (3.2).
  - `parts/tiles.js`: per member a header (glyph, name button, wait time), the note line (Lead mark, or reason tag plus note), last 10 lines (working line in sky), needs and blocked borders.
  - Tile click → that member onto the stage (`setFocus` plus `agent.focus`). Tails via `hc read` for visible members.
  - The active island gets the lavender focus border.
- **Tests:** `desk-layout.test.js` (tree per layout and island state, shape key stability: member focus changes do not change the key), `desk-tiles.test.js` (tail lines from screen text, notes).
- **Render scenes:** `stage-strip` (right open), `stage-column` (right closed), `stage-child` ("child of").
- **Done when:**
  - [ ] Clicking a tile moves that member to the stage without a layout rewrite.
  - [ ] Toggling the right island moves the tiles.
  - [ ] The head shows context size.
  - [ ] Matches the comp.
- **Commit:** `feat(desk): stage layout with live team tiles and the full stage head`

#### 3.2 Grid and Focus

- **Goal:** the three layouts per tab: Stage, Grid (every member a real terminal island, 2 or 3 columns), Focus (stage alone). `⌘⇧L` cycles them and `⤢` toggles Focus.
- **Read:** `desk.js` `setLayout` (1470), the maximize handler (1839), `renderCanvas` grid branch, 03 §4.6.
- **Build:**
  - Grid and Focus trees in `deskLayout.js`. `parts/gridhead.js` is the island head of a grid member (glyph, name, Lead mark, mode seg, `⤢`).
  - The focused member gets the focus border.
  - Layout per tab in `omnia.desk.tabs`, the default from `settings.layout`.
  - The layout buttons in the tab row are pressed for the current layout.
  - `⤢` remembers the previous layout.
- **Tests:** grid columns by island state, Focus tree, cycle order in `desk-layout.test.js`.
- **Render scenes:** `grid-2`, `grid-3`, `focus`.
- **Done when:** all three layouts work per tab, and terminals survive switching.
- **Commit:** `feat(desk): grid and focus layouts per tab`

#### 3.3 Team navigation

- **Goal:** `⌥←`/`⌥→` step along the team, `⌥↑`/`⌥↓` step along the sidebar's visible agents (outside the tree), `⌘⇧A` opens the oldest wait, then the next.
- **Read:** `desk.js` `stepMember` (1443), `stepRow` (1452), `jumpAttention` (1555), `focusMember` (1436).
- **Build:**
  - Handlers in the conductor. `stepRow` reads the visible row order from `model/sidebar.js` (read only).
  - `⌘⇧A` uses `model/attention.js`; with no wait, toast "Nothing waits on you.".
  - Clicking the stage member again focuses its input (clean mode) or terminal.
- **Tests:** step order (wrap-around) in `desk-tabs.test.js`.
- **Render scenes:** none new (behavior). Check by hand with demo data.
- **Done when:** all three keys behave as in the comp, and the keys reach the terminal when it has focus (Q19).
- **Commit:** `feat(desk): step through the team, the sidebar and what waits on you`

#### 3.4 Guide lines and owner highlight

- **Goal:** round 3 item 5. With the lead on the stage, lines in the tree-line color tie its children's tiles to it (under the stage: drop from the lead's glyph and branch to each child; beside it: down the gap). Hovering an owner in the right island outlines its tile or island.
- **Read:** `desk.css` 370–400 (`.tiles.linked`), `desk.js` mouseover owner handler (2192), 03 §4.4.
- **Build:**
  - The tiles part adds 8px (strip) or 12px (column) of its own margin and draws the lines with `paint_path` or 1px divs at the glyph x of the stage head (16px island padding). No lines in Grid, with a diff on the stage, or with a child on the stage.
  - `omnia.desk.hl` (set by 5.2 and 5.3) draws a lavender ring layer on that tile or island (A11), including the lines of a highlighted tile.
- **Tests:** a line geometry helper in `desk-tiles.test.js` (positions for n tiles in both orientations).
- **Render scenes:** `guides-strip`, `guides-column`, `owner-hl`.
- **Done when:** both orientations match the comp.
- **Commit:** `feat(desk): guide lines from the lead and owner highlight on tiles`

#### 3.5 Permission answers on tiles

- **Goal:** a tile that waits on a permission carries Allow once and Deny, sending the same keys as clean mode.
- **Read:** `desk.js` `tile` `t-act`, `answer` (1656), 03 §4.7.
- **Build:**
  - `model/permission.js` (shared with 4.2): `getPendingAsk({status, screen, transcriptTail})` returns `{tool, command, options, why}` or null.
  - Tile buttons call `answerPermission`; toast "Sent 1 to … (hc keys, same terminal).".
  - Peek and Overview reuse the same function.
- **Tests:** `desk-permission.test.js` with real Claude Code permission screens and transcript tails as fixtures (capture during 0.2).
- **Render scenes:** `tile-permission`.
- **Done when:** a real permission prompt is answered from its tile.
- **Commit:** `feat(desk): answer permission prompts from team tiles`

#### 3.6 Shell tabs

- **Goal:** a terminal row opens a plain shell tab: the terminal on the stage, a head with name, "terminal in <space>", command, port chip and Open.
- **Read:** `desk.js` `openShell` (1417), `shellIsland` (798), `tabInfo` shell branch.
- **Build:**
  - Shell tab kind in `model/tabs.js`. The conductor writes `{terminal:"tN"}` for it. The stagehead shows the shell variant, with no mode seg and no tiles.
  - Tab row info for shells.
  - The terminal menu's Open works.
- **Tests:** shell tabs in `desk-tabs.test.js`.
- **Render scenes:** `shell-tab`.
- **Done when:** the comp's two terminals open as shell tabs, and Open opens localhost.
- **Commit:** `feat(desk): plain terminals open as shell tabs`

### Phase 4 · Clean mode (track C)

Owned files: `parts/clean.js`, `model/clean.js`, `io/transcript.js`.

#### 4.1 Clean view and toggle

- **Goal:** clean mode from 03 §2.4 and §4.7: same island and surface, only prompts, replies, child reports and a working line, toggled with `⌘\` or the seg, per member.
- **Read:** `comps/shared/clean.js`, `comps/shared/clean.css`, `desk.js` `setMode` (1463) and `modeOf`, 03 §2.4 and §4.7, `lib/context/transcript-read.js`, C6 result, `ref-clean-mode.png`.
- **Build:**
  - `io/transcript.js`: path from `revive.session` and `revive.cwd`, incremental tail from a byte offset via `exec`, refresh when the agent's status or turn changes plus a 1s timer while working.
  - `model/clean.js`: `getCleanBlocks({entries, agentState, isQuiet, showReports})` returns prompts (user strings), replies (assistant text), reports (the `[omnia] child …` regex from the comp), and a working line ("Working · 6m" or "Working, no output for 12m"). Tools and thinking are dropped.
  - `parts/clean.js`: Lilex 13/1.6 on `bg`, text up to about 110ch. Prompt is a `surface` band with a 2px lavender bar, a lavender `❯` and semibold text. Reply has the clay dot and `TextView.markdown`, with inline code in sky. Report is one dimmed line with the child's glyph.
  - Scroll sticks to the bottom; the offset per agent is kept in `localStorage`.
  - Mode per member in `omnia.desk.modes`, start mode from settings (last used, terminal, clean). `layout.select` on `stage-body` (and on grid cells).
  - Tiles always show the terminal tail.
- **Tests:** `desk-clean.test.js` (blocks from real transcript fixture lines: string prompts vs tool_result, text vs tool_use, reports, hiding reports, the working line).
- **Render scenes:** `clean` (demo `2 · clean-view`), `clean-light`.
- **Done when:**
  - [ ] Toggling keeps the terminal running (no restart, no reset).
  - [ ] Scroll is kept per mode.
  - [ ] Matches the comp.
- **Commit:** `feat(desk): clean mode over the transcript with the terminal-clean toggle`

#### 4.2 Clean input and prompts

- **Goal:** clean mode can talk: the `❯` input line sends with `hc send`; a permission shows inline with 1, 2, 3 and Open in terminal; question menus become buttons.
- **Read:** `comps/shared/clean.js` `askBlock`, `desk.js` `sendInput` (1665), the digit handler (2287), 03 §2.4 rules.
- **Build:**
  - The input row aligned with the prompt band's `❯`. `↵` sends via `hc send` (it waits for a draft). Typing `1`, `2` or `3` while a permission waits answers it.
  - The permission block (ochre border): "<name> wants to run <tool>", command, buttons "1 Allow once", "2 Allow <x> this session" (label from the screen), "3 Deny", "⌘\ Open in terminal", why line. Digits answer when the block has focus.
  - AskUserQuestion options become buttons sending their number. Auth or an unknown menu shows only "Open in terminal".
  - Placeholder "1 allow once · 2 allow for the session · 3 deny" when a permission waits, else "Message <name>".
- **Tests:** question menu parsing and digit mapping in `desk-permission.test.js`.
- **Render scenes:** `clean-permission`, `clean-question`.
- **Done when:** a real permission and a real question are answered from clean mode, and a message sent there shows in the terminal.
- **Commit:** `feat(desk): clean mode input and inline permission and question answers`

### Phase 5 · Right island (track R)

Owned files: `parts/{right,diff}.js`, `model/{taskDoc,overview,changes,reviewDraft,badges}.js`, `bin/omnia-task`, `io/git.js` (shared with 2.1: append only).

#### 5.1 Task doc and `omnia-task`

- **Goal:** 03 §2.2: a small doc per task that changes at milestones, written by the lead with a CLI.
- **Read:** 03 §2.2, `gh44-agents/lead-brief.md`, `bin/omnia-child` (how it finds the lead), `hc schema` doc.get/doc.set, C3 result.
- **Build:**
  - `model/taskDoc.js`: `applyTaskOp({doc, op, at, actor})` for `init {title, objective}`, `step add {title, owner}`, `step set {n, state, owner}`, `next {text}`, `decide {q, answer}`, `block {what, from}`, `unblock {n}`. States: `todo`, `working`, `needs`, `done`, `blocked`. Records `updated` and `updatedBy` and appends to an `activity` list (step changes).
  - `bin/omnia-task` (node, `#!/usr/bin/env node`): finds its task from the lead's `omnia.task` label (creates the doc and label on `init`), `doc.get`, applies, `doc.set` with the version, retries on conflict 3 times. Also `omnia-task show`.
  - `lead-brief.md`: one line ("When a step starts or ends, run `omnia-task step <n> working|done|blocked`; set the plan once with `omnia-task init` and `omnia-task step add`").
  - RECIPE gets an `omnia-task` entry.
- **Tests:** `desk-task-doc.test.js` (every op, invalid ops throw with a message, version conflict retry with a fake rpc), `omnia-task.test.js` (argument parsing, like `omnia-child.test.js`).
- **Render scenes:** none (CLI).
- **Done when:** a lead can create and update a plan from its terminal, and `doc.get` shows it.
- **Commit:** `feat(desk): task doc and the omnia-task CLI for leads`

#### 5.2 Overview and Factory placeholder

- **Goal:** the Overview island for the active tab's team, and the Factory placeholder.
- **Read:** `desk.js` `overviewHTML` (896), `stepGlyph`, `ownerChip`, `factoryHTML` (960), `renderRight` (965), 03 §4.9.
- **Build:**
  - `model/overview.js`: `getOverview({doc, team, statuses, leadReports})` returns title, objective, "Plan updated … by the lead", pips, steps with owner chips, Needs you, Blockers, Next, Decided, and Recent activity (child reports plus doc activity, Q20). Needs you is the doc's open decisions plus members in permission or question status, computed and never written. For a solo agent: first prompt as objective, a Now row and the "Want a plan here?" empty state.
  - `parts/right.js` renders it. Needs you answers in place (Allow once, Deny via `answerPermission`; Open puts the member on the stage). Recent activity is a disclosure with the chevron crossfade. Hovering an owner sets `omnia.desk.hl`; clicking puts it on the stage.
  - Badge: open decisions plus blockers in `model/badges.js`.
  - Factory: "Factory · later" text from the comp.
  - Doc refresh per C3.
- **Tests:** `desk-overview.test.js` (with doc, without doc, computed needs, badge counts).
- **Render scenes:** `overview`, `overview-solo`, `factory`.
- **Done when:** the comp's Overview renders from a real doc made with `omnia-task`, and answering a permission there works.
- **Commit:** `feat(desk): overview of the team's task and the factory placeholder`

#### 5.3 Changes list

- **Goal:** the Changes island: the team's files grouped by the agent that made them, with a status per agent and Ask for a PR.
- **Read:** `desk.js` `changesHTML` (938), 03 §2.6 and §4.10, `lib/review/{diff,agent}.js`, RECIPE review section.
- **Build:**
  - `io/git.js`: `git status --porcelain`, `git diff`, `git log <base>..HEAD` per team worktree.
  - `model/changes.js`: `getChangeGroups({members, editedFiles, status, commits})`. Files are attributed by each member's transcript Edit and Write calls (`readEditedFiles`). Status: In progress (working), Ready for review (idle or done with changes), Committed with the short sha.
  - Summary line "n files from n agents · n ready for review. Select a file to open its diff on the desk.".
  - Ask for a PR sends `/gh44-create-pr` to that agent (queued while it works, via `getSendStep`). Open agent. Empty states.
  - Badge: file count. Hovering a group sets `omnia.desk.hl`.
  - Selecting a file sets `tab.diff` (the island itself is 5.4).
- **Tests:** `desk-changes.test.js`.
- **Render scenes:** `changes`.
- **Done when:** real changes of a team show grouped per agent.
- **Commit:** `feat(desk): changes of the team grouped by agent`

#### 5.4 Diff on the stage

- **Goal:** a picked file opens as the diff island on the stage, and the whole team moves to the tiles. Stage and Discard per file and per hunk, with Undo.
- **Read:** `desk.js` `diffIsland` (711), `diffLines` (746), the stage, discard and close-diff handlers, `lib/review/{diff,blocks}.js`, RECIPE review (`applyBlock` with `git apply --check`).
- **Build:**
  - `model/changes.js` adds `getDiffRows({file})` with line labels ("line n", "removed line n") as the comp computes them.
  - The conductor selects `diff` on `stage-body`; tiles show every member, the author included; no guide lines.
  - `parts/diff.js`: head (path, "by <author>" link, +/−, Stage, Discard, close `×`), hunk headers with per-hunk Stage and Discard, add and delete colors. Scroll kept per file. `esc` or a tile click returns the stage.
  - Stage: `git add` or `git apply --cached`. Discard: patch reverse, keeping the patch for Undo. Toasts with Undo.
- **Tests:** diff row labels and patch building in `desk-changes.test.js`.
- **Render scenes:** `diff-stage`.
- **Done when:** staging and discarding a real file and hunk work, and Undo restores.
- **Commit:** `feat(desk): diff on the stage with stage and discard per file and hunk`

#### 5.5 Review comments

- **Goal:** round 3 item 4: click a line to comment, add several across the author's files, Submit sends them as one message.
- **Read:** `desk.js` `openComposer`, `addComment`, `submitReview` (763–796), review handlers (1844–1865, 2035), `desk.css` `.dl`, `.rc`, `.rv-bar`, `lib/review/{comments,feedback}.js`.
- **Build:**
  - `model/reviewDraft.js`: comments per author in `omnia.desk.review`; `getReviewBar`; `getReviewMessage` ("Review of your changes, n comments:\n- path, line n: text").
  - Click a line, or its `+` in the gutter (hover reveal, also reachable with Tab), to open a `Textarea` under it: `↵` adds, `⇧↵` breaks the line, `esc` cancels. Comments show under their line with Delete.
  - The bar shows from the first comment: "n comments on m files for <author>", Discard (Undo), Submit review. Sent with `hc send`, queued while the author works (`getSendStep`). Toast "Sent n comments to … as one message.".
- **Tests:** `desk-review.test.js` (message format, per-author keeping across files, removed-line labels, discard and undo).
- **Render scenes:** `review-comments`.
- **Done when:** a real review lands in the author's terminal as one message.
- **Commit:** `feat(desk): line review comments sent as one message`

### Phase 6 · Dialogs (track D)

Owned files: `parts/{newWork,settings}.js`, `model/{newWork,settings}.js`, `bin/omnia-work` and `bin/omnia-child` (the `--label` option only).

#### 6.1 New work

- **Goal:** the New work dialog of 03 §4.8 from every entry point, starting real agents.
- **Read:** `desk.js` `renderNewWork` (811), `newWork` (1477), `startNew` (1604), recent and nw handlers; 03 §2.5 and §4.8; `lib/agents/{newAgent,triggers,skills}.js`; RECIPE new agent box; `bin/omnia-work`, `bin/omnia-child`, their tests.
- **Build:**
  - `model/newWork.js`: `getStartArgs({text, space, checkout, type, machine, lead, nonce})` with `getStartPlan` and `getChildArgs`; defaults from settings; preselection rules (lead menu → child of that lead; space menu → that space; tab with a lead → child option offered).
  - `omnia-work` and `omnia-child` accept `--label k=v` (repeatable, passed to `hc run`; Q25). Extend their tests.
  - `parts/newWork.js`: a modal overlay dialog with title and hint, `Textarea` ("Fix the #171 review comments in the layout recipe"), hints line, the sentence "Start in [space] on [checkout] as [type] on [machine]", Recent chips, Cancel `esc` (keeps the draft in `omnia.desk.nwDraft`), Start `↵` (`⇧↵` new line), and the empty toast "Describe the work first.". `/` opens the skill picker and `@` the file picker (`getTriggerQuery`, `readSkills`, `git ls-files`); `#…` stays text.
  - Start runs the CLI with `omnia.start=<nonce>`, closes, opens the new agent's team tab at the end of the row (a child joins its lead's tab) once it appears, named from the prompt until Haiku renames it. Toast "Started with omnia-work in <space>. Haiku names it in a few seconds.". Recents updated.
  - Entry points: `⌘⇧N`, sidebar button, rail, row menu "New child of …", group menu "New work in <space>…", search "Start '…' as new work", and `↵` on a search without results.
- **Tests:** `desk-new-work.test.js` (args per type and checkout, preselection, recents), the `--label` option in `omnia-work.test.js` (new) and `omnia-child.test.js`.
- **Render scenes:** `new-work`, `new-work-child`.
- **Done when:** each type starts a real agent and its tab opens.
- **Commit:** `feat(desk): new work dialog starting agents, leads and children`

#### 6.2 Settings

- **Goal:** the Settings dialog with every section and control of the comp, saved as they change, and wired to what reads them.
- **Read:** `desk.js` `openSettings` (1312), switch and select handlers, 03 §2.7 and §4.12.
- **Build:**
  - `model/settings.js`: defaults and `sanitizeSettings` for `openAtStart` (tabs from last time, needs you first), `closeLeadTab` (keep running, ask to stop the team), `layout`, `side`, `peek`, `unseenDots`, `defaultType`, `defaultCheckout`, `renameWithHaiku`, `startMode`, `reports`, `theme`, `icons`.
  - `parts/settings.js`: nav (General, Desk, Sidebar, New work, Terminal and clean, Keyboard, Appearance, Factory · later disabled), rows with label, description and control (select, `switchControl` with knob motion A7), "Saved as you change them", `esc` closes. Keyboard is the read-only list from the comp.
  - Wire: Open at start (on load: restore tabs, or open the oldest wait); Closing a lead's tab (ask → a confirm overlay that can stop the team via `getTeamToStop`); not-seen dots off hides the dots; Rename with Haiku off passes the no-rename flag; theme switch (Q23); astronaut icons via `lib/agents/crewIcon.js` in rows, tiles and heads.
- **Tests:** `desk-settings.test.js` (sanitize, defaults, open-at-start choice).
- **Render scenes:** `settings-desk`, `settings-sidebar`, `settings-keyboard`.
- **Done when:** every control changes what it says, and choices survive a restart.
- **Commit:** `feat(desk): settings dialog wired to the desk`

### Phase 7 · Motion and polish

#### 7.1 Morph and layout motion

- **Goal:** the comp's `morph()` moments (tile to stage, tab switch, layout change, diff open and close) with the GPUI equivalent from Q10, and island width motion per C2.
- **Read:** `desk.js` `morph` (255) and its callers, `desk.css` view-transition rules, C11 and C2 results, section 10.
- **Build:**
  - `parts/conductor.js` records the source box (tile or island) before a change and the target box after. A `frame:"none"` overlay ghost of the source head tweens `left/top/width/height` in 260ms ease-out, then closes. Reduced motion: none.
  - Fallback per C11: a rise-and-fade of the new stage surface and tiles in 260ms.
  - Right island and rail transitions per C2 (A8, A9).
- **Tests:** box interpolation helper in `desk-motion.test.js`.
- **Render scenes:** none (motion). Check by hand; record a short note of what each moment looks like in `06-spike-results.md` under "Changes from the plan" if it uses a fallback.
- **Done when:** every `morph()` caller in the comp has its motion, and reduced motion turns all of it off.
- **Commit:** `feat(desk): morph between tile and stage and layout motion`

#### 7.2 Polish audit

- **Goal:** one pass over the whole desk against the comp and 03 §4.17: sizes, states, copy, keys and motion consistent everywhere.
- **Read:** this plan's sections 9 and 10, 03 §4.14 and §4.17, round 2 and 3 feedback; load the `review-animations` skill for the motion pass.
- **Build** (fixes only, no new features):
  - Esc closes exactly one layer in the comp's order (menu, peek, rename, view naming, search, selection, composer, diff on stage, dialog).
  - Focus rings drawn inside items, `tab_index` order, `aria`-like labels on icon-only buttons through tooltips.
  - Every row 28px, every control 28 or 24, icons 16/14/12.
  - Light theme contrast per 02 §1.6 (no `fg-faint` text).
  - Every toast and empty text equals the comp.
  - Reduced motion off everywhere.
  - Remove dead code and unused exports.
- **Tests:** existing ones. Add any pure helper extracted during fixes.
- **Render scenes:** re-shoot all scenes; compare each.
- **Done when:** the feature map (section 9) is checked row by row with no gap, written as a checklist in `06-spike-results.md`, "Audit" section.
- **Commit:** `fix(desk): polish pass for sizes, states, copy, keys and motion`

### Phase 8 · Ship

#### 8.1 Install, sync, uninstall, docs

- **Goal:** a normal install carries Desk as a second layout, and the repo docs describe it. No live install is run.
- **Read:** `setup.sh`, `setup/files.sh`, `sync.sh`, `uninstall.sh`, `README.md`, `RECIPE.md`, their tests (`setup.test.js`, `setup-answers.test.js`).
- **Build:**
  - `setup/files.sh` also places `layouts/gh44-desk.json`, merges the desk key sections, and links `gh44-desk` and `omnia-task`, the same way as the others.
  - `sync.sh` copies `gh44-desk.json` back, and its missing-mod check covers it.
  - `uninstall.sh` removes the Desk layout, key sections and `omnia-task`.
  - README: a "Desk" section (what it is, how to switch, `desk-try.sh` for development).
  - RECIPE: a Desk section describing parts, stores, docs and keys.
  - Extend the setup tests.
- **Tests:** setup tests updated and passing; `bash -n` and `shellcheck`.
- **Done when:** the tests prove setup would install Desk beside `gh44-omnia` without changing it.
- **Commit:** `feat(desk): install, sync and uninstall carry the desk layout`

#### 8.2 Final verification

- **Goal:** proof that everything in section 9 works, for Gentrit's morning review.
- **Build:**
  - Run every seam.
  - Shoot every scene in dark and light, and commit a chosen set (default desk, sections, merged, status, view, grid, focus, clean with a permission, overview, changes, diff with comments, new work, settings, rail) to `docs/redesign/shots/`.
  - Write `docs/redesign/07-desk-status.md`: what works, what fell back (from `06`), known gaps, and the try commands.
- **Done when:** the status doc lists every feature-map row as works, fallback or gap, with evidence.
- **Commit:** `docs(desk): final verification, screenshots and status`

---

## 9. Feature map

Every feature in the Desk prototype (`comps/direction-b.html`, `b/desk.js`, `b/desk.css`, `shared/*`) and in 03 §4, mapped to the slice that builds it. Slice 7.2 checks this table row by row.

### Window and system

| # | Feature | Slice |
|---|---|---|
| F1 | Full-window layout, `titlebar none`, traffic lights, sidebar 272 full height, tab row 40, status 28, gaps 8 | 1.1 |
| F2 | Islands on chrome: `bg`, subtle border, 8px corners; the active island has a lavender border | 1.1 (C7), 3.1 |
| F3 | Omnia brand mark (planet) in the sidebar top; window drag on sidebar top and tab row | 1.1 |
| F4 | One system: head 40, row 28, controls 28/24, icons 16/14/12, gutters 8/16; states hover, selected, multi-selected lavender-subtle, focus ring inside, active island border | 1.1, 7.2 |
| F5 | GH44 dark and light tokens, roles D1–D5, state colors | 1.1 |
| F6 | Plain glyphs: working (spinning arc), quiet (dashed), needs, blocked, done, idle, to do | 1.1 |
| F7 | Demo world matching the comp | 1.2 |
| F8 | Label contract and team model (lead label over hc parent, numbered children) | 1.2 |

### Sidebar

| # | Feature | Slice |
|---|---|---|
| F9 | Sections or Merged two-icon switch, kept between visits (also in Settings) | 2.3, 6.2 |
| F10 | Collapse button and `⌘B`; 56px rail with search, New work, space tiles with two letters and urgent state | 2.4 |
| F11 | Search field with `⌘K` hint and funnel button | 2.7 |
| F12 | New work button with `⌘⇧N` | 6.1 |
| F13 | Spaces section, folded by default; machine rows (laptop, server, `ssh`, online dot) | 2.1 |
| F14 | Space rows: space tile, urgent state, `↓n` behind, count; click opens its tab, its first team, or New work | 2.1 |
| F15 | Worktrees under a space with more than one: tree lines, branch icon, current brighter, fold | 2.1 |
| F16 | Agents · <view> header with the view menu button | 2.1, 2.8 |
| F17 | By space groups: space tile, count by name, urgent state right, `⋯`, drop target | 2.1 |
| F18 | Teams: lead twisty, numbered children on tree lines, 18px indentation | 2.1 |
| F19 | Agent row: glyph, name (lead semibold), wait time only on attention rows in ochre or red, space chip in mixed views, `⋯` on hover, full status in the tooltip | 2.1 |
| F20 | Needs-you second line (Permission or Question tag and request); error rows icon and red time only | 2.1 |
| F21 | Group urgent-state rule on groups, Spaces rows and rail tiles | 2.1, 2.4 |
| F22 | Rows of open teams marked; stage member current | 2.1 |
| F23 | Terminals · By space with port chips; empty text | 2.1 |
| F24 | Recently closed, folded, at the end; reopen with `claude --resume` | 2.1 |
| F25 | Pinned group on top | 2.1, 2.5 |
| F26 | By status: Needs you (oldest first), Blocked, Done not seen, Working, Idle, Done; flat rows with space chip | 2.2 |
| F27 | Not-seen dot; cleared on the stage; setting | 2.2, 6.2 |
| F28 | Merged tree: spaces with teams then terminals, Pinned top, Recently closed end, no view features | 2.3 |
| F29 | Row menu: Open, Rename (`F2`), New child of …, Quick view of this team, Move to section, Pin/Unpin, Copy session id, Stop, Close / Close the team | 2.5, 2.8, 2.10, 6.1 |
| F30 | Terminal menu: Open, Open localhost:port, Restart, Stop | 2.5, 3.6 |
| F31 | Group menu: Close done (n), Mark all seen, Add a rule…, Remove the rule(s), Edit view…, Hide teams in no section, Quick view of this space, New work in <space>… | 2.5, 2.8, 2.10, 6.1 |
| F32 | Right-click, `⇧F10` and ContextMenu open menus at the pointer; arrows, Home, End, `esc` | 2.5 |
| F33 | Inline rename; toast with Undo | 2.5 |
| F34 | Close (a lead takes its team) and Stop, with Undo toasts | 2.5 |
| F35 | Keyboard tree: `↑↓ Home End`, `←→` fold and parent, `↵`, `Space`, `F2`, `⇧F10`, type-ahead | 2.6 |
| F36 | `⌥↑`/`⌥↓` on a row moves its team a section | 2.6, 2.8 |
| F37 | Multi-select (`⌘`-click, `⇧`-click); bar with Move, Pin, Close, clear; `esc` | 2.6, 2.8 |
| F38 | Search in place: agents (name, note, space), terminals (name, command, port); groups; "Start '…' as new work"; `↵` opens the first; `esc` clears | 2.7 |
| F39 | Filter tokens `is: space: lead: on:`, `-` to exclude, aliases; chips flip and remove; `⌫` removes the last; unknown-token hint; funnel picker | 2.7 |
| F40 | "n agents match" and Save as view (Sections only) | 2.10 |
| F41 | Lens menu: By space `⌥1`, By status `⌥2`, custom `⌥3`…, New view…, New view from a filter, Edit "…"… | 2.8 |
| F42 | Custom view tree: nested sections (3), color dot, rule funnel and tooltip, counts, urgent state, empty texts, Unsorted, "n other teams · Show" | 2.8 |
| F43 | Rules and claims (dragged first, first matching section) | 2.8 |
| F44 | View editor: name, sections (color cycle, name, rules, nest and unnest, delete subtree, add), rule chips, Teams in no section, note, Delete view with Undo, Create or Save, validation | 2.8 |
| F45 | Views in the hc doc `omnia.views`; membership labels; seed from `shared` | 2.8 |
| F46 | Quick view with dashed bar, Keep and Discard; discarded when switching | 2.10 |
| F47 | Drop on the Agents header makes a view; name it in place | 2.10 |
| F48 | Drag and drop table: re-parent, detach, file into a section, open as tab, reorder tabs, refusals with reasons, ring, dim, hint, Undo, notes to three agents | 2.9 |
| F49 | Peek on hover (450ms open, 180ms close), Allow, Deny, Open, setting | 2.11, 6.2 |

### Tab row, canvas, status

| # | Feature | Slice |
|---|---|---|
| F50 | One tab per team: worst glyph, lead name, member count, `×` with Undo, `⌘1`–`⌘9`, drag to reorder | 1.3, 2.9 |
| F51 | Shell tab for a terminal row | 3.6 |
| F52 | `+` New tab in the tab row | 1.3, 6.1 |
| F53 | Layout buttons Stage, Grid, Focus (disabled without a team) | 1.3, 3.2 |
| F54 | Icon tabs Overview (badge), Changes (badge), Factory, Settings; `⌘⇧O`, `⌘⇧D`, `⌘,` | 1.3, 5.2, 5.3, 6.2 |
| F55 | Empty desk | 1.3 |
| F56 | Stage head: glyph, `n · name`, Lead mark, "child of <lead>" link or "n children" or "agent", branch, context size, Terminal / Clean, `⤢` | 1.2, 3.1, 4.1 |
| F57 | Stage is the native terminal | 1.2 |
| F58 | Tiles: header, note (Lead mark or reason tag), last 10 lines, working line color, needs and blocked borders, click to stage | 3.1 |
| F59 | Stage layout: strip under the stage (right open), 272px column beside (closed) | 3.1 |
| F60 | Grid layout: every member an island, 2 or 3 columns, focused border | 3.2 |
| F61 | Focus layout; `⤢` toggles with the previous layout; `⌘⇧L` cycles; layout per tab; default from Settings | 3.2, 6.2 |
| F62 | Lead mark on the stage head, grid island head and tile note | 3.1, 3.2 |
| F63 | Guide lines from the lead on the stage to its children's tiles; none in Grid or with a diff | 3.4 |
| F64 | Owner highlight from Overview steps and Changes groups | 3.4, 5.2, 5.3 |
| F65 | `⌥←`/`⌥→` along the team; `⌥↑`/`⌥↓` along the sidebar; `⌘⇧A` oldest wait then next | 3.3 |
| F66 | Allow once and Deny on a tile | 3.5 |
| F67 | Tile-to-stage and layout morph | 7.1 |
| F68 | Status bar: machine, space · branch, "n agents · n working" | 1.3 |
| F69 | Toast with Undo, `⌘Z` | 1.3 |

### Clean mode

| # | Feature | Slice |
|---|---|---|
| F70 | Prompt band with lavender bar and `❯`, reply with clay dot and markdown, inline code in sky, report line with child glyph, working and quiet line, about 110ch | 4.1 |
| F71 | `⌘\` and the seg toggle per member; start mode (last used, terminal, clean); scroll kept per agent and mode | 4.1, 6.2 |
| F72 | Hide child reports setting | 4.1, 6.2 |
| F73 | Input line aligned with the prompt `❯`; `hc send` | 4.2 |
| F74 | Permission block with 1, 2, 3, Open in terminal and the why line; digits answer; typing 1–3 in the input answers | 4.2 |
| F75 | Question menus as buttons; auth or unknown → Open in terminal only | 4.2 |

### Right island

| # | Feature | Slice |
|---|---|---|
| F76 | Right island head with title, team, `×` | 1.3 |
| F77 | Overview: title, objective, plan updated, pips, steps with owners, Needs you with answers, Blockers, Next, Decided, Recent activity | 5.2 |
| F78 | Solo agent Overview with "Want a plan here?" | 5.2 |
| F79 | Task doc, `omnia-task`, lead brief line | 5.1 |
| F80 | Changes: summary, groups per agent with status and sha, files with dir, name and +/−, current file, Ask for a PR, Open agent, empty states | 5.3 |
| F81 | Diff on the stage: head, Stage, Discard, close, line numbers, hunks, team to tiles, scroll kept, `esc` | 5.4 |
| F82 | Per-hunk stage and discard with Undo (03 §2.6) | 5.4 |
| F83 | Review comments: line click or gutter `+` or Tab, composer keys, comments with Delete, bar, Discard with Undo, Submit as one message, kept across files | 5.5 |
| F84 | Factory placeholder (tab, island text, disabled Settings entry) | 5.2, 6.2 |

### Dialogs and settings

| # | Feature | Slice |
|---|---|---|
| F85 | New work: composer, hints, sentence pickers, Recent, Cancel and Start, draft kept, preselection, every entry point | 6.1 |
| F86 | `/` skill and `@` file pickers; `#` stays text | 6.1 |
| F87 | Start with `omnia-work` or `omnia-child`; tab opens at the end of the row (child joins its lead); Haiku rename | 6.1 |
| F88 | Settings: all sections and rows of the comp, saved on change | 6.2 |
| F89 | Theme switch; astronaut icons option | 6.2 |
| F90 | Open at start; closing a lead's tab; defaults for New work | 6.2 |
| F91 | Keyboard model of 03 §4.14 in the keys sections | 1.1, each slice |
| F92 | `esc` closes one layer | each slice, 7.2 |
| F93 | Reduced motion | 1.1, 7.1, 7.2 |

---

## 10. Animation map

GPUI animates `opacity`, `width`, `height`, `left` and `top` (transition, spring, loop), plays frames, and spins SVGs. It does not transition colors, scale, rotate arbitrarily or run view transitions. Desk keeps the comp's durations (120, 180, 260ms) and easing (`cubic-bezier(0.2,0,0,1)` → `ease-out`), and every row below is off under reduced motion.

| # | In the comp (CSS) | GPUI equivalent in Desk | Slice |
|---|---|---|---|
| A1 | Working arc `spin 1.1s linear infinite` | Static ring plus arc SVG with `.spin(1100)` | 1.1 |
| A2 | Hover background and color, 120ms (rows, buttons, tabs, menu items) | `hoverLayer`: absolute fill in `surface-hover`, opacity 0→1 with `.transition("opacity",120)` | 1.1, each part |
| A3 | Chevron rotate on fold, 120ms (groups, twisties, activity) | `chevron`: right and down chevrons crossfading on opacity, 120ms | 1.1 |
| A4 | `⋯` and gutter `+` reveal, opacity 120ms | Opacity transition | 2.1, 5.5 |
| A5 | Menu, peek and dialog `pop`: fade and 4px rise, 180ms | `pop`: content opacity 0→1 and `top` 4→0 in 180ms inside the overlay | 1.1, 2.5, 2.11, 6.x |
| A6 | Toast fade and 10px rise, 180ms | Opacity and `top` transitions in the toast part | 1.3 |
| A7 | Switch knob `translate`, 120ms; track color | Knob `left` transition; track as two crossfading layers | 1.1, 6.2 |
| A8 | Sidebar to rail, grid columns 180ms | Per C2: Herdr resize if it animates; else instant toggle with the incoming content fading in over 180ms | 2.4 |
| A9 | Right island open and close, grid columns 180ms | Same as A8 | 1.3, 7.1 |
| A10 | Tile ↔ stage and tab, layout, diff morph (View Transitions, 260ms) | Ghost overlay tween of `left/top/width/height` in 260ms (C11); fallback fade and 4px rise of the new surface and tiles in 260ms | 7.1 |
| A11 | Border-color 120ms for focus, owner highlight, drop target | `ringLayer`: a 1–2px lavender outline layer with opacity transition | 1.1, 2.9, 3.4 |
| A12 | Drag hint fade 120ms | Opacity transition | 2.9 |
| A13 | Dragged rows at 45% opacity | Static opacity | 2.9 |
| A14 | Peek opens after 450ms, closes after 180ms | `cx.timer.after` (or `HoverCard` delays) | 2.11 |
| A15 | Type-ahead buffer resets after 700ms | `cx.timer.after` | 2.6 |
| A16 | Search field border on focus, 120ms | `ringLayer` | 2.7 |
| A17 | Today's settle flash after a drop (lit 500ms, 700ms fade) | Kept from RECIPE: opacity transition on a lavender layer | 2.9 |
| A18 | Astronaut motions (bob, shake, glint) when icons are astronauts | `lib/agents/crew.js` `PILOT_MOTION` through `crewIcon.js` | 6.2 |
| A19 | `prefers-reduced-motion` | `getMotion({isReduced})` from macOS `reduceMotion` | 1.1, 7.2 |

---

## 11. Out of scope

- Removing the `gh44-omnia` layout or its mods, and the cutover to Desk (Q13).
- GitHub, Linear and On-call panels and settings; the case editor (decision X).
- The factory beyond its placeholder; sub-teams deeper than one level (the `+n` chip idea).
- Sidebar gaps not in the comp: disconnected machines (gap 11), search over closed agents and commands (gap 12), "New view from a selection" (V5), Run script from Terminals.
- Editing key bindings in Settings (Q16); 1280px sizes (Q17).
- Full chat in clean mode; clean mode for remote agents' transcripts beyond `file.read --on`.
- Changes to gh44-theme (`tokens.json` `states`); Desk owns its state colors (Q5).

---

## 12. Risks

| # | Risk | Mitigation |
|---|---|---|
| 1 | Layout rewrites flicker or restart mods (C9) | Rewrite only on shape changes; selections through `agent.focus` and `layout.select`; fixed-grid fallback |
| 2 | `agent.focus` changes Herdr's model in ways that show (C4) | No `{tab:"active"}` block in Desk; fallback `{terminal}` blocks |
| 3 | Polling cost: `hc connect` spawns per call | Batch one `terminal.list` per change; tails only for visible members; docs only while shown |
| 4 | Morph fidelity without View Transitions (C11) | Ghost tween, else fade and rise; same timing |
| 5 | Cross-block drag to the tab row (C12) | Fallback drops that one target; clicking a row already opens the tab |
| 6 | Render checks at night use the live window (C8 fallback) | Script switches back with a trap; only new names are linked |
| 7 | Claude Code transcript and permission screen formats are not a public contract | Fixtures from real sessions in tests; "Open in terminal" for anything unknown |
| 8 | Keys that the terminal also needs | Bound in `mod:gh44-desk`, so a focused terminal keeps them (Q19) |
| 9 | Copy drift between `lib/` and masters | `desk-lib-copies.test.js` fails on any difference |
| 10 | One big mod grows a god class | Parts per file, pure model per concern, a router of about 50 lines |

---

## 13. Summary

1. **Phases:** 0 spikes, 1 skeleton, 2 sidebar, 3 desk canvas, 4 clean mode, 5 right island, 6 dialogs, 7 motion and polish, 8 ship.
2. **Slices:** 36. Each is one commit on `omnia-v2`, no push. 29 decisions were taken by default (section 2).
3. **Shape:** one new mod `gh44-desk`, placed by `part` prop, in a new `gh44-desk` layout. Today's `gh44-omnia` layout is untouched.
4. **Seams:**
   - `node --test` on new pure modules (`model/`, `omnia-task`) and a copy check for reused logic in `lib/`.
   - `herdr-app check` that renders every part.
   - Render checks with `tools/desk-shot.sh`.
5. **Parallel groups:**
   - G0: 0.1 with 0.2.
   - G1, after 1.3: track S (sidebar 2.1–2.11), track C (canvas and clean 3.1–4.2), track R (right island 5.1–5.5, 5.4 after 3.1), track D (dialogs 6.1–6.2).
6. **Morning:**
   - Try it with `./desk-try.sh --switch` (or `--demo`); undo with `./desk-try.sh --remove`.
   - It touches only the new mod link, the new layout, two key sections (backed up) and `omnia-task`.
7. **Top risk 1:** live layout rewrites and `agent.focus` side effects (C4, C9). Fixed-grid and `{terminal}` fallbacks are planned.
8. **Top risk 2:** motion without View Transitions or color transitions. Opacity layers, crossfades and a ghost tween are mapped for all 19 animations.
9. **Top risk 3:** render checks need a live Herdr window when a second instance fails (C8). The script switches back with a trap.
10. **Top risk 4:** Claude Code formats are not a public contract. Fixtures in tests, and "Open in terminal" as the floor.
