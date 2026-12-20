# Spike 0.2: live data without a socket (C3, C5, C6, C10)

Probes for slice 0.2 of [05-implementation-plan.md](../../05-implementation-plan.md). Results and choices are in [06-spike-results.md](../../06-spike-results.md), section "Slice 0.2".

| File | What it is |
|---|---|
| `doc-wait.mjs` | C3 long-poll: waits for the next change of an hc doc through `events.subscribe` on `hc connect`, then exits. `node doc-wait.mjs <doc or prefix*> [sinceVersion] [timeoutMs]`. Exit 0 with the event line, 2 on timeout. The plan's `io/docs.js` should ship a copy of it |
| `fake-agent.sh` | C10: a fake agent that reads OSC 7501 payloads from a FIFO and reports each one, so every hc state (blocked with each kind, error) can be driven on demand |
| `tail-bench.mjs` | C6: times `tail -c +offset` for the last 256 KB, a 4 KB increment, and `dd` for the same increment |
| `read-transcript-bench.mjs` | C6: times today's `READ_TRANSCRIPT` (gh44-omnia) on a first open and on increments |
| `desk-data-probe/` | C3a, C5, exec costs: a mod opened as an overlay with `mod.open`. It logs every render where a terminal labeled `desk.spike=c10` changed, as `agents()` and `terminals()` show it, and times `exec` calls |
| `desk-probe-c5.theme.json` | C5: `gh44-dark` plus `colors.needs_you`, linked as `themes/desk-probe-c5.json` during the probe |
| `evidence/` | Probe logs, drive timestamps, `hc get` of real blocked Claude Code agents, and their screens |

## Rerun

```sh
D=docs/redesign/spikes/data
# C10: fake agent driven by a FIFO
mkfifo /tmp/c10.fifo
hc run --bg --name desk-c10-fake --no-notify -- "$PWD/$D/fake-agent.sh" /tmp/c10.fifo
hc label desk-c10-fake desk.spike=c10
echo "app=probe:state=blocked:kind=permission:msg=$(printf 'approve Bash: rm x' | base64)" > /tmp/c10.fifo
hc get desk-c10-fake --json            # status.kind, status.msg

# C3a: the probe mod (link, open, drive the FIFO, read the log, unlink)
ln -s "$PWD/$D/desk-data-probe" ~/.config/herdr-app/mods/desk-data-probe
herdr-app do mod.open '{"name":"desk-data-probe"}'
cat ~/.config/herdr-app/hub/desk-data-probe.json
herdr-app do mod.open '{"name":"desk-data-probe"}'   # again: closes it
rm ~/.config/herdr-app/mods/desk-data-probe

# C3b and C6
node $D/doc-wait.mjs omnia.probe 0 10000
node $D/tail-bench.mjs <transcript.jsonl>
node $D/read-transcript-bench.mjs <transcript.jsonl>
```

Clean up after: `hc kill` and `hc rm` the `desk-c10-*` terminals, set the `omnia.probe*` docs to `null`.
