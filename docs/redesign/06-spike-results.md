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

---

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
