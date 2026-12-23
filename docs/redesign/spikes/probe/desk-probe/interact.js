// Interaction probes for slice 0.3 (05 §8): C11 element bounds and the ghost
// morph, C12 a drag that starts in one block and ends in another, and the
// motion primitives Desk maps from the comp's CSS (05 §10).
//
// Parts: "src" (drag rows and a morph tile), "dst" (drop target and morph
// target), "motion" (hover layer, pop, chevron, switch, spinner, reduced
// motion), "ghost" (the full-window overlay the morph opens).
// Every copy logs to <appHome>/hub/desk-probe-<part>-<born>.json through
// view.log, so the spike script reads what happened.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, theme, shared, setShared, settings, openOverlay, closeOverlay, exec, checking } from "herdr";

export const INTERACT_PARTS = new Set(["src", "dst", "motion", "ghost"]);

const FAST_MS = 120;
const BASE_MS = 180;
const SLOW_MS = 260;
const EASE = "ease-out";
const RISE_PX = 4;
const DRAG_KEY = "probe.drag";
const DST_BOX_KEY = "probe.box.dst";
const ROWS = ["row-1", "row-2", "row-3"];
const ICON = (name) => `mods/desk-probe/icons/${name}.svg`;
const FLIP_MS = 16;
const CLOSE_PAD_MS = 80;
const SLOW_FACTOR = 8;
const SWITCH_W = 40;
const SWITCH_H = 24;
const KNOB = 20;
const KNOB_PAD = 2;

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;
const round = (n) => Math.round(n * 10) / 10;
// An element's window box from a pointer event: the origin is position minus
// local_position (unambiguous), the size is bounds' (window points, × zoom).
// bounds.x/y are logged beside it to learn whether they are window or local.
const boxOf = (e) => (e?.bounds && e.local_position
  ? { x: round(e.position.x - e.local_position.x), y: round(e.position.y - e.local_position.y), width: round(e.bounds.width), height: round(e.bounds.height) }
  : null);
const sameBox = (a, b) => Boolean(a && b) && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
const isInside = ({ local, box }) => Boolean(local && box) && local.x >= 0 && local.y >= 0 && local.x < box.width && local.y < box.height;
const fade = (el, { ms, prop = "opacity" }) => (ms > 0 ? el.transition(prop, { duration: ms, easing: EASE }) : el);

export function initInteract(view, cx) {
  view.ix = {
    drag: null,
    tileBox: null,
    rootBox: null,
    dstBox: null,
    hover: false,
    dropped: null,
    counts: { windowMoves: 0, ownMoves: 0, windowUps: 0, ownUps: 0, heldMoves: 0 },
    loggedFirst: {},
    hovered: null,
    popStage: "closed",
    isChevOpen: false,
    isSwitchOn: false,
    isRowLit: false,
    isSlow: false,
    reduced: { plain: null, global: null },
    ghost: null,
    sizes: {},
  };
  if (view.part === "ghost") initGhost(view, cx);
  if (view.part === "motion" && !checking()) {
    cx.spawn(async (cx) => {
      view.ix.reduced = await readReducedMotion();
      await view.log({ event: "reduced-motion", ...view.ix.reduced });
      cx.notify();
    });
  }
}

// Both spellings: lib/context reads the plain domain, the plan names -g.
async function readReducedMotion() {
  const read = async (args) => {
    try {
      const r = await exec("defaults", args);
      return { code: r.code ?? r.status ?? null, out: String(r.stdout ?? "").trim(), err: String(r.stderr ?? "").trim() };
    } catch (error) {
      return { error: String(error) };
    }
  };
  return {
    plain: await read(["read", "com.apple.universalaccess", "reduceMotion"]),
    global: await read(["read", "-g", "com.apple.universalaccess", "reduceMotion"]),
  };
}

function initGhost(view, cx) {
  const p = props() ?? {};
  const duration = Number(p.duration ?? SLOW_MS);
  view.ix.ghost = { box: p.from, to: p.to, zoom: Number(p.zoom ?? 1), duration, opened: Date.now() };
  if (checking()) return;
  void view.log({ event: "ghost-open", from: p.from, to: p.to, zoom: p.zoom, duration });
  // Transitions run on later changes: draw at `from` first, then move to `to`.
  cx.timer.after(FLIP_MS, (cx) => {
    view.ix.ghost.box = p.to;
    view.ix.ghost.flipped = Date.now();
    void view.log({ event: "ghost-flip", after: view.ix.ghost.flipped - view.ix.ghost.opened });
    cx.notify();
  });
  cx.timer.after(FLIP_MS + duration + CLOSE_PAD_MS, () => {
    void view.log({ event: "ghost-close", after: Date.now() - view.ix.ghost.opened, sizes: view.ix.sizes, viewport: readViewport() });
    closeOverlay(p.overlay);
  });
}

export async function handleInteractCommand(view, command, cx) {
  const cut = command.indexOf(":");
  const name = cut < 0 ? command : command.slice(0, cut);
  const arg = cut < 0 ? "" : command.slice(cut + 1);
  const ix = view.ix;
  if (view.part === "src" && name === "morphbox") {
    // "x,y,w,h;x,y,w,h;ms" in layout units (the px a script writes): a morph with no pointer.
    const [a, b, ms] = arg.split(";");
    const toBox = (text) => {
      const [x, y, width, height] = text.split(",").map(Number);
      return { x, y, width, height };
    };
    await openMorphAt(view, { from: toBox(a), to: toBox(b), zoom: 1, duration: Number(ms || SLOW_MS) });
    return;
  }
  if (name === "sizes") {
    await view.log({ event: "sizes", sizes: view.ix.sizes, viewport: readViewport(), zoom: zoomOf() });
    return;
  }
  if (view.part === "src" && name === "morph") {
    await openMorph(view, { duration: arg ? Number(arg) : SLOW_MS });
    return;
  }
  if (view.part !== "motion") return;
  switch (name) {
    case "hover":
      ix.isRowLit = !ix.isRowLit;
      break;
    case "pop":
      togglePop(view, cx);
      break;
    case "popnow":
      // Control: mount straight at the end values. Shows whether a transition plays on mount.
      ix.popStage = ix.popStage === "closed" ? "to" : "closed";
      break;
    case "chev":
      ix.isChevOpen = !ix.isChevOpen;
      break;
    case "switch":
      ix.isSwitchOn = !ix.isSwitchOn;
      break;
    case "slow":
      ix.isSlow = arg ? Number(arg) > 1 : !ix.isSlow;
      ix.slowFactor = arg ? Number(arg) : SLOW_FACTOR;
      break;
    default:
      return;
  }
  await view.log({ event: "motion", command, state: { isRowLit: ix.isRowLit, popStage: ix.popStage, isChevOpen: ix.isChevOpen, isSwitchOn: ix.isSwitchOn, isSlow: ix.isSlow } });
}

async function openMorph(view, { duration }) {
  const from = view.ix.tileBox;
  const to = shared(DST_BOX_KEY) ?? null;
  if (!from || !to) {
    await view.log({ event: "morph-skipped", from, to });
    return;
  }
  await openMorphAt(view, { from, to, zoom: zoomOf(), duration });
}

function openMorphAt(view, { from, to, zoom, duration }) {
  const id = openOverlay({
    mod: "desk-probe",
    props: { part: "ghost", from, to, zoom, duration },
    kind: "window",
    frame: "none",
    at: { x: 0, y: 0 },
    width: 1,
    height: 1,
  });
  return view.log({ event: "morph", id, from, to, zoom, duration });
}

// window.viewport_size(): legal in render and handlers; absent under check.
function readViewport() {
  try {
    return globalThis.window?.viewport_size?.() ?? null;
  } catch (error) {
    return { error: String(error) };
  }
}

// on_size_change reports window px; keep the last of each element for the "sizes" log.
const trackSize = (view, key) => (size) => {
  view.ix.sizes[key] = { width: round(size.width), height: round(size.height) };
};

function togglePop(view, cx) {
  const ix = view.ix;
  if (ix.popStage !== "closed") {
    ix.popStage = "closed";
    return;
  }
  // Mount at the start values, then flip to the end values on the next frame.
  ix.popStage = "from";
  cx.timer.after(FLIP_MS, (cx) => {
    if (ix.popStage !== "from") return;
    ix.popStage = "to";
    cx.notify();
  });
}

const msFor = (view, ms) => (view.ix.isSlow ? ms * (view.ix.slowFactor ?? SLOW_FACTOR) : ms);

export function renderInteract(view) {
  const t = theme();
  switch (view.part) {
    case "src":
      return renderSrc(view, t);
    case "dst":
      return renderDst(view, t);
    case "motion":
      return renderMotion(view, t);
    case "ghost":
      return renderGhost(view, t);
    default:
      throw new Error(`unknown interact part ${view.part}`);
  }
}

// Logs the first event of each kind whole, so the spike sees every field once.
function logFirst(view, kind, e) {
  if (view.ix.loggedFirst[kind]) return;
  view.ix.loggedFirst[kind] = true;
  void view.log({ event: `first-${kind}`, position: e.position, local_position: e.local_position, bounds: e.bounds, pressed_button: e.pressed_button ?? null, zoom: zoomOf() });
}

function renderSrc(view, t) {
  const ix = view.ix;
  const rows = ROWS.map((id) => {
    const isDragged = ix.drag?.id === id;
    return h_flex().id(`src-${id}`).h(30).px(10).items_center().rounded(6).bg(t.raised)
      .opacity(isDragged ? 0.45 : 1)
      .child(div().text_size(12).text_color(t.foreground).child(id))
      .on_mouse_down("left", (e, cx) => {
        ix.drag = { id, x: e.local_position?.x ?? 0, y: e.local_position?.y ?? 0, started: Date.now() };
        setShared(DRAG_KEY, { id, from: "src", at: ix.drag.started });
        void view.log({ event: "drag-start", id, position: e.position, local_position: e.local_position, bounds: e.bounds });
        cx.notify();
      });
  });
  const tile = v_flex().id("src-tile").w(200).h(90).on_size_change(trackSize(view, "tile")).p(8).rounded(8).border(1).border_color(t.border).bg(t.surface)
    .child(div().text_size(12).text_color(t.foreground).child("tile (morph source)"))
    .child(div().text_size(11).text_color(t.muted).child(ix.tileBox ? JSON.stringify(ix.tileBox) : "no box yet: move the pointer"))
    // Any pointer move in the window reports this element's box: keep it for the morph.
    .on_window_mouse_move((e, cx) => {
      const box = boxOf(e);
      logFirst(view, "tile-window-move", e);
      if (sameBox(box, ix.tileBox)) return;
      ix.tileBox = box;
      cx.notify();
    })
    .on_mouse_up("left", (e) => {
      void view.log({ event: "tile-up", position: e.position, local_position: e.local_position, bounds: e.bounds });
      void openMorph(view, { duration: SLOW_MS });
    });
  return v_flex().id("src-root").size_full().on_size_change(trackSize(view, "src")).relative().p(12).gap(8).bg(t.background).overflow_hidden()
    .child(div().text_size(12).font_semibold().text_color(t.foreground).child("src: drag a row into dst; release the tile to morph"))
    .children(rows)
    .child(tile)
    .on_window_mouse_move((e, cx) => {
      if (!ix.drag) return;
      if (e.pressed_button !== "left") {
        void view.log({ event: "drag-cancel", reason: "no left button" });
        ix.drag = null;
        setShared(DRAG_KEY, null);
        cx.notify();
        return;
      }
      ix.drag.x = e.local_position.x;
      ix.drag.y = e.local_position.y;
      cx.notify();
    })
    .on_window_mouse_up("left", (e, cx) => {
      if (!ix.drag) return;
      void view.log({ event: "drag-end", id: ix.drag.id, position: e.position, local_position: e.local_position, ms: Date.now() - ix.drag.started });
      ix.drag = null;
      setShared(DRAG_KEY, null);
      cx.notify();
    })
    .when(Boolean(ix.drag), (el) => el.child(div().absolute().left(ix.drag.x / zoomOf() + 12).top(ix.drag.y / zoomOf() + 8)
      .px(8).py(4).rounded(6).bg(t.popover).border(1).border_color(t.accent).text_size(11).text_color(t.foreground)
      .child(`dragging ${ix.drag.id}`)));
}

function renderDst(view, t) {
  const ix = view.ix;
  const drag = shared(DRAG_KEY) ?? null;
  const c = ix.counts;
  return v_flex().id("dst-root").size_full().on_size_change(trackSize(view, "dst")).relative().p(12).gap(6).bg(t.background).overflow_hidden()
    .child(div().text_size(12).font_semibold().text_color(t.foreground).child("dst: drop target and morph target"))
    .child(div().text_size(11).text_color(t.muted).child(`drag ${drag ? drag.id : "-"} · hover ${ix.hover} · dropped ${ix.dropped ?? "-"}`))
    .child(div().text_size(11).text_color(t.muted).child(`window moves ${c.windowMoves} (held ${c.heldMoves}) · own moves ${c.ownMoves} · window ups ${c.windowUps} · own ups ${c.ownUps}`))
    .child(div().text_size(11).text_color(t.muted).child(`box ${ix.dstBox ? JSON.stringify(ix.dstBox) : "-"}`))
    // Drop ring (A11): a lavender outline layer whose opacity follows the hover.
    .child(fade(div().id("dst-ring").absolute().top(0).left(0).size_full().rounded(8).border(2).border_color(t.accent)
      .opacity(ix.hover && drag ? 1 : 0), { ms: FAST_MS }))
    .on_window_mouse_move((e, cx) => {
      c.windowMoves += 1;
      if (e.pressed_button === "left") c.heldMoves += 1;
      logFirst(view, "dst-window-move", e);
      if (drag && e.pressed_button === "left") logFirst(view, "dst-window-move-during-drag", e);
      const box = boxOf(e);
      if (!sameBox(box, ix.dstBox)) {
        ix.dstBox = box;
        setShared(DST_BOX_KEY, box);
      }
      const isOver = isInside({ local: e.local_position, box: e.bounds });
      if (isOver !== ix.hover) {
        ix.hover = isOver;
        if (drag) void view.log({ event: "drag-hover", id: drag.id, isOver, pressed_button: e.pressed_button ?? null });
        cx.notify();
      }
    })
    .on_mouse_move((e) => {
      c.ownMoves += 1;
      if (drag) logFirst(view, "dst-own-move-during-drag", e);
    })
    .on_mouse_up("left", (e) => {
      c.ownUps += 1;
      void view.log({ event: "dst-own-up", drag: drag?.id ?? null, local_position: e.local_position });
    })
    .on_window_mouse_up("left", (e, cx) => {
      c.windowUps += 1;
      const isOver = isInside({ local: e.local_position, box: e.bounds });
      if (!drag || !isOver) return;
      ix.dropped = drag.id;
      void view.log({ event: "drop", id: drag.id, local_position: e.local_position, ms: Date.now() - drag.at });
      cx.notify();
    });
}

function renderGhost(view, t) {
  const g = view.ix.ghost;
  const b = g.box;
  const z = g.zoom || 1;
  const ghost = ["left", "top", "width", "height"].reduce(
    (el, prop) => el.transition(prop, { duration: g.duration, easing: EASE }),
    div().id("ghost-box").absolute().left(b.x / z).top(b.y / z).w(b.width / z).h(b.height / z)
      .rounded(8).border(2).border_color(t.accent).bg(t.surface).opacity(0.9)
      .child(div().p(8).text_size(12).text_color(t.foreground).child("ghost")),
  );
  return div().id("ghost-root").size_full().relative().on_size_change(trackSize(view, "ghost-root")).child(ghost);
}

function renderMotion(view, t) {
  const ix = view.ix;
  const fast = msFor(view, FAST_MS);
  const base = msFor(view, BASE_MS);
  const label = (text) => div().text_size(11).text_color(t.muted).child(text);

  // A2 hover layer: an absolute fill whose opacity follows the pointer (or the "hover" command).
  const hoverRow = (id) => {
    const isLit = ix.hovered === id || (id === "h1" && ix.isRowLit);
    return h_flex().id(`row-${id}`).relative().h(28).w(220).px(10).items_center().rounded(6)
      .child(fade(div().id(`layer-${id}`).absolute().top(0).left(0).size_full().rounded(6).bg(t.hover).opacity(isLit ? 1 : 0), { ms: fast }))
      .child(div().relative().text_size(12).text_color(t.foreground).child(`hover layer ${id}`))
      .on_hover((isHovered, cx) => {
        ix.hovered = isHovered ? id : ix.hovered === id ? null : ix.hovered;
        cx.notify();
      });
  };

  // A5 pop: mounted at opacity 0 and top 4, flipped to 1 and 0 on the next frame.
  const isPopShown = ix.popStage !== "closed";
  const isPopTo = ix.popStage === "to";
  const pop = div().id("pop-slot").relative().w(220).h(56)
    .when(isPopShown, (el) => el.child(fade(fade(
      v_flex().id("pop").absolute().left(0).top(isPopTo ? 0 : RISE_PX).w(220).p(8).rounded(8).border(1).border_color(t.border).bg(t.popover)
        .opacity(isPopTo ? 1 : 0)
        .child(div().text_size(12).text_color(t.foreground).child("pop: fade and 4px rise")),
      { ms: base }), { ms: base, prop: "top" })));

  // A3 chevron: right and down chevrons stacked, crossfading.
  const chev = div().id("chev").relative().size(16)
    .child(fade(svg(ICON("chevron-right")).id("chev-r").absolute().size(16).text_color(t.muted).opacity(ix.isChevOpen ? 0 : 1), { ms: fast }))
    .child(fade(svg(ICON("chevron-down")).id("chev-d").absolute().size(16).text_color(t.muted).opacity(ix.isChevOpen ? 1 : 0), { ms: fast }));

  // A7 switch: track as two crossfading layers, knob `left` transition.
  const sw = div().id("switch").relative().w(SWITCH_W).h(SWITCH_H).rounded(SWITCH_H / 2)
    .child(div().absolute().top(0).left(0).size_full().rounded(SWITCH_H / 2).bg(t.selected))
    .child(fade(div().id("switch-on").absolute().top(0).left(0).size_full().rounded(SWITCH_H / 2).bg(t.accent).opacity(ix.isSwitchOn ? 1 : 0), { ms: fast }))
    .child(fade(div().id("knob").absolute().top(KNOB_PAD).left(ix.isSwitchOn ? SWITCH_W - KNOB - KNOB_PAD : KNOB_PAD).size(KNOB).rounded(KNOB / 2)
      .bg(ix.isSwitchOn ? t.solid_foreground : t.muted), { ms: fast, prop: "left" }))
    .on_click((_e, cx) => {
      ix.isSwitchOn = !ix.isSwitchOn;
      cx.notify();
    });

  // A1 working glyph: a static ring plus a spinning arc, at 14px and at 56px.
  const glyph = (size) => div().relative().size(size)
    .child(svg(ICON("ring")).absolute().size(size).text_color(t.border))
    .child(svg(ICON("arc")).absolute().size(size).text_color(t.working).spin(1100));

  const reduced = ix.reduced;
  const fmt = (r) => (r === null ? "reading…" : r.error ? `error ${r.error}` : r.out || r.err || `code ${r.code}`);
  return v_flex().id("motion-root").size_full().p(12).gap(10).bg(t.background).overflow_hidden()
    .child(div().text_size(12).font_semibold().text_color(t.foreground).child(`motion primitives${ix.isSlow ? ` · slow ×${ix.slowFactor ?? SLOW_FACTOR}` : ""}`))
    .child(h_flex().gap(24).items_start()
      .child(v_flex().gap(4).child(label("A2 hover")).child(hoverRow("h1")).child(hoverRow("h2")))
      .child(v_flex().gap(4).child(label("A5 pop")).child(pop))
      .child(v_flex().gap(4).child(label("A3 chevron")).child(chev))
      .child(v_flex().gap(4).child(label("A7 switch")).child(sw))
      .child(v_flex().gap(4).child(label("A1 glyph")).child(h_flex().gap(12).items_center().child(glyph(14)).child(glyph(56)))))
    .child(label(`A19 reduceMotion · plain: ${fmt(reduced.plain)} · -g: ${fmt(reduced.global)}`));
}
