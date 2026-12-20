// The conductor (slice 3.1, 05 §3.2), run by the tab row, which is always shown: on every render
// (each shared(), terminals() or theme change) it works out what the canvas should show, and when
// that changed it syncs the canvas one timer tick later (layout commands are not for render
// time; a timer from render's own cx never fires, so it uses init's AsyncContext, 06 change 39).
// io/canvas.js writes the layout only when the shape key changes; a stage member change is an
// agent.focus from the path that made it (io/stage.js putOnStage).
import { checking } from "herdr";
import { readCanvasWish, getWishKey, syncCanvas } from "../io/canvas.js";

/** @param {{ view: any }} params */
export const followStore = ({ view }) => {
  const cx = view.asyncCx;
  if (checking() || !cx) return;
  const key = getWishKey(readCanvasWish());
  if (view.canvasWish === key) return;
  view.canvasWish = key;
  cx.timer.after(0, () => syncCanvas());
};
