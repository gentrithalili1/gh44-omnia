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
