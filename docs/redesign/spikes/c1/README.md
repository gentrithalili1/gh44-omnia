# C1 clean swap · pass

`stack #stage-body` with `{agent:"focused"}` and a mod child, switched 20 times: 10 by the probe calling `run("layout.select", {stack, child})` (`desk-probe.swap`), 10 by `herdr-app do layout.select` (the path a key takes). The terminal kept running and its scrollback (`c1-after.png`: line 268, scrollbar intact); the mod copy kept its age across every swap. Details: [06-spike-results.md](../../06-spike-results.md), "C1".
