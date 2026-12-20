// Motion helpers for parts (05 §10, spike 0.3). GPUI animates opacity, width, height, left and top;
// a transition plays on a later change only, never on mount (change 17). So an entering element
// mounts at its start values and flips to its end values one frame later (`enter`), and an exit
// flips back and unmounts after its duration (`leave`). Every duration comes from getMotion(): under
// reduced motion it is 0, and these helpers skip .transition, the flip and the wait.
import { div } from "gpui-kit";

/** @typedef {import("../model/motion.js").Motion} Motion */
/** @typedef {Record<string, "from" | "to">} Stages */

// .transition on one property, or nothing when ms is 0. The element needs a stable .id().
/** @template T @param {T} el @param {{ ms: number, easing: string, prop?: string }} params @returns {T} */
export const transition = (el, { ms, easing, prop = "opacity" }) => (ms > 0 ? /** @type {any} */ (el).transition(prop, { duration: ms, easing }) : el);

// Mount `key` at its start values, then flip to its end values next frame.
/** @param {{ stages: Stages, key: string, cx: any, motion: Motion }} params */
export const enter = ({ stages, key, cx, motion }) => {
  if (motion.flipMs <= 0) {
    stages[key] = "to";
    return;
  }
  stages[key] = "from";
  cx.timer.after(motion.flipMs, (cx) => {
    if (stages[key] !== "from") return;
    stages[key] = "to";
    cx.notify();
  });
};

// Flip `key` back to its start values, then drop it and call onDone after `ms`.
/** @param {{ stages: Stages, key: string, cx: any, ms: number, onDone?: (cx: any) => void }} params */
export const leave = ({ stages, key, cx, ms, onDone }) => {
  const finish = (cx) => {
    delete stages[key];
    onDone?.(cx);
    cx.notify();
  };
  if (ms <= 0) {
    finish(cx);
    return;
  }
  stages[key] = "from";
  cx.timer.after(ms, (cx) => {
    if (stages[key] !== "from") return;
    finish(cx);
  });
};

/** @param {{ stages: Stages, key: string }} params */
export const isEntered = ({ stages, key }) => stages[key] === "to";

// Opacity 0 → 1 with motion.fast (hover and ring layers, A2) or a given duration.
/** @template T @param {T} el @param {{ isIn: boolean, motion: Motion, ms?: number }} params @returns {T} */
export const fadeIn = (el, { isIn, motion, ms = motion.fast }) => transition(/** @type {any} */ (el).opacity(isIn ? 1 : 0), { ms, easing: motion.easing });

// Fade plus a rise from `rise` px below (pop A5: menus, peek, dialogs; toast A6). The element must
// be relative() or absolute(): the rise is its `top`.
/** @template T @param {T} el @param {{ isIn: boolean, motion: Motion, ms?: number, rise?: number }} params @returns {T} */
export const rise = (el, { isIn, motion, ms = motion.base, rise: px = motion.popRise }) => transition(
  transition(/** @type {any} */ (el).opacity(isIn ? 1 : 0).top(isIn ? 0 : px), { ms, easing: motion.easing }),
  { ms, easing: motion.easing, prop: "top" },
);

// pop: rise with the comp's 4px and base duration.
/** @template T @param {T} el @param {{ isIn: boolean, motion: Motion }} params @returns {T} */
export const pop = (el, { isIn, motion }) => rise(el, { isIn, motion, ms: motion.base, rise: motion.popRise });

// Two children stacked in one box, `b` shown when isB (chevron A3, any two-state icon). Both get
// absolute() and their own opacity transition.
/** @param {{ id: string, a: any, b: any, isB: boolean, size: number, motion: Motion }} params */
export const crossfade = ({ id, a, b, isB, size, motion }) => div().id(id).relative().size(size).flex_none()
  .child(fadeIn(a.id(`${id}-a`).absolute().top(0).left(0), { isIn: !isB, motion }))
  .child(fadeIn(b.id(`${id}-b`).absolute().top(0).left(0), { isIn: isB, motion }));
