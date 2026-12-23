# Motion primitives · pass (shapes), timing to recheck on a visible window

The `motion` part of `../probe/desk-probe/interact.js`, driven by `desk-probe.<command>`: `hover`, `pop`, `popnow`, `chev`, `switch`, `slow:<factor>`. Durations are the comp's (120, 180 ms), multiplied for the shots.

- `motion-hover-chevron-switch-x8.png`: five frames, 0.15 s apart, at ×8: the hover layer fades in, the chevrons crossfade (both half visible in frame 2), the switch knob slides left and the on-track fades out.
- `motion-switch-spin-x40.png`: six frames at ×40: the knob slides and the track fades in; the working arc turns over its static ring (14 px and 56 px).
- `motion-pop-x8.png`: the pop mounted at opacity 0 and `top` 4, flipped to 1 and 0 one frame later: fades in and rises.
- `motion-pop-mount-control-x8.png`: the control: mounted straight at the end values, it shows at once. A transition never plays on mount.

Details and API: [06-spike-results.md](../../06-spike-results.md), "Motion primitives".
