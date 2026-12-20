// The conductor (slice 3.1, 05 §3.2), run by the tab row, which is always shown: on every render
// (each shared(), terminals() or theme change) it works out what the canvas should show, and when
// that changed it syncs the canvas one timer tick later (layout commands are not for render
// time; a timer from render's own cx never fires, so it uses init's AsyncContext, 06 change 39).
// io/canvas.js writes the layout only when the shape key changes; a stage member change is an
// agent.focus from the path that made it (io/stage.js putOnStage).
// Slice 7.1: it also morphs. When the shown tab, the stage member, the layout or the diff changed
// since the last render (model/morph.js getMorphKey, desk.js morph()'s callers), it plans the
// ghosts from the last state to this one and opens them a tick later (io/morph.js), except under
// reduced motion. Every path that changes those goes through the store, so one place sees them all.
import { checking } from "herdr";
import { readCanvasWish, getWishKey, syncCanvas } from "../io/canvas.js";
import { planMorph, openMorph } from "../io/morph.js";
import { getMorphKey, getMorphSlowFactor } from "../model/morph.js";
import { readStore } from "../io/shared.js";

/** @param {{ view: any, terminals?: { address: string, name: string }[] }} params */
export const followStore = ({ view, terminals = [] }) => {
  const cx = view.asyncCx;
  if (checking() || !cx) return;
  const wish = readCanvasWish();
  followMorph({ view, wish, terminals });
  const key = getWishKey(wish);
  if (view.canvasWish === key) return;
  view.canvasWish = key;
  cx.timer.after(0, () => syncCanvas());
};

// The morph between the last rendered state and this one (A10).
/** @param {{ view: any, wish: import("../io/canvas.js").CanvasWish, terminals: { address: string, name: string }[] }} params */
const followMorph = ({ view, wish, terminals }) => {
  const key = getMorphKey({ tab: wish.tab, team: wish.team });
  const last = view.morphFrom;
  view.morphFrom = { key, wish };
  // The first render has nothing to morph from; reduced motion morphs nothing (A19).
  if (!last || last.key === key || view.motion.slow <= 0) return;
  const ghosts = planMorph({ view, before: last.wish, after: wish, terminals });
  if (!ghosts) return;
  const duration = view.motion.slow * getMorphSlowFactor({ slow: readStore("morphSlow"), now: Date.now() });
  view.asyncCx.timer.after(0, () => openMorph({ view, ghosts, duration }));
};
