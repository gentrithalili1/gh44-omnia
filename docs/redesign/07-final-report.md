# 07. Final report: Omnia Desk

The overnight build of Omnia Desk (direction B) as a second Herdr layout, `gh44-desk`, beside `gh44-omnia`. Slice 8.2 of [05-implementation-plan.md](05-implementation-plan.md). Branch `omnia-v2`, nothing pushed.

## Try it and undo it

```sh
cd ~/.herdr/worktrees/gh44-omnia/omnia-v2 && ./desk-try.sh --switch   # try: link, check, switch the window to Desk
cd ~/.herdr/worktrees/gh44-omnia/omnia-v2 && ./desk-try.sh --remove   # undo: all of it, back to gh44-omnia
```

`./desk-try.sh --demo` shows the prototype's demo world instead of real agents. If the window looks wrong, `ctrl-alt-shift-escape` resets it to Herdr's `main` layout. `desk-try.sh` touches only the new mod link, the new layout, two key sections in `keys.json` (backed up first) and an `omnia-task` link. It leaves the `gh44-*` mods, `settings.json`, themes, hooks and the Claude plugin alone.

## What works

All 93 rows of the feature map (05 §9) are built. 06's "Audit · slice 7.2" has the row-by-row list. Summary by area:

- **Window:** full-window layout with no titlebar, islands on chrome, GH44 dark and light tokens, state glyphs, 28 px rows, 40 px heads, 28 and 24 px controls.
- **Sidebar:**
  - Sections or Merged layout, and the 56 px rail with `⌘B`.
  - Spaces with machines and worktrees.
  - Agents By space, By status or a custom view, with teams, numbered children, not-seen dots, the urgent state, Pinned, Terminals with port chips and Recently closed.
  - Row, terminal and group menus, inline rename, Close and Stop with Undo.
  - Keyboard tree and multi-select.
  - Search with filter tokens and the funnel picker.
  - Views in the hc doc `omnia.views`, with the view editor, rules, Save as view, Quick view and a new view by drop.
  - Drag and drop, and peek on hover.
- **Tab row and canvas:**
  - One tab per team, shell tabs, `⌘1`–`⌘9`.
  - Stage, Grid and Focus layouts, with the stage head and Lead mark.
  - Tiles with their last lines, guide lines and owner highlight.
  - Team navigation keys and Allow or Deny on tiles.
  - The morph between tile and stage, and the status bar and toast with Undo.
- **Clean mode:** prompts and replies drawn from the transcript, the Terminal / Clean toggle, the input line, the permission block and question buttons.
- **Right island:**
  - Overview from the task doc (`omnia-task`).
  - Changes grouped by agent.
  - The diff on the stage with Stage and Discard per file and per hunk.
  - Line review comments sent as one message.
- **Dialogs:** New work (pickers, `/` skills, `@` files, `omnia-work` or `omnia-child`) and Settings (every section of the comp, theme switch, astronaut icons).
- **Install:** `setup.sh` carries Desk as a second layout, and `sync.sh` and `uninstall.sh` know about it (8.1). Not run against the real home.

**Animation map (05 §10):**

| # | Animation | Status |
|---|---|---|
| A1 | Working arc spin 1.1 s | done |
| A2 | Hover layer 120 ms | done |
| A3 | Chevron crossfade 120 ms | done |
| A4 | `⋯` and gutter `+` reveal | done |
| A5 | Pop for menus, peek and dialogs (180 ms, 4 px rise) | done |
| A6 | Toast fade and rise | done; rises 6 px as desk.css does (06 change 197) |
| A7 | Switch knob and track | done |
| A8 | Sidebar to rail | fallback: Herdr resizes without animation (C2), so the content fades in over 180 ms |
| A9 | Right island open and close | fallback, the same as A8; tiles fade in when they move between strip and column |
| A10 | Morph between tile and stage, tab, layout and diff | done: ghost tween of 260 ms (C11), seen slowed 20 times (`morph-slow`); real timing is a morning check |
| A11 | Rings for focus, owner highlight and drop | done |
| A12 | Drag hint fade | done |
| A13 | Dragged rows at 45% | done |
| A14 | Peek opens at 450 ms, hides at 180 ms | built; real pointer timing is a morning check |
| A15 | Type-ahead resets after 700 ms | done (desk-tree-nav tests) |
| A16 | Search field ring | built; the focus ring is a morning check (a scratch window never takes key focus) |
| A17 | Settle flash after a drop | done |
| A18 | Astronaut motions | done (`astronauts` scene) |
| A19 | Reduced motion | built, and every animation site is gated (06 change 188); with the macOS setting on it is a morning check |

## Verified how

| Seam | Result tonight (2026-12-20) |
|---|---|
| `node --test tests/*.test.js` | 1334 of 1334 pass (38 `desk-*` test files) |
| `herdr-app check gh44-omnia/mods/gh44-desk` | passes; on its own it fails 2 to 4 runs in 5 with "interrupted" (06 changes 198, 206). `desk-try.sh` and `setup.sh` now retry only that failure, up to 20 times (`947f79d`), and passed 3 of 3 |
| Copies (`node tools/sync-shared.mjs`, then `git diff gh44-desk/lib`) | no difference |
| Shell | `bash -n` on `desk-try.sh`, `setup.sh`, `sync.sh`, `uninstall.sh`, `install.sh` and `tools/desk-shot.sh` passes; shellcheck is not installed |
| `desk-try.sh` install and `--remove` | both ways in a scratch `HERDR_APP_HOME` and a scratch bin dir: link, check, layout, keys merged and removed, `omnia-task` link |
| Render scenes | All 159 scenes (dark and light) shot with no error. Each scene ran in a fresh scratch window (`tools/desk-shot.sh --stop` first), with forced frames every 0.5 s. 22 shots were read side by side with the comp: default desk, clean with a permission, diff with comments (light), Grid with 3 columns, New work, Settings (light), toast (light) and others. They match. `toast-undo-light`, a flake in 7.2, now shows its toast. `frame` keeps the tabs and layout of the scene before it (change 194), so `stage-strip` is the default-desk shot |
| Prototype | `direction-b.html` shot with headless Chrome at 1440×922 and compared with the `frame` scene: same regions, sizes, copy and states |
| Render time | measured per part in a scratch window (06 change 205): sidebar 16 ms, every other part 6 ms or less, against Herdr's deadline of about 50 ms |

The screenshots in [shots/](shots/) are a chosen set from the pass, resized to 1440 px wide. Every scene uses the demo world, never a real agent.

| Shot | Shows |
|---|---|
| `stage-strip` (+ `-light`) | Default desk: lead on the stage, tiles with guide lines, Overview |
| `sidebar-sections`, `sidebar-merged`, `sidebar-status` | The sidebar's Sections, Merged and By status layouts |
| `view-week` | A custom view with sections |
| `grid-2`, `focus` | The Grid and Focus layouts |
| `clean-permission` (+ `-light`) | Clean mode with the permission block |
| `overview`, `changes` | The right island's Overview and Changes |
| `review-comments` (+ `-light`) | The diff on the stage with review comments |
| `new-work`, `settings-general` (+ `-light`) | The New work and Settings dialogs |
| `rail` | The sidebar collapsed to the rail |

## Morning checks

The build ran on a locked screen: no real pointer or key reached the window, and scenes show only the demo world. These checks need an unlocked screen and real agents, and take about 30 minutes. They are in order: if step 1 or 2 fails, stop and run step 20. The number in brackets is the change in 06 with the details.

1. **Start.** Run `./desk-try.sh --switch`. Then check:
   - The sidebar lists the real spaces, teams, terminals with port chips, worktrees with `↓n` and Recently closed.
   - A closed row reopens.
   - No part shows "This view could not be rendered" [49, 198, 205].
2. **Typing reaches the stage.** Click a paneless child's row and type: the keys reach that child. Then ⇧F10 on a row, Open, type. If the keys go elsewhere, switch the stage to `{terminal}` blocks (Q4 fallback) [28, 135].
3. **Shell tabs.** Click a terminal row and type in it. Click Open on one with a port. Click a team tab: its agent is back on the stage [118].
4. **Tiles.** A real team's tiles show its last lines. Hover a plan step or a change group: its tile lights and clears, with no terminal flicker [54, 97].
5. **Answers.** On a real permission prompt, try Allow once in each place. Each time the prompt goes:
   - on the tile;
   - from the peek;
   - by pressing 1 in Clean's input [67, 145, 180].
6. **Clean mode.** Put a real agent on the stage and press ⌘\.
   - Its prompts and replies show, and new replies arrive at the bottom.
   - Send a message to an idle agent.
   - ⌘\ back and type in the terminal [131, 145].
7. **Layouts.** ⌘⇧L cycles Stage, Grid and Focus with live terminals in every island. Click a grid head and type: the keys reach that member [75].
8. **Morph timing.** Click a tile, ⌘1 and ⌘2, ⌘⇧L, open and close a diff. Each one flies or crossfades once and leaves no flicker [186].
9. **Team keys.** Use ⌥←→, ⌥↑↓ and ⌘⇧A, once from a focused terminal and once from the sidebar. Then type: the keys reach the stage member [83].
10. **Row menus.** Right-click a row and try each action:
    - Rename: the pane title changes.
    - Pin.
    - Stop a working child, then Undo.
    - Close a lone agent, then Undo.
    - Restart a dev server from the terminal menu [124].
11. **Keyboard tree.** Tab into the tree. Try ↑↓←→, Home, End, letters, ↵, Space, F2, ⇧F10 and esc. ⌘-click two agents, Close them, Undo [138].
12. **Search.** Press ⌘K and type `is:needs ` (it becomes a chip), then `theme`.
    - ⌫ twice removes the text, then the chip.
    - Click a chip to flip it.
    - Use the funnel's Status › Blocked.
    - ↵ opens the first agent, and esc clears [151].
13. **Views.**
    - Make a view with a rule. Restart Herdr: the view comes back and fills itself.
    - Filter `is:needs`, Save as view, name it.
    - Quick view of a team, Keep, ⌥4 [160, 175].
14. **Drag and drop.** First run `docs/redesign/spikes/c12/pointer-check.sh`. If it fails, set `IS_TABROW_DROP` to `false` in `model/drop.js`. Then try each drag and Undo it:
    - a solo agent onto a lead, and out again;
    - an agent into a view section;
    - an agent onto the tab row;
    - two tabs reordered;
    - a row onto the Agents header [166, 169, 175].
15. **Peek.** Hover a child of another tab's team for half a second, move onto the peek, then leave: it opens, stays, then goes [180].
16. **Right island.**
    - Ask for a PR on a ready child.
    - Stage and Discard a hunk and a file, and Undo each.
    - Click a diff line, type, ⇧↵, ↵ adds; esc cancels, and a second esc closes the diff.
    - Submit a review: one message lands [80, 104, 110, 112].
17. **Theme and toast.** Settings › Appearance › Theme flips the real window. In light, ⌘W a tab: the toast says "Closed the tab. …" and has Undo [85, 199].
18. **Rail.** ⌘B both ways: the traffic lights clear the first tab, and a dragged sidebar width comes back after a collapse [93].
19. **Reduced motion.** Turn on System Settings › Accessibility › Display › Reduce motion, then switch to Desk again. Nothing animates: no ghost, no spin, no pop. Turn it off [188].
20. **Undo.** `./desk-try.sh --remove` puts the window back on `gh44-omnia` with its keys as before.

## Fallbacks and changes from the plan

06's "Changes from the plan" lists all 206 changes. The ones that change what you see:

- **Status detail:** read from `terminals()`, not `hc connect` (change 1). Docs are watched with a long-poll helper (change 3).
- **Sidebar and right island motion:** fades in, since Herdr resizes without animation (A8, A9; change 11).
- **Morph:** the primary ghost tween, not the fade fallback (change 181).
- **Factory:** hidden everywhere, as in the comp after round 3 (change 192, F84).
- **Search chips:** sit beside the field, not inside it (change 146).
- **View editor:** its picker and select are popups inside the dialog (change 157).
- **Grid:** the grid layout is written with `layout.set` (change 12).
- **Plan file name:** the brief named this file `07-desk-status.md`. It is `07-final-report.md`, as the overnight instructions asked.

## Known gaps

- **Render deadline:** Herdr stops a render that runs over about 50 ms. The sidebar takes 16 ms on a 14-terminal world. A much bigger world could reach the deadline. 06 change 205 has the fix to apply if it does.
- **`herdr-app check` by hand:** the check renders every part in one pass, about 60 ms against a deadline of about 50 ms, so a plain `herdr-app check` often fails with "interrupted". Run it a few times; the scripts retry it. Any other message is a real error.
- **Not tried with real input:** pointer and keyboard paths, live transcripts, live answers and the 260 ms timing. The morning checks cover them.
- **Cross-block drag to the tab row (C12):** untested. It sits behind one constant.
- **Out of scope (05 §11):** 1280 px sizes (Q17), editing keys in Settings (Q16), Factory beyond its placeholder, cutover from `gh44-omnia`.
- **Two additive CLI changes** reach the live install only after a merge to main and a normal install: `omnia-work --label`, and the `omnia.report` label from `omnia-alert`. Without them, Desk finds a new agent by its task text and shows Blocked from hc errors only.
- **Icon buttons** are not Tab stops (change 197).
- **Tools:** shellcheck is not installed, so only `bash -n` ran.
