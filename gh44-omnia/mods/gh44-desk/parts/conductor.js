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
import { readCanvasWish, getWishKey, syncCanvas, isCanvasBehind, CANVAS_SETTLE_MS } from "../io/canvas.js";
import { followFocus } from "../io/follow.js";
import { followArrange } from "../io/arrange.js";
import { followOutline } from "../io/outline.js";
import { followSlotRestore } from "../io/slotRestore.js";
import { followGhosts } from "../io/paneClose.js";
import { timeCall } from "../io/perf.js";

/** @param {{ view: any }} params */
export const followStore = ({ view }) => {
  const cx = view.asyncCx;
  if (checking() || !cx) return;
  // Herdr's own keys and clicks move the window's focus: Desk's tabs follow (round 4).
  followFocus({ view });
  const wish = readCanvasWish();
  // A pane left in Clean (gone in 2026-12) shows its terminal again, before the team is laid out.
  const isRestoring = followSlotRestore({ view });
  // The lead on top and its children in one row under it, again when the tab's panes change.
  if (!isRestoring) followArrange({ view, wish, readWish: readCanvasWish });
  // The ochre outline around every pane that waits on you (round 6).
  followOutline({ view });
  // Round 9: a links band whose agent ended goes, so no empty pane headed gh44-desk stays.
  followGhosts({ view });
  const key = timeCall("conductor.wish", () => getWishKey(wish));
  // Same wish: sync again only when the layout still lags it once a write had time to land, and
  // once: Herdr drops a write now and then, but one it refuses would fail again, a toast each second.
  if (view.canvasWish === key) {
    if (view.isCanvasRetried || Date.now() - (view.canvasSyncAt ?? 0) < CANVAS_SETTLE_MS || !isCanvasBehind(wish)) return;
    view.isCanvasRetried = true;
  } else view.isCanvasRetried = false;
  view.canvasWish = key;
  view.canvasSyncAt = Date.now();
  cx.timer.after(0, () => syncCanvas());
};
