# C9 live rewrite · pass

`desk-probe-grid` (three `{terminal}` blocks, two mod blocks) rewritten 20 times by `writeTextFile` and 20 times by `layout.set`, dropping and restoring a terminal cell each round. Applied in 98 to 113 ms (file) and 28 to 32 ms (`layout.set`). Terminals kept running and their scrollback, mod copies kept their age (`c9-before.png`, `c9-after-set.png`). A mod block moved to another parent with the same id and props kept its copy (`c9-moved.png`); a props change restarts it. Details: [06-spike-results.md](../../06-spike-results.md), "C9".
