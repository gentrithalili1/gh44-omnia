# C7 islands · pass

`c7-islands.png`: chrome background, `gap 8` rows, the stage island as a column with `radius 8`, `border` and a `focus` border (the terminal is clipped to the curve), the tiles and right islands with `corners {radii:[8,8,8,8], outside:"chrome"}`. `corners` is ignored on a container with its own visible border, so bordered islands use `radius`. Details: [06-spike-results.md](../../06-spike-results.md), "C7".
