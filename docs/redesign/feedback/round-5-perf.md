# Round 5 item 4: Desk performance

Item 4 asked for a Desk that feels snappy and smooth. This file records what Desk costs, what changed, and what is left. Measured first, then fixed.

## How it was measured

- Engine: Herdr runs mods in QuickJS (`herdr_shell::engine::quickjs` in the app binary), with no JIT. Script cost per render matters far more than it would in Node.
- Recorder: `io/perf.js` (commit `6483f2b`). `gh44-desk.perf:on` times each part's render, groups renders into bursts (one change re-renders every copy back to back), times world builds, the conductor's wish, layout writes, `hc` and `exec` calls, and writes `data/gh44-desk/perf.json` every 2 s. Off, each hook is one boolean check.
- Load: `gh44-desk.perf:poke` bumps `omnia.desk.perfPoke`, one `shared()` write, which re-renders every copy exactly as an hc status event does. 30 pokes, then 30 tab switches (`gh44-desk.tab1` and `tab2`), each followed by a forced frame (`herdr-app shot`), in the `tabs` demo scene of a scratch window (`~/.config/herdr-app-desk-shot-r5perf`).
- An occluded window does not render at all (33 s of label ticks gave 0 renders), so every number below comes from forced frames.
- Each run used an exported commit, so other agents' half-done edits never mixed in. Runs vary by about 20% with the machine's load: the A/B pairs below were run back to back.
- Real event rate: `hc events` for 60 s with 2 agents working gave 7 status events, all `msg` changes with the state unchanged. With 10 working agents expect about 1 a second. Each one re-renders every Desk copy.

## Before and after

Script time per event is the sum of each shown part's mean render, in ms. "Before" is `4078c8b` (round 5 start); "after" is `e13b8c8`; "second pass" is `c2982ec` (proposals 1, 3, 4 and 5 done).

| What | Before | After | Second pass | Change |
|---|---|---|---|---|
| Script per event (one hc event or shared write) | 39.1 ms | 20.0 ms | 10.2 to 12.6 ms | under one 60 Hz frame; the tree drew 2 times in 30 events |
| Script per tab switch | 40.3 ms | 21.2 ms | 10.3 to 19.4 ms | the current row moves, so the tree draws on each switch, as it should |
| Sidebar tree draws per event | 1 | 1 | 0.07 (2 in 30) | retained view (`c2982ec`) |
| World builds per event | 13.3 (398 for 30) | 1.3 (39 for 30) | same | built once per run (`77854eb`) |
| Sidebar render | 15.9 ms | 11.2 ms | 4.2 to 4.4 ms, plus the tree when it draws (2.7 to 6.8 ms) | state layers (`e13b8c8`), world cache |
| Tab row render | 6.0 ms | 1.6 ms | same | world cache, state layers |
| Right island render | 4.8 ms | 2.2 ms | same | world cache, state layers |
| Tiles render | 4.3 ms | 2.7 ms | same | same, plus r5-stage's rebuild |
| Stage head render | 4.2 ms | 0.7 ms | same | same, plus r5-stage's rebuild |
| Status bar render | 3.4 ms | 1.0 ms | same | world cache, state layers |
| Conductor wish (per tab row render) | 1.9 ms | 0.2 ms | same | world cache |
| Stage and Focus layout write | layout file, 8 of 8 switches (about 107 ms to apply, spike C9) | `layout.set`, 8 of 8 (about 30 ms) | same | `55a610b` |
| Side and right island slide | 1 `layout.resize` per 16 ms frame for 180 ms, 2 store writes (each a full re-render), 1 to 2 canvas writes | none: open and close at once | same | removed by r5-stage (`2e8fd4a`, item 1) |
| Clean mode transcript reads, per working member | 2 execs a second (size, then tail) | 1 exec a second | same | `77906d8` |
| Grid layout file write | read, then write | read, then write | write only; a stale write reads and tries once more | `205d896` |
| Changes watch, right island closed | git script every 15 s | same | every 60 s | `b2669fa` |
| Diff watch | wakes every 250 ms, a new diff waits up to 250 ms | same | wakes every 2 s, a new diff reads one tick after the render that shows it | `e4bfb19` |

Same-session A/B pairs, script per event:

| Change | Without | With |
|---|---|---|
| World cache (`77854eb`) | 39.1 ms | 26.0 ms |
| State layers only when on (`e13b8c8`) | 22.0 ms | 15.4 ms |
| Retained sidebar tree (`c2982ec`), shared-write ticks | 19.2 ms | 10.2 ms, 12.6 ms (two runs) |
| Same, tab switches | 18.2 ms | 10.3 ms, 19.4 ms |

## What changed

1. **The world is built once per run** (`io/runCache.js`, `77854eb`). Every copy called `readWorld()` several times a render (the tab row 3 times, the conductor, `readSelection`, `readUnseen`, the badges), so one event built the world 13 times. Module scope is shared by every copy (AGENTS.md), and Herdr's live data cannot change during synchronous JS, so the input, the world and the unseen set are kept until the run's microtasks; any store write forgets them. Herdr returns fresh objects from every getter (`terminals() !== terminals()`, measured), so an identity cache was not possible.
2. **Stage and Focus write with `layout.set` again** (`55a610b`). `writeLayout` checks `{ layout }`, one level over the tree, and the stage pane's `border` and `focus` objects put it at 17, one over the host limit of 16. The Pane gaps option (always one choice selected, `options.pane_gaps.set`) already set `border`; it now sets `focus` too, and the tab block's pane is flat. Same look: the split-stage shot shows the 1px divider and the lavender focus line. A test keeps Stage and Focus at or under the limit.
3. **State layers switch at once and are built only when on** (`ui/kit.js`, `e13b8c8`). Every row built its selected, multi-selected, hover and ring layers on every render, each with a 120 ms opacity fade, so the fades could play. Herdr's own lists switch hover at once; in Operate mode motion should carry state, not decorate every hover. Authored moments stay: menu, peek and dialog pops, the toast, the switch knob, field focus.
4. **Clean mode reads a known transcript in one exec** (`77906d8`): the tail script prints the size first and reads only what was added.
5. **Tools**: `gh44-desk.perf:on|off|reset|poke` and `io/perf.js`, kept for later rounds.
6. **The sidebar tree is a retained view** (`TreeBox` in `parts/sidebar.js`, `c2982ec`). Made with `cx.new` in `init`; the sidebar keeps building the rows (they feed the search box, the drag rules and the keyboard), and a key of everything the tree draws (`getTreeBoxKey` in `model/sidebar.js`) decides whether to notify it, one tick later (`notify` during render throws). The key holds rows, folds, selection, the keyboard's row, hover, a held drag with its place, the settle mark, ports, the crown setting, the rename and view-name fields, a scene's hover and the look, so the tree redraws correctly whichever view a handler's `notify` reaches (the API does not say). The drag hint moved inside the tree box. `tests/desk-tree-box.test.js` pins that a re-read world keeps the key and that each sidebar behavior changes it. Shots, same as before the change: `tree-lines`, `tree-lines-sections`, `drag-reparent`, `drag-moved`, `multi-select`, `search-tokens`, `save-as-view-named` (`rename-light` and `tree-focus` show no field and no ring in the scratch window before and after: it has no keyboard focus).
7. **Grid's layout file write names its last text** (`205d896`) instead of reading the file first; a click, a `layout.set` or another writer makes it stale, and only then is the file read.
8. **The changes watch reads git every 60 s while Changes is closed** (`b2669fa`), only for the tab row's badge. Opening Changes or showing another team still reads at once.
9. **The diff reads at once on a change** (`e4bfb19`). Render asks for a round one tick later when the shown diff, `diffTick` or the composer changes; the loop wakes every 2 s instead of every 250 ms, and one round runs at a time.

## Timers and polling (live only; all skip demo mode and `herdr-app check`)

| Loop | Period | Cost | Verdict |
|---|---|---|---|
| Quiet tracker (`io/quiet.js`) | 30 s | 1 `hc connect` for working agents | keep |
| Tile tails (`io/tails.js`) | 2 s while tiles show | 1 `hc connect` for changed members | keep |
| Clean read (`parts/clean.js`) | 1 s per clean copy | 1 exec while the shown member works | keep, now 1 exec |
| Changes watch (`io/changes.js`) | 0.5 s tick; git read 3 s open, 60 s closed | 1 bash git script per read | done (proposal 4) |
| Task doc (`io/task.js`) | long-poll (`doc-wait.mjs`), 0.5 s switch check | node helper, returns about 25 ms after a change | keep |
| Views doc (`io/views.js`) | long-poll | same | keep |
| Diff watch (`parts/diff.js`) | 2 s, and at once on a change from render | one tab read every 2 s | done (proposal 5) |
| Ports (`parts/sidebar.js`) | 5 s | `ps` + `lsof`, about 50 ms off the UI thread | keep |
| Git per space (`parts/sidebar.js`) | 30 s | git per space | keep |
| Recently closed (`parts/sidebar.js`) | 15 s | one hc read | keep |
| Right island reports (`parts/right.js`) | 15 s | transcript greps | keep |
| Context tokens (`parts/stagehead.js`) | 10 s | one transcript tail | keep |

Polls that find no change re-render nothing (they compare before `cx.notify()`), so their cost is the exec, off the UI thread.

## Proposals

Done in the second pass: 1 (`c2982ec`), 3 (`205d896`), 4 (`b2669fa`), 5 (`e4bfb19`). Skipped by the lead's call: 2.

1. **Retained tree view for the sidebar (the biggest one left, about 10 ms an event).** A view made with `cx.new` renders only when notified or given props, not when Herdr's live data changes: in a probe, the child rendered once while its parent rendered 24 times. `set_props` throws during render, but `asyncCx.timer.after(0, (cx) => cx.notify(child))` works (probe: 6 key changes, 6 notifies, 7 child renders over 12 parent renders). The sidebar could render its tree in such a child keyed by everything `drawTree` reads (rows, fold, selection, keyboard row, held drag, renaming, ports), so events that leave the rows alone (focus moves, other parts' store writes, msg-only ticks where the row shows no msg) skip the tree. Costs: one frame of lag when rows change, and handlers inside the tree notify only the child, so the drag hint and the selection bar (drawn by the parent) must be re-wired. Done in `c2982ec` (What changed, 6): the drag hint moved into the tree box, and the key also takes hover, the held drag's place and the settle mark, so handlers need no re-wiring.
2. **`readStore` per run.** About 156 calls an event, 1.7 ms in total. Low value, and a cached value would be shared by callers that might mutate it.
3. **Layout file writes read the file first** (`io/canvas.js writeLayoutFile`). Only Grid writes the file now; keeping the last written text as `expected` saves one read off the UI thread.
4. **Changes watch with the right island closed.** It runs a git script every 15 s only for the tab row's Changes badge. 60 s while closed would do.
5. **Diff watch.** A 250 ms tick reads the tabs 4 times a second with no diff shown, and a newly opened diff waits up to 250 ms for its first read. Reading at once on `diffTick` or a tab change, and sleeping longer otherwise, is both cheaper and snappier.

## What to check on the real window

- Hover and selection in the sidebar, tab row, menus and tiles now switch at once, with no fade.
- Switching Stage and Focus tabs should feel quicker (30 ms layout apply instead of about 107 ms).
- With many agents working, scrolling and hovering the sidebar should not stutter when statuses tick.
- The sidebar tree after the retained view (`c2982ec`): drag a child onto another lead (hint, ring, settle mark), F2 rename and esc, ⌘B then tree keys (↑ ↓ ← → Home End, type-ahead), shift-click a range and the selection bar, both views (Merged and Sections) with a worktree space, and a status change showing in the row within a frame.
- Open a diff from Changes: its lines should show at once, not after a beat.
