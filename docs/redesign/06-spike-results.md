# 06. Spike results: Omnia Desk

Results of phase 0 of [05-implementation-plan.md](05-implementation-plan.md). Each spike appends its own section: check, what was tried, result, evidence, the choice for later slices, and the exact API to use. Later slices record plan changes under "Changes from the plan".

## Changes from the plan

From slice 0.2 (data spikes). Each line names the plan item it changes and the slices that build on it.

1. **Status detail comes from `terminals()`, not from `hc connect` (Q8, §3.3; slices 1.2, 3.5, 4.2).** Every `terminals()` entry carries `report` (the hc status record: `state`, `kind`, `msg`, `progress`, `app`), `status` (hc's word, `error` included), `status_ms`, `turn`, `labels` and `parent`. The mod re-renders within about 30 to 170 ms of any change, a msg-only change included. So `io/live.js` reads `terminals()` and needs no batched `terminal.list` and no 3 s timer while an agent is blocked.
2. **The model's member list comes from `terminals()`, not `agents()` (§3.3; slice 1.2).** `agents()` lists only terminals with a pane. Sub-agents without a pane (every `omnia-child` before it gets a pane) are missing there. Use `agents()` only to join pane, space, tab, `focused` and `pinned` by `address`.
3. **hc docs are watched with a long-poll helper, polling is the fallback (Q22; slices 2.8, 5.1, 5.2).** `doc-wait.mjs` (copy to `gh44-desk/io/doc-wait.mjs`) run through `exec("node", …)` returns about 25 ms after a `doc.set`. A pending `exec` does not hold up other `exec` calls. Poll `doc.get` at 2 s only if `node` is missing.
4. **Doc names are short (Q3; slice 5.1).** hc accepts 1 to 32 characters of `a-z 0-9 - _ .`, starting with a letter or digit, not shaped like a terminal id. `omnia.task.<id>` leaves 21 characters for the id.
5. **Clean mode's first read starts 256 KB before the end, not at 0 (§3.3; slices 4.1, 5.2).** Today's `READ_TRANSCRIPT` from offset 0 takes 2.3 s on a 53 MB transcript; from 256 KB before the end it takes 16 to 22 ms.
6. **Quiet state uses a screen hash (Q26; slice 1.2).** hc has no output timestamp: `status_ms` moves only when the state word changes. Hash the batched `terminal.read` (`lines: 3`) of working agents every 30 s; a new `report.msg` also counts as output.
7. **Blocked (red) reads `terminals()` (Q9; slice 1.2).** hc's `error` state is in `terminals()[].status` and `report.state`; `agents()` has no `error`. The `omnia.report` label reaches `terminals()[].labels` within about 120 ms.

From slice 0.1 (render harness and layout spikes):

8. **Render checks run in a second window, at zoom 0.8889 (Q12, §4; every UI slice).** `tools/desk-shot.sh` opens Herdr with its own `HERDR_APP_HOME` on the same herdr-core. That window opens at 1280×820 whatever `window.json` says and has no resize command, so its settings use zoom 0.8889 and it lays out like a 1440×922 window. Shots are 2560×1640 px. Compare with the comp at 1440 wide.
9. **The scratch window is a Herdr client (§4; 1.1, 8.2).** A real agent it shows that is `done` turns `idle` for every client, the person's window included, and its sounds would double the person's (the harness turns them off). Render scenes run Desk in demo mode, and when an `{agent:"focused"}` block must show a live terminal, the scene first focuses a probe agent (`--do 'agent.focus {"terminal":"tN"}'`).
10. **A `<mod>.<command>` reaches every shown copy of the mod (Q1; 1.1 `main.js`, `commands.js`).** With one mod in many blocks, each part receives every `gh44-desk.<command>`. The `commands.js` table names one owning part per command; the router in every copy drops commands its part does not own. Copies in an inactive stack child or a hidden node get nothing, so the owner must be a part that is always shown (`tabrow` or `status`).
11. **Show, hide and resize do not animate (A8, A9; 1.3, 2.4, 7.1).** `layout.toggle|show|hide|resize` apply in one frame and take no duration. Desk uses the planned fallback: the incoming content fades in (opacity 0→1, 180 ms), the width changes at once.
12. **The conductor writes with `layout.set` (§3.2 C9; 3.1).** `layout.set` applies in about 30 ms (and saves the file); a file write applies in about 107 ms. Both keep terminals and mod copies. A mod copy survives a move to another parent as long as its block keeps its id and props; changed props restart it, so per-member parts keep their own state in `store.js`, not in the instance.
13. **Bordered islands use `radius`, not `corners` (C7; 1.1 layout).** `corners` is ignored on a container with its own visible border or focus border. The stage island is a column with `radius 8`, `border` and `focus.border` (it clips the terminal to the curve); borderless islands (tiles, right) may use `corners {radii:[8,8,8,8], outside:"chrome"}` or `radius` alike.
14. **Mod runtime notes (1.1).** Read `props()` inside `init`: its first argument came back without the props in a live window. Write files with `writeTextFile` (`fs/promises` writes did not land in a live window). `herdr-app check` prints no `console.log`.

From slice 0.3 (interaction spikes):

15. **Morph boxes come from layout geometry; pointer boxes are a cross-check (Q10, A10; slices 3.1, 7.1).** The ghost tween works (C11), and it needs a window box for the source and the target. A pure `getRegionBoxes({layout, viewport, zoom})` in `model/deskLayout.js` walks the layout tree Desk writes (px sizes, `gap`, `padding` as `[vertical, horizontal]`, 1 px borders, weights) over `window.viewport_size() / zoom`. It needs no pointer, so keyboard morphs (`⌘1`, `⌘⇧L`) get one too. Checked: the dst island computed this way matched `on_size_change` within 1 px and the ghost landed on it. A pointer event's box (`position - local_position`, size from `bounds`) is used only after `spikes/c12/pointer-check.sh` passes on an unlocked screen.
16. **Tab-row drop is built on the documented window events, behind one switch (C12; slice 2.9).** No synthetic pointer event could reach a window tonight (screen locked), so C12 is untested. `gpui-kit.d.ts` documents `on_window_mouse_move` as "every pointer move in the window, wherever the pointer is" and `on_window_mouse_up` as releases "anywhere in the window, including releases handled by terminals", which is the cross-block case. Slice 2.9 builds the tab-row drop that way behind `IS_TABROW_DROP = true` and runs `pointer-check.sh` when the screen is unlocked; on FAIL it sets the constant to `false` (the plan's fallback: "Open in a tab" stays on click and in the row menu).
17. **Transitions never play on mount; exits need the element kept (A5, A6, A10; slice 1.1 `ui/motion.js`, 1.3 toast, 2.5 menus, 6.x dialogs).** `.transition` animates later changes of a value only. `pop`, `fadeIn` and `rise` mount at the start values and flip to the end values with `cx.timer.after(16, …)`. An exit flips back and unmounts after the duration.
18. **Reduced motion is read with `defaults read com.apple.universalaccess reduceMotion`, no `-g` (A19; slice 1.1).** The key is missing unless the person set it: exit 1 means off, stdout `1` means on, exactly as `readReducedMotion` in `gh44-omnia/context/client.js`. That file imports `herdr`, so it is not a `lib/` copy: Desk's `io/` runs the same `exec` (about 15 ms) once per part `init`. The `-g` spelling in 05 §8 reads the global domain and always fails.
19. **Timing in shots of a locked screen is not trustworthy (§4; every motion slice).** With the screen locked the scratch window is occluded and paints irregularly: one transition held its start value until the next repaint, another was already at its end. Shapes and end states are right in shots; check durations with `pointer-check.sh` on an unlocked screen, not with shot timing at night.

From slice 1.1 (mod scaffold):

20. **Layout colors are Herdr theme names, so island lines are close, not exact (Q5, §3.2; 1.1, 3.1, 3.2).** A layout file can name only theme colors (or one hex for both appearances). The gh44 Herdr themes have no `border-subtle` and no lavender role. Island borders use `hover` (dark `#24262B`, light `#E2D8CD`; border-subtle is `#232428` and `#E4DAD0`) and the stage's focus border uses `ansi5`, which is lavender in both gh44 themes (`#C1A0F4`, `#744DB8`), at full strength instead of the comp's 55% blend with border. The sidebar divider is `hover` too, resize hover `ansi5`. Mod-drawn borders (tiles, fields) use `tokens.color.islandBorder` and `focusLine` exactly. The conductor (3.1) writes the same names.
21. **The sidebar head is its own block (§3.2; 2.3, 2.4).** `window_drag` is per block, so each side stack child is a column: `#sidebar` = `#sidehead` (40px, `window_drag`, part `sidehead`) + `#sidebar-list` (part `sidebar`), and `#rail` = `#railhead` (part `sidehead`, props `variant: "rail"`) + `#rail-list` (part `rail`). `layout.select {stack: "side", child: "sidebar" | "rail"}` is unchanged.
22. **The toast floats bottom left over the status bar, not bottom center (Q27; 1.3).** Round 3 moved `.b-toast` to `left: side-w + gap; bottom: 1px` (desk.css). The floating block sits on `#work` with `edge: bottom, align: start` (Herdr insets it 12px). The `toast` part draws nothing while no toast waits, so Herdr shows no frame.
23. **Desk render scenes park the scratch window and verify the probe (change 9; every UI slice).** `tools/desk-shot.sh <scene>` with no `--mod`/`--layout` copies in gh44-desk, starts or reuses the probe agent `desk-shot-probe` (`spikes/c4/probe-agent.sh`, `--outlive-parent`), runs `gh44-desk.demo:on` and `gh44-desk.scene:<scene>`, and shoots only if `herdr-app status` reports the probe as the window's `agent`; otherwise it exits with no shot. `layout.switch` puts the agent block back on the focused pane's agent, so the script focuses the probe again right after the switch. Between shots the window parks on `desk-shot-blank` (no blocks). `--stop` also ends the probe. A scene ending in `-light` (or `--appearance light`) sets the scratch window's appearance. Incident: the first `frame` run, before this fix, showed a real agent (t12g) on the scratch window's stage for about 4 s; the shot was deleted. t12g still reported `done` afterwards (`hc ls`), so its attention was not cleared.
24. **Command values ride after a colon (Q1; every slice that adds a command).** `gh44-desk.<name>:<value>` (keys.json shorthand) reaches `nextCommand()` as `"<name>:<value>"`; `commands.js parseCommand` splits it, and `tab1`…`tab9`, `view1`…`view9` fold into `tab` and `view` with the number as value. Scenes are `gh44-desk.scene:<name>`, registered in `parts/scenes.js`.
25. **`store.js` is pure; parts read and write through `io/shared.js` (Q6).** `readStore(name)` applies the default, `writeStore({name, value})` writes only on a real change. The right island stores `"closed"`, not null, so a null read still means "use the default".
26. **lib/ layout (Q2).** `guards.js` and `time.js` from gh44-omnia's root go to `lib/omnia/`; `lib/spaces/stores.js` (machineNames' import) is copied from its true master `gh44-agents/stores.js`. `lib/agents/crewIcon.js` keeps gh44-agents' icon paths, so astronaut icons (6.2) need gh44-agents installed or a Desk-side wrapper. Every mod folder carries an empty `.gh44-omnia` marker (setup.sh copies every mod and tests check for it), gh44-desk included.
27. **`desk-try.sh` is verified headless (§5).** `tests/desk-try.test.js` runs it against a temp app home with a stub `herdr-app`: link, layout copy, keys merge with one backup, switch, demo, a foreign link left alone, and `--remove` restoring keys, files and layout. It was not run against the person's window tonight (screen locked; the person's window is never switched by a slice). `HERDR_APP_HOME` points it at another home; `DESK_TRY_BIN` overrides `~/.local/bin`. shellcheck is not installed on this machine: scripts got `bash -n` only.

From slice 1.2 (live model, demo world, first path):

28. **Keyboard focus on the stage: agent.focus, plus pane.focus by pane for paned agents (Q4, C4; slices 3.1, 7.2).** `io/stage.js` runs `agent.focus {terminal}` and, when the agent owns a pane, `pane.focus {pane}` (C4: the agent block mirrors the focused pane's agent, so the keyboard goes there). `pane.focus {terminal}` does not reach an `{agent:"focused"}` block: on a paneless probe it answers `{"error":"no such pane"}`, as AGENTS.md says it prefers layout *terminal* blocks. So typing into a paneless sub-agent after a sidebar click is untested and may need a click on the stage first. Morning check, on an unlocked screen: click a paneless child's row, type, see it reach that child. If it does not, slice 3.1's conductor takes the Q4 fallback: the stage block becomes `{terminal:"tN"}` (written with `layout.set`, about 30 ms, change 12) and `pane.focus {terminal}` gives it the keyboard.
29. **`model/world.js` is the one model input (§3.3; every part).** `getDeskWorld({terminals, agents, spaces, panes, spaceColors, quiet, now})` returns `{spaces, members, now}`; a member carries `id, name, n, label, lead, root, space, branch, pane, isPinned, state, reason, msg, since, labels`. Agents are terminals with a `report`, `program.agent` or `revive.agent` label; plain terminals stay out (slices 2.1 and 3.6 read them from the same input). A paneless child's space is its `herdr.space` label, else its lead's, else its root's; members with no known space are listed last under "Other spaces". Space hues come from `shared("space.colors")` (Herdr names and gh44-spaces hex mapped to Desk hue names), else in turn.
30. **Demo mode never reaches Herdr, and check renders the demo world (Q18, §4).** `model/demo.js` builds the comp's world in Herdr's shapes from `model/demoData.js`, which `tools/desk-port-demo.mjs` copies from `comps/shared/data.js` and `comps/b/desk-data.js` (re-run it when the comp changes). Demo addresses are the comp's ids (t41…), which can match real terminals, so `io/stage.js` never calls `agent.focus` in demo mode and the quiet tracker skips it. `io/live.js isDemo()` is true under `checking()`, so `herdr-app check` runs every builder on the comp's world.
31. **Additions to the shared files (rule 5, appended only).** `store.js` gets `quiet` (`omnia.desk.quiet`, the sorted quiet addresses, written only on change). `commands.js` gets `stage` (`gh44-desk.stage:<address>`, owned by the tab row): puts an agent on the stage, the same path as a row click; render checks and scripts can use it.
32. **Pieces landed early for later slices.** `model/tabs.js` has `openTeam` (insert after the active tab, open twice shows the same tab), `getActiveTab`, `getStageMember` and `getTeamTabId`; slice 1.3 adds close, reorder and tab info to the same file and test. `model/urgent.js` `getUrgentState({members, isOpen, unseen})` is built and tested; slice 2.1 reuses it and 2.2 passes the unseen set. The quiet tracker (`io/quiet.js`) runs in the tab row's `init`.
33. **Blocked from `omnia.report` only after a finished turn (Q9).** The label stays after the child works again, so `model/states.js` reads `omnia.report=blocked` only while hc says `done` or `idle`; it shows red with the reason tag "Question". `omnia-alert` sets the label only for a child with an hc parent, before its send, and never fails on it.
34. **Stage head without a tab (live).** With no Desk tab yet (slice 1.3 adds the empty desk), the head names `focused().agent`, the agent the stage block shows; in demo mode it shows only the active tab's member.
35. **Incident while testing focus.** A manual `layout.switch gh44-desk` in the scratch window (to test `pane.focus`) showed the real agent t12g on the stage for under a second before `agent.focus` moved it to the probe, as change 23 describes. No shot was taken. Later checks used only `tools/desk-shot.sh`, which focuses the probe right after the switch.

From slice 1.3 (tabs, tab row, right island shell, status bar, toasts):

36. **The empty desk swaps nodes until the conductor lands (§3.2; slices 1.3, 3.1).** The layout gets a hidden block `empty` (part `tiles`, props `empty: true`) at the end of `#canvas`. `io/canvas.js syncCanvas({hasTab})` hides `stage-isl` and `tiles` and shows `empty` when no tab is open, and the reverse. It reads `layout()` first and sends nothing when the layout already matches, since show and hide are saved clicks (`layouts/.state`). Every path that changes tabs calls it at once (`io/stage.js putOnStage` before its `agent.focus`, a close that leaves no tab, scenes); the tab row also follows the store as a fallback. Slice 3.1's conductor replaces this when it writes the canvas with `layout.set`: its "No tab" shape must keep the rule of change 37.
37. **While the stage island is hidden, `agent.focus` does not stick (Q4, C4; 1.3, 3.1).** The window then reports a fallback agent (`herdr-app status` showed t97, a real agent, while the probe was focused), and a re-shown agent block may draw that fallback. So Desk shows the stage island before any `agent.focus`, and in demo mode (no `agent.focus`) it focuses again the address `focused().agent` reported when the empty desk hid the stage (`omnia.desk.stageAgent`, a real address the window itself showed, never a demo id). `tools/desk-shot.sh` accepts a non-probe agent only when `layouts/.state/gh44-desk.json` marks `stage-isl` hidden, so no agent block is drawn. **Incident:** the first `toast-undo` run refused its shot ("the stage shows t97, not the probe"): the previous `empty-desk` run had left the stage hidden. The stage was hidden throughout, no shot was taken, and t97 still reported `done` afterwards (`hc ls`), so it was not drawn and its attention was not cleared. The scratch home `~/.config/herdr-app-desk-shot-13` (this slice's own, so parallel slices do not collide) had its window closed and its `.state` cleared before the next runs.
38. **A floating block's panel is Herdr's (Q27, change 22; 1.3).** Herdr draws the frame of a floating mod (theme background, border, corners, shadow, 5px above and below), so the toast draws only its row, 24px (the Undo button's height): the toast is about 36px tall instead of the comp's 28, and only its content fades and rises 6px (A6), not the panel. The panel appears and goes at once with the content's first and last frame.
39. **A timer started from render's `cx` never fires (A5, A6, A9; 1.3 and every part that animates from render).** `cx.timer.after` called with the `Context` that `render` receives did nothing (toast flip traced through `shared()`). `main.js` keeps `init`'s `AsyncContext` as `view.asyncCx` (gpui-kit: "a context that may be held across an await"); parts that start an enter flip, an expiry or a layout sync while rendering use it, and keep the task on the view. Timers started in handlers and tasks keep using their own `cx`. On a locked screen the floating toast part renders only when a shot forces a paint, so its flip lands one frame after that shot: the `toast-undo` evidence was taken with extra `herdr-app shot`s during the wait (change 19).
40. **Smaller choices.** Factory has no icon tab, as in the comp ("Factory stays hidden until it ships"); the right island still knows `factory`. Tabs are pruned on read (`model/tabs.js getLiveTabs`: a tab whose root closed or joined another team drops out, its neighbour shows) and written only when the person acts, so a world still loading never closes tabs. Demo and live share `omnia.desk.tabs`: acting in one drops the other's tabs. Overview and Changes badges read the demo world's tasks and changes in demo mode; live they stay off until slices 5.1 and 5.3 give `getRightBadges` its input. The right island's content fades in on each opening, counted in `omnia.desk.rightOpened` because a hidden copy may not render. Toast Undo is a JSON action (`{kind: "restoreTab", tab, index}`) run by `io/undo.js`; later slices append kinds there. ⌘Z runs the Undo of the toast still showing, as today's ⌘Z does.

From slice 5.1 (task doc and `omnia-task`):

41. **The task doc's stored shape (03 §2.2; slices 5.2, 5.3).** `model/taskDoc.js` writes `{id, title, objective, space, lead, steps: [{title, state, owner, at?}], decisions: [{q, state: "open"|"answered", answer?, from?, by?, at}], blockers: [{what, from, at}], next, activity: [{at, who, what, step, state}], updated, updatedBy}`. Times are ISO strings (UTC): Overview formats "Dec 17", "9 min ago" and a blocker's "since" from them, unlike the demo's preformatted `updated`/`ago`. Owners are addresses or `"you"`. `at` sits on done steps only. Activity holds step state changes only (newest 50, `what` like "finished: Audit the current system"); child reports come from transcripts (Q20). Read any doc through `readTaskDoc`, which fills missing lists. Desk-side writes (5.2: add a step, answer a decision) use `updateTaskDoc({rpc, name, op, at, actor: "you", pause})` with `io/hc.js rpc` and a `cx.timer` pause.
42. **`omnia-task` details (5.1).** Task id `<lead address>-<ms in base36>` (`t41-mbx8k2z1`), the lead labelled `omnia.task=<id>` after the first `doc.set`. A child resolves its lead's task (`omnia.lead`, else hc parent). `--owner` takes a child's number under the lead (resolved from `terminal.list` labels `omnia.n`), an address, `me`, `you` or `none`. Labels and facts go through `hc connect` (`terminal.get`, `terminal.label`, `terminal.list`), not `hc get`. A retry after a conflict waits a random 0 to 40 ms × attempt: without it, one of five simultaneous writers ran out of its 3 retries on real hc; with it, six landed. Verified on real hc with a throwaway doc `omnia.task.probe-5-1` (deleted after, value null). The `omnia-work --lead` path does not create a task: a lead runs `omnia-task init` itself, as the brief line asks.

From slice 2.1 (sections sidebar):

43. **The sidebar is a flat row model (03 §4.5; slices 2.2 to 2.11).** `model/sidebar.js getSectionsTree` returns rows with kind (`section`, `machine`, `space`, `worktree`, `group`, `stateGroup`, `agent`, `terminal`, `closed`, `empty`), depth (one 18px indent per level), fold key, tail, chip, count and menu key; `parts/sidebar.js` only draws it, and the keyboard tree (2.6) can walk the same list. Tree lines are drawn per child row (the vertical through the row, to its middle on the last child, plus the 8px tick) instead of one line per team. Grandchildren sit at the child level under the root, in tree order.
44. **Live extras are polled by the sidebar and kept on its view, not in `shared()` (slice 2.1).** Ports every 5 s (`io/ports.js`: gh44-running's `hc get` pid, `ps`, `lsof`), git every 30 s (`io/git.js`: `worktree list`, `for-each-ref`, `rev-list HEAD...@{upstream}`; `↓n` is behind the upstream, as gh44-spaces counts it, not a base branch), Recently closed every 15 s (`io/closed.js`: `hc ls --all` plus one `hc get` per finished terminal, `lib/agents/closed.js`). Only the sidebar reads them, so they live in `view.side`. Demo mode reads `model/demo.js getDemoSidebar` (the comp's ports, worktrees, closed rows and not-seen set `t42 t46 t62`). That set also feeds the urgent rule's "done until opened" in demo; live passes no unseen set until 2.2 tracks `omnia.desk.seen`.
45. **Plain terminals (Terminals · By space).** Pane terminals come from `lib/running getTerminalRows` (pane name, telling title, folder); paneless ones (`hc run --bg`) from `terminals()` with their `herdr.space` label; no known space puts them under "Other spaces". A terminal row click is a no-op until 3.6. The empty hint drops the code look of `hc run --bg` (no inline text spans).
46. **Recently closed and Reopen.** The group shows only when something closed (brief), one row per close (a lead counts once). A click shows the comp's toast "Reopening <name> with claude --resume in its space." and, live, reopens the agent and its team (`getReopenPlan` scope all) in its own space and tab; a failure toasts "Could not reopen <name>: <reason>".
47. **A space with no team opens New work through a command.** Its click writes `omnia.desk.nw.space` and calls `run("gh44-desk.new")` (owner tabrow, a no-op until 6.1). Whether `run()` delivers a mod command is untested; slice 6.1 should check it and, if not, open the dialog directly from `parts/sidebar.js openSpace`.
48. **Sidebar head and row actions (2.3, 2.4, 2.5).** `parts/sidehead.js` draws the Sections or Merged switch (it writes `omnia.desk.side`; Merged draws in 2.3) and the collapse button (wired in 2.4). `⋯` on rows, spaces and space groups fades in on hover with its own hover tracker (`view.side.moreHot`), so pointing at it keeps the row lit and its tail hidden; a group head's state steps 22px left. The menus arrive in 2.5.
49. **Real data not seen tonight.** Render scenes show only the demo world (rule). Morning check on an unlocked screen: `./desk-try.sh --switch`, then the sidebar lists the real spaces (Spaces open), teams, terminals with port chips, worktrees with `↓n`, and Recently closed; a closed row reopens.

From slice 3.1 (conductor, Stage layout, tiles):

50. **The conductor is `io/canvas.js syncCanvas()` plus a follower in the tab row (§3.2; 3.2, 3.6, 4.1, 5.4, 7.1).** `model/deskLayout.js getCanvasTree({tab, team, isRightOpen, appearance, stageBody})` builds `#canvas`; `syncCanvas()` reads `layout()`, compares `getShapeKey` of the wanted tree with the key of the tree read back (ids, types, `hidden`, block px sizes, content, border color; not the stage body's active child, weights or fields Herdr adds), and on a difference sends one `layout.set` of `layout()` with only `#canvas` replaced and `right.hidden` set from the store. Otherwise it only `layout.select`s the stage body (`getStageBodyChild`: the tab's diff, else the member's clean mode, else term). The same key within 1 s is not resent (layout() may lag). `parts/conductor.js followStore` runs in every tab-row render and syncs one tick later when the wish changed; `toggleRight`, `setActiveLayout`, `putOnStage` and scenes call `syncCanvas()` at once. Callers' old `{hasTab}` argument is ignored. Every shape keeps `stage-isl`, `tiles` and `empty` in the tree and varies `hidden` (change 37 holds: the no-tab shape hides the stage island, it never drops it). Herdr reads `hidden: false` back as absent, which the key treats alike. Verified in the scratch window: a stage command (the tile click's path) wrote no layout; ⌘⇧O closing the island rewrote the canvas as a row with a 280px tiles block.
51. **The stage island's line is the comp's exact focus line (change 20 refined; 3.2).** The conductor writes the border as `tokens.color.focusLine` hex for the current appearance (`getAppearance(settings())`), and the appearance is part of the shape key, so a theme switch rewrites it. `focus.border` stays the theme's `ansi5` for keyboard focus. 3.2's grid islands can do the same (focused member: focusLine, others: islandBorder).
52. **Tiles block sizes and gaps (Q28).** Strip: block 120px (8px gap the part draws above + 112px tiles); column: block 280px (8px gap the part draws on the left + 272px), the canvas a `row`. Slice 3.4's linked lines need 12px more (comp `margin-left: s5` / `margin-top: s5`): add it to the block size there and put `linked` in the tree so the key changes. One member alone has no tiles (block hidden), Focus hides it too. Grid draws as Stage until 3.2 adds its tree.
53. **GPUI facts met here.** gpui-base `h_flex()` centers its children on the cross axis: tiles need `h_full()` (strip) or `w_full()` (column) to fill. `line_height(n)` with a bare number is a multiple of the text size (1.55 as in the comp), not px. A `justify_end` flex column that overflows is not clipped at its start by `overflow_hidden`: tile lines hang from the bottom of a clipping box with an absolute `bottom(0)` column. Root `on_size_change` gives window points; the stage head divides by `settings().zoom` for the comp's 560px narrow rule (no place line, icon-only mode switch).
54. **Tile lines (03 §4.4).** Live: `io/tails.js` reads `terminal.read` (`lines: 10`) in one `hc connect` for tile members that are new, working or changed state, at once and every 2 s while the tiles block shows (`model/tiles.js getTailReads`). `getTailLines` keeps the conversation above Claude Code's input box (two `─` rules within 6 lines) or above the rule over a permission or question dialog, drops blank lines, hc's `[hc]` note and the prompt bar `▏`, and marks the last spinner line (`● ✻ ✢ ✳ ✶ ✽ · *` + verb + `…`) of a working member as the working line. Demo: `getSessionLines` ports desk.js `lines()`. Notes fall back to "Turn ended" (done, idle), "Working", "Waiting for you" when hc's `report.msg` is empty. Live tails were not seen on screen tonight (render scenes are demo only): morning check, a real team's tiles show its last lines.
55. **Stage head (F56).** Context size: `io/context.js` finds the transcript from the Claude process carrying `HC_TERMINAL_ID` (gh44-pane's script), else `~/.claude/projects/*/<revive.session>.jsonl`, reads its last replies every 10 s and on a member change (`lib/pane/context.js`), shown as "83k ctx"; demo shows the comp's `ctx`. The Terminal / Clean switch already writes `omnia.desk.modes[member]` and `lastMode` and the conductor selects `clean`, which shows the stub until 4.1. `⤢` toggles Focus and back to the previous layout (desk.js data-maximize); 3.2 owns the rest of Focus and Grid.
56. **`tools/desk-shot.sh` reads `hidden` from the layout too.** With `layout.set` the stage island's hidden state lands in `layouts/gh44-desk.json`, not only in `layouts/.state`, so the probe check looks in both. Slice 3.1 shot in its own scratch home `~/.config/herdr-app-desk-shot-31`.

From slice 6.1 (New work):

57. **New work follows the comp, not the brief, where they differ (03 §4.17, §4.8; 6.1).** Round 3 removed the dialog's subtitle and hint row, so the dialog has the title, the field, the sentence and the footer, as `desk.js renderNewWork` draws it. Textarea has no placeholder color (it paints the placeholder in the text color), so `parts/newWork.js` draws the placeholder itself in fg-subtle while the field is empty. The dialog is an overlay of `kind: "dialog", frame: "none"`, 760 × 664: Herdr centers it, so the panel at its top sits where the comp's `margin-top: 14vh` puts it in a 922px window, and the room below holds the / @ list and the select menus (gpui-base `Popup`, anchored to each select). Herdr still dims the window. The panel pops in (A5); it closes at once, as a native dialog does.
58. **Where the CLIs do not reach, Start uses Herdr's commands (Q25, rule 8; 6.1).** `omnia-work` and `omnia-child` take `--label k=v` (repeatable) and Desk tags `omnia.start=<nonce>` and `omnia.name=<the prompt's first words>` (`lib getQuickName`; team.js reads `omnia.name` first, so the tab is named at once; Haiku's name replaces the label later, unless Settings › Rename with Haiku is off). Two choices have no CLI: "<branch> (current)" (omnia-work `--no-worktree` would open a second space on the main checkout, not a tab in the picked space) and another machine. Those run `tab.new {space, folder, argv: ["claude"], task}` (the picked space, as gh44-agents does today) or `space.new {machine, …}`, and Desk labels the agent once it finds it as the new agent in that space, or in a new space on that machine. Their toast reads "Started in <space>." or "Started on <machine>." instead of naming a CLI. A child's "+ new worktree" is `omnia-child --worktree <lead's folder> <branch from the prompt>`.
59. **The installed CLIs lack `--label` until a merge (§5; 6.1).** Desk asks each CLI once (`<cli> --help | grep -- "--label <k=v>"` in a login shell). Without it, it starts without labels, finds the agent by the address `omnia-child` prints or the folder `omnia-work` prints (a new terminal whose cwd is that folder), and sets the labels with `hc label` after. Verified on real hc with a scratch repo and two throwaway agents (killed and removed after): the worktree's `omnia-work --no-worktree --label …` and `omnia-child --label …` from that agent put `omnia.start` and `omnia.name` on both terminals; the installed `omnia-work` answers no `--label`.
60. **`run("gh44-desk.<command>")` from a mod reaches the tab row (change 47 answered).** The dialog queues its start in `omnia.desk.nwStart` and runs `gh44-desk.startWork`; the tab row (always shown) runs the queue, each start in its own task, so the start outlives the dialog. The `new-work-started-*` scenes show the command arriving. `new` takes `new:lead:<address>`, `new:space:<id>` or `new:text:<text>` (`commands.js parseNewWorkValue`); parts call `io/newWork.js openNewWork({ lead } | { space } | { text })` directly. Track S wires the sidebar's New work row, the rail's +, the row menu ("New child of …"), the group menu ("New work in <space>…") and search ("Start '…' as new work", ↵ without results) to it in 2.1 to 2.7; 6.1 wired the tab row's +, ⌘⇧N and the command.
61. **Additions to shared files (rule 5).** `store.js`: `nwLead`, `nwOverlay`, `nwStart`, `nwDemo`. `commands.js`: `startWork`, `parseNewWorkValue`. `main.js`: an `async close(cx)` that calls the part's `close` (New work keeps its draft when esc closes it; a replaced dialog does not write over the new one's draft). `io/live.js`: in demo mode, agents started with New work join the demo world (`model/newWork.js withDemoStarts`); demo mode never runs a CLI, and Haiku's stand-in renames the agent after 1.8 s, as the comp does.

From slice 2.2 (By status and not seen):

62. **Not seen counts hc turns (04 ★3; 2.3 to 2.8, 3.3).** `terminals()[].turn` goes up each time an agent leaves `working` (a finish or a reply), so `omnia.desk.seen` keeps `{address: turn}` from when each agent was last on the stage (`model/unseen.js`). An agent Desk has not met yet is recorded at its current turn, so a fresh install shows no dots and a new agent gets its dot after its first turn. The stage member (a team tab's focus, not under a diff) stays seen while it is there; `io/stage.js putOnStage` marks the agent it opens, and `io/seen.js markSeenNow({ids})` is ready for "Mark all seen" (2.5). The demo world keeps its own map in `omnia.desk.seenDemo` (null means the comp's start, `model/demo.js getDemoSeen`: every demo agent at turn 1, `DEMO_UNSEEN` at 0), because demo ids can match real addresses and pruning one map would wipe the other. `getDemoSidebar` no longer returns `unseen`.
63. **The seen sync runs from the sidebar's render (2.4).** `io/seen.js syncSeen({view})` records new agents and the stage member through a timer on `view.asyncCx` (change 39), writing only on a change. It runs where the sidebar renders; slice 2.4 should call it from `parts/rail.js` render too, so a turn that ends on the stage while only the rail shows is not taken for unseen later.
64. **The lens and `⌥n` (2.8).** `omnia.desk.lens` is `spaces` or `status`; `model/sidebar.js getLensAt({n, side, viewIds})` maps `⌥1` By space, `⌥2` By status, `⌥3…` custom views (2.8 passes their ids), and nothing in Merged. The tab row's `view` command calls `io/lens.js setLensAt` (one case appended to `parts/tabrow.js handleCommand`). `getSectionsTree({lens})` draws By status: Pinned, the groups Needs you, Blocked, Done, not seen, Working (quiet included), Idle, Done (`getStatusGroups`, the comp's names and order; Needs you and Blocked oldest wait first via `model/attention.js getAttention`, which ⌘⇧A in 3.3 can reuse), then Recently closed. Status heads are `stateGroup` rows with `tone` (`needs`, `blocked` or null) and `menuKey` `status:<group>` for 2.5's group menu; their fold keys are `st:<group>`.
65. **Additions to shared files (rule 5).** `store.js`: `seenDemo`. `parts/tabrow.js`: the `view` case. `parts/scenes.js`: `sidebar-status`, and `sidebar-sections` now resets `lens` and `seenDemo` so the comp's dots show.

From slice 5.2 (Overview and the Factory placeholder):

66. **One task-doc watcher, in the tab row (Q22, C3; 5.2, 5.3).** `io/task.js startTaskWatch` (started in `parts/tabrow.js init`, always shown) reads the active tab's team doc (`omnia.task` label of the root → `omnia.task.<id>`) with `doc.get`, keeps `{name, version, value}` in `omnia.desk.task`, then long-polls with `io/doc-wait.mjs` (`io/docs.js waitDoc`, `node` from `appHome()/mods/gh44-desk/io/`, 30 s cap) and checks every 500 ms that the shown doc is still the same, so a tab switch reads the new doc at once (an abandoned helper exits on its own cap). A failed long-poll falls back to `doc.get` every 2 s. `io/task.js readTask({root})` gives parts `none | loading | ready`; the tab row's Overview dot now reads it live too. Checked on real hc with a throwaway doc `omnia.task.probe-5-2` (deleted after, value null): the helper woke about 50 ms after a `doc.set`, and a Desk-side decide landed as "Allowed once · you".
67. **Needs you answers record the decision (03 §2.2, 06 change 41).** Allow once or Deny sends the menu key with `hc keys` (`io/answer.js answerMember`), then, when the item is an open doc decision, writes `decide {q, answer: "Allowed once" | "Denied"}` as `you` with `updateTaskDoc` (cx.sleep pause). The toast is the comp's "Sent 1 to 2 · clean-view (hc keys, same terminal)."; a failed key toasts "Could not answer <label>: <reason>". Demo mode sends nothing and only toasts. Members waiting on a Permission or Question that no open decision names are added below the decisions, with a "label · reason · wait" line, computed and never written. Not tried on a real permission prompt tonight (screen locked): morning check, Allow once on a real child's ask reaches its terminal.
68. **Recent activity reads the lead's transcript (Q20).** `io/overview.js` finds `~/.claude/projects/*/<revive.session>.jsonl`, greps lines with `[omnia] child ` (last 300) and turns them into texts with an inline `node -e` script, so large tool results never cross `exec`; `model/overview.js getChildReports` matches `[omnia] child <name> (<address>) done|blocked|needs-permission: <result>` in every shape it arrives in (plain, wrapped in `<hc from=…>`, in a system reminder) once each. Read when a new lead shows and every 15 s while Overview shows. Checked against real transcripts: about 100 ms, reports found. The same path gives the first prompt (first 40 user entries, skipping meta, `<command…>` and "Caveat:" entries), the objective when the team has no plan.
69. **States the comp does not draw.** A team whose lead keeps no doc shows the solo layout with "Objective is the lead's first prompt: the lead keeps no plan yet.", its members waiting on you, and a "Want a plan here?" that names `omnia-task init` and `omnia-task step add`. While the first `doc.get` runs, the island shows the lead's name and "Reading the task doc…". The plan hint is plain text (no inline code look, change 45). In the comp every `.decision` gets a hairline above it (`:first-of-type` never matches inside `.ov`), so Desk draws one above the first entry too. Factory has no icon tab (change 40); the right island's `factory` shows "Factory · later" with the 03 §4.13 text.
70. **Additions to shared files (rule 5).** `store.js`: `task`. `parts/tabrow.js`: `startTaskWatch` in `init`, and `readBadgeInput` reads `readTask`. `parts/scenes.js`: spreads `RIGHT_SCENES` from `parts/rightScenes.js` (`overview`, `overview-blocked`, `overview-solo`, `factory`, each with `-light`). Slice 5.2 shot in its own scratch home `~/.config/herdr-app-desk-shot-52`.

---

From slice 3.2 (Grid and Focus):

71. **A `run` argument may nest at most 16 levels, so Grid is written as a file (C9 fallback; 3.2, 3.4, 5.4, 7.1).** `run("layout.set", {layout})` threw "a host argument may not nest more than 16 levels deep" for Grid: the Desk layout with a Stage or Focus canvas is exactly 16 levels (each object and array one level), Grid's rows make it 18, and a JSON string is not accepted. `io/canvas.js writeLayout` measures the tree (`model/deskLayout.js getNestingDepth`, `HOST_ARG_MAX_DEPTH`) and keeps `layout.set` (about 30 ms) when it fits; otherwise it writes `layouts/<shared("layout")>.json` with `readTextFile` + compare-and-set `writeTextFile` (about 107 ms in C9, terminals and mod copies kept). Verified in the scratch window: Grid lands, Grid → Focus goes back through `layout.set`. Any later canvas that adds a level (3.4's linked lines must not wrap the tiles block in a new container) goes the same way without changes.
72. **Grid's tree (§3.2).** `#canvas` becomes a column (gap 8) of rows `grid-row-<i>` (gap 8, weight 1); each island `grid-<address>` is a column with `radius 8`, the exact focus line for the tab's focus member and the island line for the others (change 51), `focus.border` ansi5, a 40px `grid-<address>-head` block (part `gridhead`, props `member`) and a stack `grid-<address>-body` of `-term` and `-clean` (part `clean`, props `member`). Columns are 2 with the right island open and 3 closed (the comp's `auto-fit minmax(360px, 1fr)` at 1440). One row stretches its islands (auto-fit drops empty tracks); with more rows, the last one is padded with empty `grid-fill-<i>-<k>` rows so its islands keep the column width. `stage-isl`, `tiles` and `empty` stay in the tree, hidden; with a diff the stage island (showing the diff) is the first cell, and no member has the focus line.
73. **Grid moves without a rewrite where it can.** A member's Terminal / Clean is a `layout.select` on its island's stack (`getStackSelections`, also part of the follower's wish key). A focus change in Grid moves the focus line, so it is a rewrite (a file write). When the stage island shows again (Grid or the empty desk → Stage or Focus), the conductor puts the tab's stage member back with `agent.focus` (+ `pane.focus` by pane) live, or the saved real address in demo mode (change 37).
74. **Demo Grid islands draw the comp's session, not a terminal (change 30).** Demo ids can match real terminals, so in demo mode the island's `-term` block is part `term` (`parts/term.js`, `model/term.js getTermEntries`): the comp's `renderTerminal` look in mono 13px, a short session from the top, a long one hanging from the bottom. Live islands are `{terminal: "<address>"}`.
75. **Grid head and ⤢.** `parts/gridhead.js` reuses the stage head (`memberHead` in `parts/stagehead.js`: glyph, label, Lead mark, place line and labels hidden under 560px, Terminal / Clean, ⤢). A click on a grid head gives that member the tab's focus and, live, `pane.focus {terminal}` (gpui-kit: it prefers a visible layout terminal block; untested on a locked screen). ⤢ on a grid island puts that member in focus and switches to Focus (the comp's handler ignores the island's id; Desk uses it). New tabs open in Settings › Layout for new tabs (`omnia.desk.settings.layout`). Morning check, unlocked: ⌘⇧L cycles Stage, Grid, Focus on a real team with its terminals live in every island, and typing after a grid head click reaches that member. Slice 3.2 shot in `~/.config/herdr-app-desk-shot-32`.

From slice 2.3 (Merged layout and the switch):

76. **Merged is a second row model over the same rows (round 3 item 3; 2.4 to 2.11).** `model/sidebar.js getMergedTree` returns the same row kinds as Sections, with no `section` or `machine` rows: Pinned (no space chips, desk.js `pinnedGroup` with `space: !merged()`), one `group` per window space (count, urgent state, tile, `space:<id>` menu, fold key `sp:<id>`), its teams, then its terminals, "No agents yet." (depth 1) when it has neither, Other spaces last when anything has no known space, then Recently closed. `getSidebarTree({side, …})` picks the tree; `SIDE` and `isMerged(side)` are the flag later slices use to hide the view menu, ⌥n (already in `getLensAt`), Move to section, Save as view and quick views. `parts/sidebar.js` draws a section-less list as plain groups and starts the tree 12px down (desk.css `.side:not(.sections) .tree`).
77. **The switch keeps its choice in `omnia.desk.side` (shared store, so it holds across reloads and restarts).** `ui/kit.js seg` takes `groupLabel` and per-option `ariaLabel` (role, accessibility label, selected state), so the icon-only switch announces "Sidebar layout", "Sections" and "Merged" as the comp's aria labels do. Switching does not animate in the comp either. The comp folds `sp:mods` by default; Desk's store default does not (a demo id), only the `sidebar-merged` scene does. Slice 2.3 shot `sidebar-merged`, `sidebar-merged-light` and `sidebar-sections` in `~/.config/herdr-app-desk-shot-23`: row for row as the comp in Merged (`.shots/comp-merged.png`), Sections unchanged.

From slice 5.3 (Changes list):

78. **One changes watcher, in the tab row (03 §2.6; 5.4, 5.5).** `io/changes.js startChangesWatch` (started in `parts/tabrow.js init`, always shown, so the Changes badge counts while the island is closed) reads the active tab's team every 3 s while Changes shows, every 15 s otherwise, and at once when another team shows. Per distinct member folder (Claude's `foreground.cwd` from `terminals()`, else the terminal's `cwd`) one bash script prints the worktree root, `status --porcelain=v1 -z`, `diff --numstat HEAD`, the numstat of up to 50 new files, and `log --numstat` since the base (merge-base with `origin/HEAD`, else `main` or `master`; on the default branch itself, `@{upstream}`), read-only like gh44-omnia's review (`--no-optional-locks`, no fsmonitor, no index refresh). About 150 ms on this worktree. It keeps `{root, read}` in `omnia.desk.changes`; parts build the groups with `model/changes.js getChangeGroups` from the members' live states, so a finished turn turns In progress into Ready for review without a new read. Agents on another machine are skipped.
79. **Attribution (brief: by transcript Edit and Write calls).** Each member's transcript is found as `io/context.js` does (the Claude process carrying `HC_TERMINAL_ID`, else `revive.session`) and read from the last byte offset (`grep -oE EDIT_CALL`, lib/review/agent.js): about 110 ms for a 2 MB transcript the first time, 4 ms after. Edits across a `/clear` are kept (union per terminal). A file several members edited goes to the last in team order (a child, not its lead). **Change from the brief:** a changed file no transcript names (a Bash `sed`, a generator, a person) goes to the worktree's first member in team order, so every change of the team's worktree shows; with none of this, files written through Bash would vanish from Changes. A member whose edited files are all committed shows Committed with the newest commit that touched them and the summed counts. Checked against this worktree and this session's own transcript: its Write and Edit calls were found, files written with a Python script were not (they fall to the first member, as above).
80. **Ask for a PR queues mid-turn (getSendStep).** `sendToAgent` sends `/gh44-create-pr` with `hc send` when the agent is done or idle (toast "Sent /gh44-create-pr to <label>."), else queues it in `omnia.desk.sendQueue` ("Queued … for <label>: it goes when <label> finishes its turn."); the watcher sends queued texts when the agent's turn ends, and drops them with a toast when it closed. Demo mode only toasts. Slices 4.2 and 5.5 can reuse `sendToAgent` for clean input and Submit review. Not tried on a real agent tonight (screen locked; a real send would type into Gentrit's agent): morning check, Ask for a PR on a real ready child reaches its terminal.
81. **Smaller choices.** Round 3 removed the brief's "Select a file to open its diff on the desk." line (03 §4.17), so the summary is the comp's count only. A file click writes `tab.diff = {path, author, worktree}` (`model/changes.js setTabDiff`) and selects the stage body's `diff`; slice 5.4 draws it, reads `worktree` for git, and owns closing it (until then the stub shows and only another tab clears it). The comp's rtl ellipsis (a long folder loses its start) is `fitPath` over the island width from `on_size_change` / zoom, Lilex at 0.6 em with 2 characters of slack. The author's name underlines on hover in its text color (GPUI has no underline color). `getGroupViews` takes `pending` per author (`{path}` lists) for 5.5's "n pending" and per-file note counts; 5.5 passes `omnia.desk.review`. Hovering a group sets `omnia.desk.hl`. Additions to shared files (rule 5): `store.js` `changes`, `sendQueue`; `parts/tabrow.js` `startChangesWatch` in `init` and `readBadgeInput` reads `readChangeGroups` (the demo special case moved into `io/changes.js`). Scenes `changes`, `changes-light`, `changes-empty` in `parts/rightScenes.js`, shot in `~/.config/herdr-app-desk-shot-53`: group for group as desk.js `changesHTML` draws Omnia redesign.

From slice 3.3 (team navigation):

82. **Navigation is `io/nav.js` over `model/nav.js`, run by the tab row (05 slice 3.3).** `memberPrev|memberNext|rowPrev|rowNext|attention` (keys from 1.1: ⌥←→↑↓ in `mod:gh44-desk`, so a focused terminal keeps them, Q19; ⌘⇧A in `layout:gh44-desk`) call `stepMember`, `stepRow` and `jumpAttention`. One wrap rule for all three (`getStepId`): from an id the list does not hold, forward lands on the first and back on the last (desk.js lands back on the one before last, an off-by-one). ⌥↑↓ walk the agent rows of `getSidebarTree` with the sidebar's own inputs (side, lens, folds, unseen, tab), each agent once (Pinned counts first); ports, git and closed rows hold no agents, so the tab row needs none of the sidebar's polled extras. **For track S:** search filters (2.7) and custom views (2.8) must narrow rows inside `getSidebarTree` (or its input), or `io/nav.js stepRow` must pass the same filter, else ⌥↑↓ steps through hidden rows; the comp skips ⌥↑↓ while the tree has focus (2.6 owns that: the tree's key handler must take them first); the comp scrolls the reached row into view, which 2.6 can add with its scroll handle. ⌘⇧A uses `getAttention` (oldest wait first) and toasts "Nothing waits on you." when nothing waits.
83. **`focusMember` (desk.js focusMember) for tiles and owners.** A tile click now goes through `io/nav.js focusMember`: a member of another team opens its team (`openAgent`, which also clears a diff on that tab, as desk.js openAgent does; `putOnStage` alone keeps it), the stage member again gets the keyboard, any other member moves onto the stage and clears the tab's diff (Grid through `focusGridMember`, else `putOnStage`). Slices 5.2 to 5.4 can use it for the comp's `[data-owner]` clicks. Refocus: in clean mode it writes `omnia.desk.focusInput = {id, at}` (new store key, rule 5) and **slice 4.2's clean input focuses itself when that changes**; in terminal mode it runs `agent.focus` (+ `pane.focus` by pane), in Grid `pane.focus {terminal}`; demo mode sends nothing. Checked in the scratch window `~/.config/herdr-app-desk-shot-33` on the demo world from `stage-strip`: ⌥→ put 1 · audit on the stage, ⌥← wrapped to 4 · directions, ⌘⇧A twice opened State tokens' tab on 2 · herdr-theme then 2 · clean-view, ⌥↓ twice reached 2 · clean-view. Morning check, unlocked: the keys from a focused terminal (Q19) and from the sidebar, and typing after a refocus reaches the stage member.

## Slice 0.2 · Data spikes (C3, C5, C6, C10)

Probes and evidence: [spikes/data/](spikes/data/) (README there). Run on 2026-12-20 against hc 0.1.23, Claude Code 2.1.353, on the live window (layout `gh44-omnia`), with a probe mod opened as an overlay for about 20 s per run and then removed.

### C10 status detail · pass

- **Tried:** `terminal.list` and `terminal.get` through `hc connect` on (a) two real Claude Code agents (Haiku, `--permission-mode default`): one at a Bash permission prompt, one at an `AskUserQuestion` menu; (b) a fake agent (`fake-agent.sh`) driven through every hc state, `error` included. Claude Code did not reach `error` on its own in the spike; the fake agent shows how hc carries it.
- **Result:** `status.kind` and `status.msg` are present for blocked agents. Claude Code's own words:
  - permission: `{"app":"claude-code","state":"blocked","kind":"permission","msg":"approve Bash: touch /…/c10-perm-$RANDOM.txt"}`
  - question: `{"app":"claude-code","state":"blocked","kind":"question","msg":"answer: Which color do you prefer? (Red · Blue)"}`
  - working: `{"app":"claude-code","state":"working","msg":"Running cd /private/tmp/…"}` (msg follows the current action; `msg` is absent when Claude Code says nothing)
  - done and idle: `{"app":"claude-code","state":"done"}`
  - error (fake agent): `{"app":"probe","state":"error","msg":"API Error: 500"}`
- **Other facts:** `status_ms` changes only when the state word changes, not on a new msg. `turn` goes up each time the state leaves `working`. There is no output or activity timestamp. `records` holds extra reports by id (unused by Claude Code). `hc send` from inside an agent terminal wraps the text as `<hc from="t13c slice-0-2">…</hc>` when the target reports a status; slice 4.2 should check what a mod's `exec` sends (no `HC_TERMINAL_ID` there).
- **Evidence:** `evidence/c10-terminal-get.jsonl`, `evidence/c10-screen-permission.txt`, `evidence/c10-screen-question.txt`.
- **Choice:** primary. Read `terminals()[].report` in the mod (change 1). The screen-parsing fallback is not needed; the screens are kept as evidence in case slice 4.2 wants the option list (the msg has the options too: `(Red · Blue)`).
- **API:**

  ```js
  // in a mod: no I/O, re-renders on change
  const t = terminals().find((x) => x.address === address);
  t.status;      // "idle" | "working" | "done" | "blocked" | "error" (hc's word)
  t.report;      // { app, state, kind?: "permission" | "question" | "auth", msg?, progress?, title? } | null
  t.status_ms;   // epoch ms of the last state-word change, or null
  t.turn; t.labels; t.parent; t.name; t.state;  // state: "live" | "finished"
  ```

  hc side (for `omnia-task` and node tools):

  ```
  → {"jsonrpc":"2.0","id":1,"method":"terminal.list","params":{"all":false}}
  ← {"id":1,"jsonrpc":"2.0","result":{"hidden_finished":24,"machines":[],"terminals":[{"address":"t13g","name":"desk-c10-perm","state":"live","parent":"t13c","status":{"app":"claude-code","kind":"permission","msg":"approve Bash: …","state":"blocked"},"status_ms":1797732520397,"turn":1,"reported":true,"labels":{…},"foreground":{…},"cwd":"…", …}]}}
  ```

- **OSC 7501, for the demo world and tests:** `ESC ] 7501 ; app=<a>:state=<s>:kind=<k>:msg=<base64>:progress=<0-100> BEL`. Fields are `:`-separated `key=value`; `msg` and `title` are base64; `id=<x>` makes a sub-record. A malformed report is dropped whole. hc drops the status when the reporting process exits.

### C3 changes · pass (a and b)

**(a) Re-renders carry status changes within 1 s: yes, through `terminals()`.**

- **Tried:** the probe mod logged `Date.now()` on each render where a watched terminal's `status`, `report` or `omnia.report` label changed; a driver wrote states to the fake agent and recorded its own time.
- **Result** (driver write → mod render with the change):

  | Change | Run 1 | Run 2 |
  |---|---|---|
  | idle → working with msg | 29 ms | 161 ms |
  | msg only (working → working) | 32 ms | 130 ms |
  | working → blocked, permission | 51 ms | 133 ms |
  | blocked permission → question | 86 ms | |
  | → error | 136 ms | |
  | → done | 166 ms | |
  | label `omnia.report=done` | | 121 ms |
  | real Claude Code question answered (`hc keys 1`) → working | | 103 ms |

- `agents()` returned nothing for all three watched terminals: they were sub-agents without a pane (change 2).
- **Evidence:** `evidence/c3-probe-log.json` (run 2), `evidence/c3-drive-times*.txt`.

**(b) Doc change detection: the long-poll works; the poll is just over 30 ms inside a mod.**

| Measure | Result |
|---|---|
| `doc.get` through `hc connect`, from a shell | 16.5 ms median (20 runs); three requests in one connection: 16.7 ms |
| `doc.get` through `exec("sh", ["-c", 'printf "%s\n" "$1" \| hc connect', "sh", req])` inside the mod | 28 ms median (5 runs) |
| `exec("true")` and `hc(["ls","--json"])` inside the mod | 15 ms each: the floor of any `exec` |
| `exec("true")` while a `doc-wait` `exec` is pending | 16 ms: a pending exec does not block |
| `hc events --json --doc X \| grep -m1 '"doc"'` | Never returned within 10 s: `grep` exits, but `hc events` lives until its next write (heartbeat, 15 s) |
| `node doc-wait.mjs <doc> <since> <timeout>` from a shell | Returns 30 ms after a `doc.set` (median of 5, the set's own `hc connect` included); exit 2 on timeout; returns at once when the doc is already past `since` |
| Same, inside the mod through `exec` | Returned 25 ms after the `doc.set` |

- **Choice:** long-poll with `doc-wait.mjs` as primary; the 2 s poll only while the doc is shown, as fallback. The event carries only `{name, version}`, so follow it with `doc.get`.
- **API:**

  ```
  → {"jsonrpc":"2.0","id":1,"method":"doc.get","params":{"name":"omnia.views"}}
  ← {"id":1,"jsonrpc":"2.0","result":{"value":null,"version":0}}            (never written)
  → {"jsonrpc":"2.0","id":1,"method":"doc.set","params":{"name":"omnia.views","value":{…},"version":0}}
  ← {"id":1,"jsonrpc":"2.0","result":{"version":1}}
  ← {"error":{"code":-32000,"data":{"kind":"conflict","hint":"read doc.get and retry with its version"},"message":"document \"omnia.probe\" is at version 7, not 1"},"id":1,"jsonrpc":"2.0"}
  ← {"error":{"code":-32602,"data":{"kind":"invalid_params"},"message":"bad name \"omnia.*x\": use 1-32 of a-z 0-9 - _ . starting with a letter or digit, not shaped like an id (t7)"},…}
  → {"jsonrpc":"2.0","id":1,"method":"events.subscribe","params":{"docs":["omnia.views"]}}
  ← {"id":1,"jsonrpc":"2.0","result":{"channel":null,"seq":12247,"terminals":[]}}
  ← {"jsonrpc":"2.0","method":"event","params":{"data":{"name":"omnia.views","version":2},"seq":12249,"type":"doc"}}
  ```

  - `hc connect` needs no `hello`: write one JSON request per line, close stdin, read one response per line (match by `id`). In a mod: `exec("sh", ["-c", 'printf "%s\n" "$1" | hc connect', "sh", lines])`, with `lines` the requests joined by `\n`.
  - After `events.subscribe`, a plain connection carries only notifications: other calls need their own connection (`doc-wait.mjs` does this for its `since` check).
  - `null` as `value` deletes a doc and keeps its version. Docs are at most 1 MiB.
  - Watch loop in `io/docs.js`: `doc.get` → render → `exec("node", [modDir + "/io/doc-wait.mjs", name, String(version), "120000"], { timeout: 125000 })` → on exit 0 `doc.get` again; on exit 2 loop; never under `checking()`. Keep the timeout short so a closed view leaves no waiter for long.
  - Terminal events have the same shape: `{"type":"status","terminal":"t13f","data":{"status":{…},"status_ms":…,"reported":true,"records":{}}}`, `{"type":"turn","data":{"state":"blocked","turn":5}}`, `{"type":"labels","data":{"labels":{…}}}`. The mod does not need them (C3a).

### C5 needs_you key · fail (fallback: `model/tokens.js`, the plan's default)

- **Tried:** the probe mod read `theme()` in the live window (theme gh44-dark) and `themes()` with a linked test theme `desk-probe-c5` (gh44-dark plus `colors.needs_you: "#ff00aa"`).
- **Result:** `theme()` has no `needs_you`. Its keys: `accent accent_foreground background blocked border canvas chrome cursor dim done foreground hover idle input muted popover raised ring selected selection solid solid_foreground surface terminal_foreground unknown working` plus `ansi0..15`. `themes()` passes the extra key through (`needs_you: "#ff00aa"` for the test theme), so a theme that defines it might expose it through `theme()` too. The live theme was not switched to check that: settings hold no theme name, so a switch back could not be guaranteed while other slices use the window.
- **Choice:** fallback, as Q5 already decided: Desk state colors from `model/tokens.js`, following `settings().appearance`. Nothing reads `theme().needs_you`.

### C6 transcript tail · pass

- **Tried:** the largest transcripts (53.0 MB and 45.5 MB, `~/.claude/projects/**`), 7 runs each through `execFileSync`. The page cache was warm (no `purge` without sudo); a cold first read can be slower.
- **Result:**

  | Read | 53.0 MB file | 45.5 MB file |
  |---|---|---|
  | Last 256 KB, `tail -c +<offset>` | 7.2 ms | 9.0 ms |
  | 4 KB increment, `tail -c +<offset> \| head -c 4096` | 3.9 ms | 3.8 ms |
  | 4 KB increment, `dd bs=4096 skip=… count=1` | 1.1 ms | 1.1 ms |
  | Today's `READ_TRANSCRIPT` from 256 KB before the end | 22.3 ms | 15.7 ms |
  | Today's `READ_TRANSCRIPT`, 4 KB increment | 8.0 ms | 8.3 ms |
  | Today's `READ_TRANSCRIPT` from offset 0 | 2358 ms (1.8 MB out) | 2245 ms (2.0 MB out) |

  Add the 15 ms `exec` floor inside a mod: a 256 KB tail is about 25 to 40 ms, an increment about 20 ms. Both are under 50 ms.
- **Choice:** primary, with one rule (change 5): open at `max(0, size - 262144)`, drop the first partial line, then read increments from the last byte offset. `exec("tail", ["-c", "+" + (offset + 1), file])` as the plan says; `readTextFile` is not used (1 MiB cap, no offset). The cache under `hub/desk/` is not needed.

### C10 quiet state (Q26)

- **Tried:** `hc read <t> --lines 3` and a batch of `terminal.read` requests in one `hc connect`.
- **Result:** one `hc read`: 6.3 ms from a shell. Eight `terminal.read` (`lines: 3`) in one `hc connect`: 20.5 ms, 15 KB out. A full-screen app answers `how: "stitched"`; a working or blocked one answers `how: "screen"` with `why: "working"`.
- **Choice:** change 6. One batched read for all working agents every 30 s, hash each `text`, quiet after 10 minutes without a change of hash or `report.msg`.

  ```
  → {"jsonrpc":"2.0","id":3,"method":"terminal.read","params":{"terminal":"t13h","lines":3}}
  ← {"id":3,"jsonrpc":"2.0","result":{"complete":true,"how":"screen","why":"blocked","text":"…"}}
  ```

---

## Slice 0.1 · Render harness and layout spikes (C8, C7, C1, C2, C4, C9)

Probe mod and layouts: [spikes/probe/](spikes/probe/) (README there); shots and one README per check in `spikes/c1`, `c2`, `c4`, `c7`, `c8`, `c9`. Run on 2026-12-20 with Herdr 0.1.21 in a second window (C8 a). The person's window stayed on `gh44-omnia` throughout; its layout, space, tab and focus were the same before and after. Probe agents `desk-probe-1..3` (`spikes/c4/probe-agent.sh`) stood in for real ones on screen.

### C8 render harness · pass (a)

- **Tried:** (a) `open -n -g --env HERDR_APP_HOME=~/.config/herdr-app-desk-shot /Applications/Herdr.app`, then `HERDR_APP_HOME=… herdr-app status|do|shot`. (b) was not run: (a) passed, and (b) switches the person's window.
- **Result:** the second window starts in 2 to 4 s and shows the same herdr-core spaces and terminals; its layout, selection and agent focus are its own. `herdr-app shot` captures it. A fresh home shows the welcome dialog (`overlay.close` does not close it; `shared.json` `{"frame.welcomed":"skipped"}` before the start skips it) and an "Updated to" toast (copying `update-notes.json` skips it). The window opens at 1280×820 logical (2560×1640 px) whatever `window.json` holds, and accessibility scripting cannot reach it; zoom 0.8889 in its `settings.json` lays it out as 1440×922. It is a client like any other: a `done` agent it shows turns `idle` everywhere (three real agents it showed while the spike ran, t97, t11r and t12g, did).
- **Evidence:** `spikes/c8/c8-fresh.png` (a run from an empty home, 4.4 s).
- **Choice:** primary (a), in `tools/desk-shot.sh`. `--live` keeps (b) as written in the plan (switch, shoot, switch back in a trap), untested.
- **API:**

  ```sh
  tools/desk-shot.sh [--mod <dir>]... [--layout <file>]... [--do '<command> <json>']... [--wait <s>] <scene>   # → .shots/<scene>.png
  tools/desk-shot.sh --stop      # close the scratch window
  DESK_SHOT_HOME=<dir>           # another scratch home
  ```

  Mods and layouts are copied, not linked, into the scratch home on each run, so the window reloads them. `<mod>.<command>` works in `--do`.

### C7 islands · pass

- **Tried:** `spikes/probe/layouts/desk-probe.json`: root `background chrome`, rows with `gap 8` and `padding [0,8]`, the stage island as a column with `radius 8`, `border {width 1, color border}` and `focus {border {width 1, color accent}}`, the tiles and right islands with `corners {radii:[8,8,8,8], outside:"chrome"}`.
- **Result:** rounded panels with 8 px gaps on chrome, like `ref-layout-islands.png`. The bordered island clips the `{agent:"focused"}` terminal and the mod header to its curve. `corners` must not be combined with a border on the same container (AGENTS.md: ignored), so `radius` is the way for bordered islands.
- **Evidence:** `spikes/c7/c7-islands.png`.
- **Choice:** primary. Change 13.

### C1 clean swap · pass

- **Tried:** `stack #stage-body` with `block #term {agent:"focused"}` and `block #clean {mod}`; 10 swaps by the mod (`run("layout.select", {stack:"stage-body", child})` on `desk-probe.swap`) and 10 by `herdr-app do layout.select` (the dispatcher a key uses). A `layout:desk-probe` section with `desk-probe.swap`, `layout.toggle` and `layout.select` bindings loaded with no `keys.error`; pressing those keys was not automated (no accessibility access to the second window).
- **Result:** the terminal kept running and showed its full scrollback after every swap; the mod copy in the other child kept its age (one start for all 20 swaps). Copies in the inactive child do not receive `<mod>.<command>`.
- **Evidence:** `spikes/c1/c1-clean.png`, `spikes/c1/c1-after.png`.
- **Choice:** primary. `run("layout.select", {stack: "stage-body", child: "term" | "clean" | "diff"})`.

### C2 show, hide, resize · partial (no animation)

- **Tried:** `layout.toggle|show|hide {id}` on `right-isl` and on the `side` stack, `layout.select {stack:"side", child:"rail"}` with `layout.resize {id:"side", px:56}`, `layout.resize {id:"right-isl", px}`, each from the probe's `run()` and from commands. A shot right after a resize (107 ms) to catch an animation.
- **Result:** all work from both paths and keep the hidden copies alive. None animates: the shot 107 ms after `layout.resize {px:200}` already measures 200 px; the commands take no duration. An unknown id answers `{"error":"no node \"nope\" in the shown layout"}`.
- **Evidence:** `spikes/c2/c2-right-hidden-run.png`, `c2-side-hidden.png`, `c2-rail.png`.
- **Choice:** primary for the mechanics; the A8/A9 fallback for motion (change 11).
- **API:** `run("layout.toggle", {id: "right"})`, `run("layout.select", {stack: "side", child: "rail"})` plus `run("layout.resize", {id: "side", px: 56})`, and back with `child: "sidebar"`, `px: 272`.

### C4 stage member · pass

- **Tried:** a layout with no `{tab:"active"}` block and one `{agent:"focused"}` block; `agent.focus {terminal}` on two paneless probe agents (`hc run --bg`, they report over OSC 7501) and on two real agents with panes in two other spaces.
- **Result:** the block shows the chosen agent every time, paneless sub-agents included (they are not in `agents()`, per change 2, but `agent.focus` takes them). Focusing an agent that owns a pane also moves this window's selected space, tab and focused pane to it; with no tab block that is invisible, and the person's window does not change (selection is per screen). `focused().agent` reports the shown agent.
- **Evidence:** `spikes/c4/c4-t13k.png`, `c4-t13m.png`.
- **Choice:** primary (Q4). Typing into the stage after `agent.focus` was not tested on a real agent; slice 1.2 checks it on a demo or probe agent.

### C9 live rewrite · pass

- **Tried:** `desk-probe-grid.json` with three `{terminal}` blocks and two mod blocks, rewritten 20 times through `writeTextFile` and 20 times through `run("layout.set", {layout})`, each round changing the root `title` and dropping or restoring one terminal cell; apply time measured as the time until `layout().title` showed the new value. Then a mod block moved to another parent (same id and props), and one block's props changed.
- **Result:** file writes applied in 98 to 113 ms (median 107), `layout.set` in 28 to 32 ms (median 30); `layout.set` also writes the file. Terminals kept running and their scrollback; both mod copies kept their age through all 40 rewrites and the move. The props change started a new copy.
- **Evidence:** `spikes/c9/c9-before.png`, `c9-after-set.png`, `c9-moved.png`.
- **Choice:** primary, no fixed-grid fallback needed. The conductor uses `layout.set` (change 12).

---

## Slice 0.3 · Interaction spikes (C11, C12, motion primitives)

Probe: the `src`, `dst`, `motion` and `ghost` parts in [spikes/probe/desk-probe/interact.js](spikes/probe/desk-probe/interact.js), shown by [spikes/probe/layouts/desk-probe-interact.json](spikes/probe/layouts/desk-probe-interact.json); evidence and one README in `spikes/c11`, `spikes/c12` and `spikes/motion`. Run on 2026-12-20 in a scratch window of its own (`DESK_SHOT_HOME=~/.config/herdr-app-desk-shot-03`, zoom 0.8889) through `tools/desk-shot.sh`; the person's window was not touched. No real agent was shown. The screen was locked the whole run: frontmost app `com.apple.loginwindow`.

### C11 bounds and ghost morph · pass (tween, sizes, overlay); pointer bounds untested

- **Tried:** (a) sizes: `on_size_change` on the tile, the `src` root, the `dst` root and the ghost root; `window.viewport_size()`. (b) the ghost: `morphbox:<from>;<to>;<ms>` opens `desk-probe` as a full-window overlay whose `ghost` part draws a box at `from` and, 16 ms later, moves it to `to` with `.transition` on `left`, `top`, `width`, `height` (ease-out), then closes itself 80 ms after the end. Shots every 45 ms (260 ms morph) and every 420 ms (2600 ms morph). (c) pointer bounds: a CGEvent driver (`spikes/c11/mouse.swift`) for moves, clicks and drags.
- **Result:**
  - Sizes are window points, layout units × zoom: the `w(200).h(90)` tile reports 178 × 80, `viewport_size()` 1280 × 820, the full-window overlay root 1280 × 820. Divide by `settings().zoom` (0.8889) for layout units: 1440 × 922.5.
  - The overlay `{kind:"window", frame:"none", at:{x:0,y:0}, width:1, height:1}` covers the whole window, draws nothing of its own, and its children are placed in layout units. The ghost crosses block boundaries freely.
  - The 260 ms morph: ghost visible 68 ms after the command, at its start box until about 113 ms, moving at 157 ms, landed by about 300 ms, overlay closed at 364 ms. The 2600 ms run shows a smooth path from the tile to the island (`c11-ghost-2600ms.png`).
  - Pointer bounds: not measured. With the screen locked, `CGEvent.postToPid` and HID-tap events reached no window (the probe logged no move); `herdr-app` has no input command. `MouseMoveEvent` documents `position` (window), `local_position` (element) and `bounds`; the probe derives the origin as `position - local_position` so the morning check does not depend on what `bounds.x/y` mean.
- **Evidence:** `spikes/c11/c11-ghost-260ms.png`, `c11-ghost-2600ms.png`, `c11-probe.png`; logs in the scratch home's `hub/desk-probe-*.json`.
- **Choice:** primary (ghost tween) with boxes from layout geometry (change 15). The comp's 260 ms holds: tween 260 ms, ghost on the target surface's color at 0.9 opacity with the 2 px lavender ring, closed 80 ms after landing. The fade-and-rise fallback (A10) is not needed; under reduced motion no ghost opens and the surface shows at once.
- **API:**

  ```js
  import { openOverlay, closeOverlay, props, settings } from "herdr";
  // Window points → layout units.
  const zoom = Number(settings()?.zoom ?? 1) || 1;
  const viewport = window.viewport_size();          // ambient global, window points; legal in render and handlers
  .on_size_change(({ width, height }, cx) => …)       // window points, after every layout
  // Open the ghost (from, to in layout units):
  openOverlay({ mod: "gh44-desk", props: { part: "ghost", from, to, duration: 260 },
    kind: "window", frame: "none", at: { x: 0, y: 0 }, width: 1, height: 1 });
  // In the ghost part: render at `from`, cx.timer.after(16) → set `to` + cx.notify(),
  // cx.timer.after(16 + duration + 80) → closeOverlay(props().overlay).
  div().id("ghost").absolute().left(b.x).top(b.y).w(b.width).h(b.height)
    .transition("left", { duration, easing: "ease-out" })   // same for top, width, height
  ```

### C12 cross-block drag · untested (screen locked); primary kept on the documented API

- **Tried:** `src` starts a drag on `on_mouse_down("left")` and publishes `setShared("probe.drag", {id, from, at})`; it follows the pointer with its own `on_window_mouse_move` and ends on `on_window_mouse_up("left")`. `dst`, another block of the same mod, reads `shared("probe.drag")`, tracks hover with `on_window_mouse_move` (inside when `local_position` is within `bounds`' size and `pressed_button === "left"`), shows a lavender drop ring (opacity 120 ms), and drops on `on_window_mouse_up("left")` when inside. It counts `on_mouse_move` and `on_mouse_up` too, to learn whether element-only events reach a block the press did not start in.
- **Result:** not run: no synthetic pointer event reaches a window on a locked screen (see C11). `spikes/c12/pointer-check.sh` runs it, the C11 pointer check and a motion timing check, and prints PASS or FAIL; tonight it stops at its lock check with exit 3.
- **Choice:** primary on the documented API, behind one constant, with the plan's fallback (change 16). Publish only drag start and end in `shared()` (every `setShared` re-renders every mod); each part tracks the pointer itself from its own window events and calls `cx.notify()` only when its hover changes.

### Motion primitives · pass (shapes and end states); durations to recheck unlocked

Driven by commands with durations multiplied for the shots (`slow:<factor>`), so a frame shows the middle of a transition.

| # | Primitive | Built as | Result | Evidence |
|---|---|---|---|---|
| A2 | Hover layer | `div().absolute().size_full().bg(t.hover).opacity(lit ? 1 : 0).transition("opacity", {duration: 120, easing: "ease-out"})` under the row's content; `on_hover((isHovered, cx) => …)` sets `lit` | Fades in and out | `motion/motion-hover-chevron-switch-x8.png` |
| A5 | Pop | Mount at `opacity 0`, `top 4`; flip to `1`, `0` after `cx.timer.after(16)`; `transition` on `opacity` and `top`, 180 ms | Fades in and rises 4 px | `motion/motion-pop-x8.png` |
| A5 | Pop mounted at its end values (control) | No flip | Shows at once: no transition on mount (change 17) | `motion/motion-pop-mount-control-x8.png` |
| A3 | Chevron | `svg(chevron-right)` and `svg(chevron-down)` stacked `absolute`, opacities swapped, 120 ms | Crossfades; both half visible mid-way | `motion/motion-hover-chevron-switch-x8.png` |
| A7 | Switch | Track: base layer plus an `accent` layer with opacity 120 ms; knob `absolute().top(2).left(on ? 18 : 2)` with `transition("left", 120)`; knob color changes at once | Knob slides, track crossfades | `motion/motion-switch-spin-x40.png` |
| A1 | Working glyph | `svg(ring)` in `border` color and `svg(arc).spin(1100)` in `working`, both `absolute` in one 14 px box; arc art `M7 2a5 5 0 0 1 5 5` in a 14 × 14 viewBox | Arc turns over the static ring, 14 px and 56 px | `motion/motion-switch-spin-x40.png` |
| A19 | Reduced motion | `exec("defaults", ["read", "com.apple.universalaccess", "reduceMotion"])` | `code 1`, "does not exist" (not set) → off; the `-g` form fails (change 18). The "on" path is not exercised: turning it on changes a system setting | probe log `reduced-motion` |

- **Other facts:**
  - Easing is one of `linear | ease-in | ease-out | ease-in-out`; the comp's `cubic-bezier(0.2,0,0,1)` maps to `ease-out` (Q11).
  - `svg()` paints one color (a tinted mask), so a two-color glyph is two stacked `svg`s; `.spin(ms)` turns the whole image around its center, so the arc's art must be centered in its viewBox.
  - A transition kept running through re-renders and through a sibling mounting or unmounting in two runs with `popnow` mid-transition; a third run held its start value until the next repaint, which change 19 puts down to the locked screen. `pointer-check.sh` rechecks it.
  - Timing seen in shots of the locked screen was irregular (change 19); the ghost's 260 ms timeline above was consistent with its duration.
- **Choice:** primary for all; no primitive needs the instant-change fallback. Under reduced motion, `getMotion` returns zero durations and `ui/motion.js` skips `.transition` entirely (no zero-duration call), skips the mount flip, and the glyph drops `.spin`.
- **API for `ui/motion.js` and `ui/kit.js` (slice 1.1):**

  ```js
  const fade = (el, { ms, prop = "opacity" }) => (ms > 0 ? el.transition(prop, { duration: ms, easing: "ease-out" }) : el);
  // Every animated element needs a stable .id(); svg() takes .id() too.
  // Enter: state "from" → cx.timer.after(16, (cx) => { state = "to"; cx.notify(); })
  // Exit: state "from" again → cx.timer.after(ms, (cx) => { unmount; cx.notify(); })
  svg("mods/gh44-desk/ui/icons/arc.svg").spin(1100)
  ```
