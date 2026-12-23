# C12 cross-block drag · untested (screen locked), built on the documented API

`src` (in `../probe/desk-probe/interact.js`) starts a drag on `on_mouse_down` and publishes `shared("probe.drag")`; `dst`, another block of the same mod, follows the pointer with `on_window_mouse_move` (hover when `local_position` is inside its box and `pressed_button === "left"`) and drops on `on_window_mouse_up("left")`. It also counts `on_mouse_move` and `on_mouse_up` to learn whether the element-only events reach a block the press did not start in.

`pointer-check.sh` runs it, plus the C11 pointer-bounds check and a transition timing check, on an unlocked screen and prints PASS or FAIL. Tonight it stops at the lock check (exit 3). Details: [06-spike-results.md](../../06-spike-results.md), "C12".
