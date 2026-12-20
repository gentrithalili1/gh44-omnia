// The fade of the side that shows after a collapse or an expand (slice 2.4, A8 fallback: show and
// resize do not animate, 06 change 11). io/side.js counts each change in omnia.desk.sideFlips; a
// copy that sees a new count while its side is the shown one mounts its content at opacity 0 and
// fades it in over motion.base (180ms). A hidden copy may not render, so it compares counts rather
// than watching collapsed go by.
import { checking } from "herdr";
import { enter, isEntered, fadeIn } from "../ui/motion.js";
import { readStore } from "../io/shared.js";

const KEY = "side-fade";

// el faded in when the count moved since this copy last looked. isShown: this copy's side shows now.
/** @template T @param {T} el @param {{ view: any, motion: import("../model/motion.js").Motion, isShown: boolean }} params @returns {T} */
export const sideFade = (el, { view, motion, isShown }) => {
  if (checking()) return el;
  const flips = Number(readStore("sideFlips"));
  if (view.sideFlips === undefined) view.sideFlips = flips;
  if (flips !== view.sideFlips && view.asyncCx) {
    view.sideFlips = flips;
    if (isShown) enter({ stages: view.stages, key: KEY, cx: view.asyncCx, motion });
  }
  const isIn = !(KEY in view.stages) || isEntered({ stages: view.stages, key: KEY });
  return fadeIn(el, { isIn, motion, ms: motion.base });
};
