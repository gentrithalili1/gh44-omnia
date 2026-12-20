// The morph's ghost (slice 7.1, Q10, A10; desk.js morph(), desk.css ::view-transition-group): a
// full-window `window` overlay (spike C11: at 0,0, width and height 1, frame none; its children
// sit in layout units) that draws one island per region the morph plans (model/morph.js): the
// island's look (its line, 8px corners, the island color) with its head (glyph or icon, name).
// Each ghost mounts at its old box and, one frame later (transitions never play on mount, 0.3
// change 17), tweens left, top, width and height to its new box in 260ms ease-out while it fades
// out, so the real canvas under it shows through as it lands: a region that moved flies from its
// tile to the stage (or back), one that appeared fades in, one that went fades out. The overlay
// closes itself 80ms after landing. A press on it closes it at once and goes no further (a window
// overlay drags on any press it does not stop). io/morph.js opens it; never under reduced motion.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props, checking, closeOverlay } from "herdr";
import { glyph } from "../ui/glyphs.js";
import { icon } from "../ui/icons.js";
import { DURATION, FLIP_MS, MORPH_CLOSE_PAD_MS } from "../model/motion.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/motion.js").Box} Box */
/**
 * @typedef {{ name: string, kind: "member" | "diff" | "shell", ghost: "enter" | "exit" | "move", from: Box, to: Box,
 *   isStage: boolean, label: string, state: string | null }} GhostSpec
 */

const BOX_PROPS = ["left", "top", "width", "height"];
// The overlay closes on its own this long after it should have landed, even if it never rendered.
const LATE_CLOSE_MS = 1_000;
// Opacity: a region that went fades early (ease-out) over what appears there, which fades late
// (ease-in): together a crossfade, as the comp's ::view-transition-old and -new.
const FADE_EASING = { enter: "ease-in", exit: "ease-out", move: "ease-in" };
// Under `herdr-app check` there is no overlay: a member flying from a tile to the stage.
const CHECK_GHOSTS = /** @type {GhostSpec[]} */ ([
  { name: "t43", kind: "member", ghost: "move", from: { x: 8, y: 4, width: 300, height: 112 }, to: { x: 8, y: 4, width: 600, height: 40 }, isStage: true, label: "2 · clean-view", state: "needs" },
  { name: "diff", kind: "diff", ghost: "exit", from: { x: 320, y: 4, width: 300, height: 40 }, to: { x: 320, y: 4, width: 300, height: 40 }, isStage: false, label: "bin/omnia-task", state: null },
]);

/** @param {unknown} box @returns {box is Box} */
const isBox = (box) => Boolean(box) && typeof box === "object" && ["x", "y", "width", "height"].every((k) => Number.isFinite(Number(/** @type {any} */ (box)[k])));

// The overlay's ghosts from props, dropping any that came malformed.
/** @param {unknown} list @returns {GhostSpec[]} */
const readGhosts = (list) => (Array.isArray(list) ? list : []).filter((g) => g && typeof g === "object" && isBox(g.from) && isBox(g.to)
  && ["enter", "exit", "move"].includes(g.ghost));

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (view.part !== "ghost" && !checking()) return;
  const p = props() ?? {};
  const duration = Number(p.duration ?? DURATION.slow) || DURATION.slow;
  view.ghostUi = {
    ghosts: checking() ? CHECK_GHOSTS : readGhosts(p.ghosts),
    duration,
    overlay: typeof p.overlay === "string" ? p.overlay : null,
    isLanded: checking(),
    isFlipping: checking(),
    isClosed: false,
  };
  if (checking()) return;
  // The flip waits for the first render (render's startFlight): a flip timed from here can fire
  // before the overlay first paints, and the ghosts would mount already landed, with no tween.
  // This only makes sure the overlay goes even if it never renders.
  const ghostUi = view.ghostUi;
  cx.timer.after(FLIP_MS + duration + MORPH_CLOSE_PAD_MS + LATE_CLOSE_MS, () => closeGhost(ghostUi));
};

// On the first render, with the ghosts drawn at their old boxes: flip them to the new ones a frame
// later, and close the overlay once they landed. Timers from render's own cx never fire, so this
// uses init's AsyncContext (06 change 39).
/** @param {{ view: any, ghostUi: any }} params */
const startFlight = ({ view, ghostUi }) => {
  if (ghostUi.isFlipping || !view.asyncCx) return;
  ghostUi.isFlipping = true;
  view.asyncCx.timer.after(FLIP_MS, (/** @type {any} */ cx) => {
    ghostUi.isLanded = true;
    cx.notify();
  });
  view.asyncCx.timer.after(FLIP_MS + ghostUi.duration + MORPH_CLOSE_PAD_MS, () => closeGhost(ghostUi));
};

/** @param {{ overlay: string | null, isClosed: boolean }} ghostUi */
const closeGhost = (ghostUi) => {
  if (ghostUi.isClosed || !ghostUi.overlay) return;
  ghostUi.isClosed = true;
  closeOverlay(ghostUi.overlay);
};

// The island's head as the stage head draws it: the member's glyph, or the changes or terminal
// icon, and the name (desk.js island, diffIsland, shellIsland).
/** @param {{ ui: Ui, g: GhostSpec, index: number }} params */
const ghostHead = ({ ui, g, index }) => {
  const { tokens, c } = ui;
  const mark = g.kind === "member"
    ? glyph({ id: `ghost-${index}-glyph`, state: g.state ?? "idle", tokens, motion: ui.motion })
    : icon({ name: g.kind === "diff" ? "changes" : "terminal", size: tokens.size.icon, color: c.textMuted });
  return h_flex().flex_none().h(tokens.size.headH).w_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s6)
    .child(mark)
    .child(div().flex_shrink(1).min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text)
      .when(g.kind === "diff", (/** @type {any} */ el) => el.font_family(ui.mono).font_weight(400).text_size(tokens.type.sm))
      .child(g.label));
};

/** @param {{ ui: Ui, g: GhostSpec, index: number, isLanded: boolean, duration: number }} params */
const ghostBox = ({ ui, g, index, isLanded, duration }) => {
  const { tokens, c } = ui;
  const box = isLanded ? g.to : g.from;
  const line = g.isStage ? c.focusLine : c.islandBorder;
  const el = div().id(`ghost-${index}`).absolute().left(box.x).top(box.y).w(box.width).h(box.height)
    .rounded(tokens.size.islandRadius).overflow_hidden().bg(c.island).border(1).border_color(line)
    .opacity(isLanded ? 0 : 1)
    .child(ghostHead({ ui, g, index }));
  const moved = BOX_PROPS.reduce((/** @type {any} */ acc, prop) => acc.transition(prop, { duration, easing: ui.motion.easing }), el);
  return moved.transition("opacity", { duration, easing: FADE_EASING[g.ghost] });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const ghostUi = view.ghostUi ?? { ghosts: CHECK_GHOSTS, duration: DURATION.slow, isLanded: true, isFlipping: true, overlay: null, isClosed: false };
  startFlight({ view, ghostUi });
  return div().id("ghost-root").size_full().relative()
    // A press while it flies ends the morph and stays here (a window overlay drags otherwise).
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      closeGhost(ghostUi);
    })
    .children(ghostUi.ghosts.map((/** @type {GhostSpec} */ g, /** @type {number} */ index) => ghostBox({ ui, g, index, isLanded: ghostUi.isLanded, duration: ghostUi.duration })));
};
