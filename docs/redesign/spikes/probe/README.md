# desk-probe

Probe mod and layouts for slice 0.1 (spikes C1, C2, C4, C7, C9). Results: [06-spike-results.md](../../06-spike-results.md), section "Slice 0.1".

- `desk-probe/`: a mod whose copies draw a colored box with their `part` prop, age, a 1s tick counter and the focused agent. A copy that restarts shows a new age, so a shot tells whether a layout change kept it. Every copy receives `desk-probe.<command>`; the `ctl` copy runs it through `run()`: `swap`, `toggle:<id>`, `show:<id>`, `hide:<id>`, `resize-right`, `resize-side`, `focus:<terminal>`, `rewrite-file`, `rewrite-set`. Each copy writes its events to `<app home>/hub/desk-probe-<part>-<born>.json`.
- `layouts/desk-probe.json`: the Desk frame from 05 §3.2 in probe form (side stack with sidebar and rail, tab row, stage island with a `stage-body` stack of `{agent:"focused"}` and a mod, tiles island, right island, status bar).
- `desk-probe/interact.js` (slice 0.3): the parts `src`, `dst`, `motion` and `ghost` for spikes C11, C12 and the motion primitives; commands `morph`, `morphbox:<x,y,w,h;x,y,w,h;ms>`, `sizes`, `hover`, `pop`, `popnow`, `chev`, `switch`, `slow:<factor>`. These parts have no 1 s tick. Icons for them are in `desk-probe/icons/`.
- `layouts/desk-probe-interact.json` (slice 0.3): `src` beside a column of `dst` and `motion`, each a bordered island.
- `layouts/desk-probe-grid.json`: three `{terminal}` blocks (`TERM1..3`, filled in before use) and two mod blocks, for C9.

Run it in the scratch window, never the live one:

```sh
tools/desk-shot.sh --mod docs/redesign/spikes/probe/desk-probe \
  --layout docs/redesign/spikes/probe/layouts/desk-probe.json \
  --do 'agent.focus {"terminal":"<probe agent>"}' probe
```

Probe agents for the agent block: `hc run --bg --name desk-probe-1 -- docs/redesign/spikes/c4/probe-agent.sh desk-probe-1` (reports `working` over OSC 7501 and prints a line a second). Kill them with `hc kill` afterwards.
