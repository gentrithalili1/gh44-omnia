// The conductor (slice 3.1, 05 §3.2), run by the tab row, which is always shown: on every render
// (each shared(), terminals() or theme change) it works out what the canvas should show, and when
// that changed it syncs the canvas one timer tick later (layout commands are not for render
// time; a timer from render's own cx never fires, so it uses init's AsyncContext, 06 change 39).
// io/canvas.js writes the layout only when the shape key changes; a stage member change is an
// agent.focus from the path that made it (io/stage.js putOnStage).
// Round 4: no morph. Slice 7.1's ghost covered the canvas with empty island shells for its 350ms
// flight (it cannot draw a terminal), so every tab, member and layout switch blinked: new content,
// then blank shells, then the content again. The canvas now switches at once, as stock Herdr does.
import { checking } from "herdr";
import { readCanvasWish, getWishKey, syncCanvas } from "../io/canvas.js";
import { followFocus } from "../io/follow.js";
import { followZoom } from "../io/zoom.js";
import { timeCall } from "../io/perf.js";

/** @param {{ view: any }} params */
export const followStore = ({ view }) => {
  const cx = view.asyncCx;
  if (checking() || !cx) return;
  // Herdr's own keys and clicks move the window's focus: Desk's tabs follow (round 4).
  followFocus({ view });
  const wish = readCanvasWish();
  // The stage shows its member alone while its tab holds only the team's panes (round 5).
  followZoom({ view, wish });
  const key = timeCall("conductor.wish", () => getWishKey(wish));
  if (view.canvasWish === key) return;
  view.canvasWish = key;
  cx.timer.after(0, () => syncCanvas());
};
