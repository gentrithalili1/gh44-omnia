// The side and right island slide at work (model/slide.js, round 4 item 4). A collapse, an expand,
// an opening or a closing writes its wish and a slide request (omnia.desk.slide); the tab row, which
// is always shown, runs it on init's AsyncContext (a timer from render's cx never fires, 06 change
// 39): one layout.resize a frame for SLIDE.ms, then the rest state. Under reduced motion there is no
// request and the wish applies at once. While a slide runs, io/canvas.js holds its writes; the
// slide's end syncs the canvas, so a wish that came meanwhile lands then. Thin.
import { run, checking, layout, settings } from "herdr";
import { findNode, NODE } from "../model/deskLayout.js";
import { SIDE_STACK } from "../model/sidebar.js";
import { SLIDE, getSlideAt, getSideSlide, getRightOpenStart, getRightCloseStart, getSpacerAt, isSlideActive, isRightLaidOpen } from "../model/slide.js";
import { isRightOpen } from "../model/right.js";
import { readStore, writeStore } from "./shared.js";
import { syncCanvas } from "./canvas.js";

/** @typedef {import("../model/slide.js").Slide} Slide */
/** @typedef {import("../model/slide.js").Size} Size */

// Does a change slide, or apply at once (macOS Reduce motion, A19)?
export const isSlideOn = () => !checking() && readStore("reducedMotion") !== true;

// isLaidOpen: for a right slide, the island's open state before the change.
/** @param {{ kind: Slide["kind"], isLaidOpen?: boolean }} params */
export const requestSlide = ({ kind, isLaidOpen }) => {
  const at = Date.now();
  writeStore({ name: "slide", value: { id: `${kind}-${at}-${Math.round(Math.random() * 1e6)}`, kind, at, isLaidOpen } });
};

// The right island's open state as laid out, which the tiles follow (model/slide.js isRightLaidOpen).
export const readRightLaidOpen = () =>
  isRightLaidOpen({ slide: readStore("slide"), isOpen: isRightOpen(readStore("right")), now: Date.now() });

// Has the right island's layout landed (open: the spacer shows; closed: the island is hidden)?
/** @param {{ isOpen: boolean }} params */
const isRightLanded = ({ isOpen }) => {
  const node = findNode(layout(), isOpen ? SLIDE.spacer : NODE.right);
  return isOpen ? Boolean(node) && node.hidden !== true : !node || node.hidden === true;
};

// Call `onLanded` once the layout shows the right island's new state, polling once a frame; past
// SLIDE.landMs, `onLate`.
/** @param {{ view: any, gen: number, cx: any, isOpen: boolean, onLanded: (cx: any) => void, onLate: () => void }} params */
const whenRightLanded = ({ view, gen, cx, isOpen, onLanded, onLate }) => {
  const since = Date.now();
  /** @param {any} waitCx */
  const wait = (waitCx) => {
    if (gen !== view.slideGen) return;
    if (isRightLanded({ isOpen })) {
      onLanded(waitCx);
      return;
    }
    if (Date.now() - since > SLIDE.landMs) {
      onLate();
      return;
    }
    waitCx.timer.after(SLIDE.frameMs, wait);
  };
  wait(cx);
};

// The window's size in layout units (window points / zoom), or null outside render.
/** @returns {Size | null} */
const readWindowSize = () => {
  if (checking() || typeof window === "undefined") return null;
  const size = window.viewport_size();
  const zoom = Number(settings()?.zoom ?? 1) || 1;
  return size && size.width > 0 && size.height > 0 ? { width: size.width / zoom, height: size.height / zoom } : null;
};

// From the tab row's render (parts/conductor.js): keep the window's size, and start a slide the
// store asks for that this copy has not run yet.
/** @param {{ view: any }} params */
export const followSlide = ({ view }) => {
  const size = readWindowSize();
  if (size) view.windowSize = size;
  const slide = /** @type {Slide | null} */ (readStore("slide"));
  if (!slide || !isSlideActive({ slide, now: Date.now() }) || view.slideId === slide.id) return;
  view.slideId = slide.id;
  const gen = (view.slideGen = (view.slideGen ?? 0) + 1);
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => startSlide({ view, slide, gen, cx }));
};

/** @param {{ view: any, slide: Slide, gen: number, cx: any }} params */
const startSlide = ({ view, slide, gen, cx }) => {
  const size = /** @type {Size | undefined} */ (view.windowSize);
  const end = () => finish({ view, gen });
  if (!size) {
    end();
    return;
  }
  switch (slide.kind) {
    case "side":
      slideSide({ view, gen, cx, size, end });
      return;
    case "right":
      if (readStore("right") === "closed") slideRightOut({ view, gen, cx, size });
      else slideRightIn({ view, slide, gen, cx, size, end });
      return;
    default: {
      /** @type {never} */
      const kind = slide.kind;
      throw new Error(`unknown slide: ${kind}`);
    }
  }
};

// Step `apply` from `from` to `to` once a frame, then `onDone`. A newer slide stops it.
/** @param {{ view: any, gen: number, cx: any, from: number, to: number, apply: (value: number) => void, onDone: () => void }} params */
const animate = ({ view, gen, cx, from, to, apply, onDone }) => {
  const start = Date.now();
  let last = NaN;
  /** @param {any} stepCx */
  const step = (stepCx) => {
    if (gen !== view.slideGen) return;
    const elapsed = Date.now() - start;
    const value = getSlideAt({ from, to, elapsed });
    if (value !== last) apply(value);
    last = value;
    if (elapsed >= SLIDE.ms) {
      onDone();
      return;
    }
    stepCx.timer.after(SLIDE.frameMs, step);
  };
  step(cx);
};

// Collapse or expand: the other child shows at once, the canvas holds its width at rest, the stack
// steps to its new width.
/** @param {{ view: any, gen: number, cx: any, size: Size, end: () => void }} params */
const slideSide = ({ view, gen, cx, size, end }) => {
  const plan = getSideSlide({ layout: layout(), isCollapsed: readStore("collapsed") === true, sidebarPx: Number(readStore("sidePx")), size });
  if (!plan) {
    end();
    return;
  }
  run("layout.resize", { id: NODE.canvas, px: plan.pin });
  run("layout.select", { stack: SIDE_STACK.id, child: plan.child });
  animate({ view, gen, cx, from: plan.from, to: plan.to, apply: (px) => run("layout.resize", { id: SIDE_STACK.id, px }), onDone: end });
};

// The spacer in front of the right island at an offset from the island's rest place.
/** @param {{ offset: number, spacing: number }} params */
const placeSpacer = ({ offset, spacing }) => {
  const at = getSpacerAt({ offset, spacing });
  const node = findNode(layout(), SLIDE.spacer);
  if (!at.isShown) {
    if (node && node.hidden !== true) run("layout.hide", { id: SLIDE.spacer });
    return;
  }
  if (node && node.hidden === true) run("layout.show", { id: SLIDE.spacer });
  run("layout.resize", { id: SLIDE.spacer, px: at.px });
};

// Opening: one write puts the open canvas in, pinned, with the island just past the window's edge
// (io/canvas.js, Grid by file); once it landed, the tiles take the open shape and the island slides in.
/** @param {{ view: any, slide: Slide, gen: number, cx: any, size: Size, end: () => void }} params */
const slideRightIn = ({ view, slide, gen, cx, size, end }) => {
  /** @type {{ from: number, spacing: number } | null} */
  let plan = null;
  syncCanvas({
    isSlide: true,
    decorate: (/** @type {any} */ tree) => {
      const start = getRightOpenStart({ layout: tree, size });
      if (!start) return tree;
      plan = { from: start.from, spacing: start.spacing };
      return start.layout;
    },
  });
  const opened = /** @type {{ from: number, spacing: number } | null} */ (plan);
  if (!opened) {
    end();
    return;
  }
  whenRightLanded({
    view, gen, cx, isOpen: true, onLate: end,
    onLanded: (landedCx) => {
      writeStore({ name: "slide", value: { ...slide, isLaidOpen: true } });
      animate({ view, gen, cx: landedCx, from: opened.from, to: 0, apply: (offset) => placeSpacer({ offset, spacing: opened.spacing }), onDone: end });
    },
  });
};

// Closing: the canvas holds its width, the island slides out, then one write puts the closed
// canvas in; the slide ends once it landed, so the tiles keep the open shape until then.
/** @param {{ view: any, gen: number, cx: any, size: Size }} params */
const slideRightOut = ({ view, gen, cx, size }) => {
  const plan = getRightCloseStart({ layout: layout(), size });
  if (!plan) {
    finish({ view, gen });
    return;
  }
  run("layout.resize", { id: NODE.canvas, px: plan.pin });
  placeSpacer({ offset: plan.spacing, spacing: plan.spacing });
  animate({
    view, gen, cx, from: plan.spacing, to: plan.to,
    apply: (offset) => placeSpacer({ offset, spacing: plan.spacing }),
    onDone: () => {
      syncCanvas({ isSlide: true });
      const done = () => finish({ view, gen, isRewrite: true });
      whenRightLanded({ view, gen, cx, isOpen: false, onLanded: done, onLate: done });
    },
  });
};

// The rest state: the canvas back to its weight, the spacer hidden, the canvas as the store wishes
// (the side's last step put it at its width). isRewrite: the closing's canvas write did all of it.
/** @param {{ view: any, gen: number, isRewrite?: boolean }} params */
const finish = ({ view, gen, isRewrite = false }) => {
  if (gen !== view.slideGen) return;
  writeStore({ name: "slide", value: null });
  if (!isRewrite) {
    const current = layout();
    if (findNode(current, NODE.canvas)?.size?.px !== undefined) run("layout.resize", { id: NODE.canvas, weight: 1 });
    const spacer = findNode(current, SLIDE.spacer);
    if (spacer && spacer.hidden !== true) run("layout.hide", { id: SLIDE.spacer });
  }
  syncCanvas();
};
