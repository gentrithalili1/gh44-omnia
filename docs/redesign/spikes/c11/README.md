# C11 bounds and the ghost morph · pass (tween, sizes), pointer bounds untested

`desk-probe-interact.json` with the `src`, `dst` and `motion` parts of `../probe/desk-probe/interact.js`. A morph opens `desk-probe` as a full-window overlay (`kind:"window"`, `frame:"none"`, `at:{x:0,y:0}`, `width:1`, `height:1`) whose `ghost` part draws one box at the start box and moves it to the end box with `.transition` on `left`, `top`, `width` and `height`.

- `c11-ghost-2600ms.png`: seven frames of a 2600 ms morph from the tile in `src` to the `dst` island, across the block boundary. The ghost starts on the tile and lands on the island.
- `c11-ghost-260ms.png`: twelve frames about 45 ms apart of the real 260 ms morph: visible at 68 ms, moving from about 113 ms, landed by about 300 ms, closed at 364 ms.
- `c11-probe.png`: the probe at rest.
- `mouse.swift`: a CGEvent mouse driver for the scratch window (`frame`, `front`, `move`, `click`, `drag`; `--global` takes and gives back the pointer and focus). It could not run tonight: the screen was locked, and neither `postToPid` nor HID events reach a window then.

Pointer bounds (C11 a) and the cross-block drag (C12) wait for `../c12/pointer-check.sh` on an unlocked screen. Details: [06-spike-results.md](../../06-spike-results.md), "C11".
