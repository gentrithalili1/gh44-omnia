# C2 show, hide, resize · partial (works, does not animate)

`layout.toggle|show|hide` on `right-isl` and `side`, `layout.select` of the `side` stack to the rail and `layout.resize {id:"side", px:56}` (`c2-rail.png`), `layout.resize` on `right-isl`, from `run()` and from commands. All work. None animates: a shot 107 ms after `layout.resize` already has the final width, and no command takes a duration. Desk uses the A8/A9 fallback (fade the incoming content in 180 ms). Details: [06-spike-results.md](../../06-spike-results.md), "C2".
