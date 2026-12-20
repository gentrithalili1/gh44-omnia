// The image viewer (round 8, docs/redesign/spikes/clean-images, variant A with the full-window
// viewer): a prompt's pasted images over the whole window. A 40px bar (Image 2 of 3, the file and
// its size, what it belongs to, the zoom, Copy, Show in Finder, Open in Preview, ×), the image
// fitted in the rest (never past its actual size), ← → between the prompt's images, and a strip of
// them at the foot when there are several. space or a click on the image: actual size, scrolled,
// and back to fit; a click beside it closes; esc closes. Opened by io/imageView.js openImageViewer
// as a dialog overlay of gh44-desk ({ part: "imageView", files, at, from }). The panel pops in (A5).
import { div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, checking } from "herdr";
import { iconButton, kbd, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { getViewerFit } from "../model/clean.js";
import { showToast } from "../io/toasts.js";
import {
  loadCleanImage, readCleanImage, copyImage, revealImage, openImageInPreview, forgetImageViewer, closeImageViewer,
} from "../io/imageView.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/imageView.js").CleanImage} CleanImage */
/** @typedef {CleanImage & { status: "ready" }} ReadyImage */
/**
 * The viewer's own state on the view: its overlay, the prompt's image files, the one shown, actual
 * size or fit, and its keyboard stop.
 * @typedef {{ overlay: string | null, files: string[], at: number, from: string, isActual: boolean, handle: any, stages: Record<string, "from" | "to"> }} IvState
 */

const STAGE_KEY = "panel";
const CONTEXT = "DeskImageView";
const KEYS = [
  { keystroke: "left", action: "iv-prev" },
  { keystroke: "right", action: "iv-next" },
  { keystroke: "space", action: "iv-actual" },
  { keystroke: "escape", action: "iv-close" },
  { keystroke: "cmd-c", action: "iv-copy" },
  { keystroke: "cmd-o", action: "iv-preview" },
].map((k) => ({ ...k, context: CONTEXT }));
// Room around the fitted image: beside it the ← → buttons, above and below a margin.
const PAD_X = 64;
const PAD_Y = 24;
// The strip at the foot: each image in a 64 × 44 box, the shown one ringed.
const STRIP = { w: 64, h: 44, ring: 2 };
const FOOT_PAD = 10;
const NAV_W = 36;
// Under `herdr-app check` there is no overlay: one of Desk's own icons stands in.
const CHECK_IMAGE = { status: "ready", file: "check.svg", path: "mods/gh44-desk/ui/icons/image.svg", width: 16, height: 16, points: { width: 16, height: 16 } };

const COPY = {
  /** @param {number} n @param {number} count */
  title: (n, count) => (count > 1 ? `Image ${n} of ${count}` : `Image ${n}`),
  /** @param {number} w @param {number} h */
  size: (w, h) => `${w} × ${h}`,
  loading: "Reading the image…",
  /** @param {string} name */
  gone: (name) => `${name} is gone: pasted images live a day`,
  copy: "Copy image  ⌘C",
  reveal: "Show in Finder",
  preview: "Open in Preview  ⌘O",
  close: "Close  esc",
  prev: "Previous image  ←",
  next: "Next image  →",
  hintImages: "← → images",
  /** @param {boolean} isActual */
  hintSize: (isActual) => (isActual ? "space fit" : "space actual size"),
  hintClose: "esc close",
  /** @param {string} name */
  copied: (name) => `Copied ${name}`,
  /** @param {string} what @param {string} name @param {string} reason */
  failed: (what, name, reason) => `Could not ${what} ${name}: ${reason}`,
  unknownKind: "Copy works for PNG, JPEG, GIF and TIFF images",
};

/** @param {any} view @returns {IvState | null} */
const stateOf = (view) => view.ivUi ?? null;

/** @param {string} file */
const nameOf = (file) => file.split("/").pop() ?? file;

/** @param {IvState} iv @returns {CleanImage | null} */
const readShown = (iv) => {
  const file = iv.files[iv.at];
  if (!file) return null;
  return checking() ? /** @type {CleanImage} */ (CHECK_IMAGE) : readCleanImage(file);
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "imageView") return;
  const p = props() ?? {};
  const files = Array.isArray(p.files) ? p.files.filter((/** @type {unknown} */ f) => typeof f === "string") : [];
  /** @type {IvState} */
  const iv = {
    overlay: typeof p.overlay === "string" ? p.overlay : null, files, at: Math.min(Math.max(0, Number(p.at) || 0), Math.max(0, files.length - 1)),
    from: typeof p.from === "string" ? p.from : "", isActual: false, handle: cx.focus_handle(), stages: {},
  };
  view.ivUi = iv;
  cx.bind_keys(KEYS);
  iv.handle.focus();
  enter({ stages: iv.stages, key: STAGE_KEY, cx, motion: view.motion });
  for (const file of files) {
    cx.spawn(async (/** @type {any} */ cx) => {
      await loadCleanImage(file);
      cx.notify();
    });
  }
};

// The viewer went (esc, ×, a click beside the image): forget its overlay id.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  forgetImageViewer(stateOf(view)?.overlay ?? null);
};

/** @param {IvState | null} iv */
const closeViewer = (iv) => {
  if (!iv?.overlay) {
    closeImageViewer();
    return;
  }
  forgetImageViewer(iv.overlay);
  closeOverlay(iv.overlay);
};

// ── Handlers ──

/** @param {{ view: any, step: number, cx: any }} params */
const handleStep = ({ view, step, cx }) => {
  const iv = stateOf(view);
  if (!iv) return;
  const at = iv.at + step;
  if (at < 0 || at >= iv.files.length) return;
  iv.at = at;
  iv.isActual = false;
  cx.notify();
};

/** @param {{ view: any, at: number, cx: any }} params */
const handleGo = ({ view, at, cx }) => {
  const iv = stateOf(view);
  if (!iv || at === iv.at) return;
  iv.at = at;
  iv.isActual = false;
  cx.notify();
};

/** @param {{ view: any, cx: any }} params */
const handleActual = ({ view, cx }) => {
  const iv = stateOf(view);
  if (!iv || readShown(iv)?.status !== "ready") return;
  iv.isActual = !iv.isActual;
  cx.notify();
};

/** @typedef {"copy" | "reveal" | "preview"} ImageAct */

/** @param {{ view: any, act: ImageAct, cx: any }} params */
const handleAct = ({ view, act, cx }) => {
  const iv = stateOf(view);
  const shown = iv ? readShown(iv) : null;
  if (shown?.status !== "ready") return;
  const name = nameOf(shown.file);
  cx.spawn(async () => {
    const outcome = await runAct({ act, image: shown });
    if (outcome.status === "done") {
      if (act === "copy") showToast({ text: COPY.copied(name) });
      return;
    }
    if (outcome.reason === "unknownKind") showToast({ text: COPY.unknownKind });
    else showToast({ text: COPY.failed(act === "copy" ? "copy" : act === "reveal" ? "show" : "open", name, outcome.reason) });
  });
};

/** @param {{ act: ImageAct, image: ReadyImage }} params */
const runAct = ({ act, image: shown }) => {
  switch (act) {
    case "copy": return copyImage(shown);
    case "reveal": return revealImage(shown);
    case "preview": return openImageInPreview(shown);
    default: {
      /** @type {never} */
      const unknownAct = act;
      throw new Error(`unknown image act: ${unknownAct}`);
    }
  }
};

// ── Pieces ──

/** @param {{ view: any, ui: Ui, iv: IvState, shown: CleanImage | null, zoom: number | null }} params */
const bar = ({ view, ui, iv, shown, zoom }) => {
  const { tokens, c } = ui;
  const isReady = shown?.status === "ready";
  const act = (/** @type {string} */ id, /** @type {string} */ iconName, /** @type {string} */ tooltip, /** @type {ImageAct} */ name) => iconButton({
    id, ui, iconName, size: "sm", idleColor: c.textMuted, tooltip, isDisabled: !isReady, onClick: (cx) => handleAct({ view, act: name, cx }),
  });
  const sep = () => div().flex_none().w(1).h(tokens.size.sep).bg(c.hairline);
  return h_flex().id("iv-bar").flex_none().h(tokens.size.headH).w_full().items_center().gap(tokens.space.s4).pl(tokens.space.s6).pr(tokens.space.s4)
    .bg(c.chrome).border_b(1).border_color(c.hairline)
    .child(div().flex_none().text_size(tokens.type.base).font_weight(600).text_color(c.text).whitespace_nowrap().child(COPY.title(iv.at + 1, iv.files.length)))
    .child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap()
      .child(shown?.status === "ready" ? `${nameOf(shown.file)} · ${COPY.size(shown.width, shown.height)}` : nameOf(iv.files[iv.at] ?? "")))
    .when(iv.from !== "", (/** @type {any} */ el) => el.child(div().min_w(0).truncate().text_size(tokens.type.sm).text_color(c.textMuted).child(iv.from)))
    .child(div().flex_1())
    .when(zoom !== null, (/** @type {any} */ el) => el.child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(`${zoom}%`)))
    .child(sep())
    .child(act("iv-copy", "copy", COPY.copy, "copy"))
    .child(act("iv-reveal", "folder", COPY.reveal, "reveal"))
    .child(act("iv-preview", "external", COPY.preview, "preview"))
    .child(sep())
    .child(iconButton({ id: "iv-close", ui, iconName: "x", size: "sm", idleColor: c.textMuted, tooltip: COPY.close, onClick: () => closeViewer(iv) }));
};

/** @param {{ view: any, ui: Ui, iv: IvState, dir: -1 | 1 }} params */
const navButton = ({ view, ui, iv, dir }) => {
  const isOff = dir < 0 ? iv.at === 0 : iv.at === iv.files.length - 1;
  const side = div().absolute().top(0).bottom(0).flex().items_center();
  const placed = dir < 0 ? side.left(ui.tokens.space.s5) : side.right(ui.tokens.space.s5);
  return placed.when(!isOff, (/** @type {any} */ el) => el.child(div().size(NAV_W).flex().items_center().justify_center().rounded(NAV_W / 2).bg(ui.c.island).border(1).border_color(ui.c.border)
    .child(iconButton({
      id: dir < 0 ? "iv-prev" : "iv-next", ui, iconName: dir < 0 ? "left" : "right", size: "sm", idleColor: ui.c.text,
      tooltip: dir < 0 ? COPY.prev : COPY.next, onClick: (cx) => handleStep({ view, step: dir, cx }),
    }))));
};

/** @param {{ view: any, ui: Ui, iv: IvState, shown: CleanImage | null, area: { width: number, height: number } | null }} params */
const stage = ({ view, ui, iv, shown, area }) => {
  const { tokens, c } = ui;
  const base = div().id("iv-stage").relative().flex_1().min_h(0).w_full();
  if (shown?.status !== "ready") {
    const text = shown?.status === "gone" ? COPY.gone(nameOf(shown.file)) : COPY.loading;
    return base.flex().items_center().justify_center()
      .on_click(() => closeViewer(iv))
      .child(v_flex().items_center().gap(tokens.space.s4).text_size(tokens.type.sm).text_color(c.textSubtle)
        .child(icon({ name: "image", size: tokens.size.iconLg, color: c.textFaint }))
        .child(text))
      .when(iv.files.length > 1, (/** @type {any} */ el) => el.child(navButton({ view, ui, iv, dir: -1 })).child(navButton({ view, ui, iv, dir: 1 })));
  }
  const fit = area ? getViewerFit({ points: shown.points, area }) : { ...shown.points, zoom: 100 };
  const size = iv.isActual ? shown.points : fit;
  // A hairline and a shadow keep a dark screenshot's edge on the dark backdrop.
  const picture = div().id(`iv-img-${iv.at}`).flex_none().w(size.width).h(size.height).overflow_hidden().rounded(tokens.radius.sm)
    .border(1).border_color(c.hairline).shadow_lg().cursor_pointer()
    .child(image(shown.path).size_full())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      handleActual({ view, cx });
    });
  // Actual size scrolls both ways from the image's top left; fit centers it.
  const body = iv.isActual
    ? div().id("iv-scroll").size_full().overflow_scroll().p(PAD_Y).child(picture)
    : div().size_full().flex().items_center().justify_center().px(PAD_X).py(PAD_Y).child(picture);
  return base.on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
    if (iv.isActual) handleActual({ view, cx });
    else closeViewer(iv);
  })
    .child(body)
    .when(iv.files.length > 1, (/** @type {any} */ el) => el.child(navButton({ view, ui, iv, dir: -1 })).child(navButton({ view, ui, iv, dir: 1 })));
};

/** @param {{ view: any, ui: Ui, iv: IvState }} params */
const strip = ({ view, ui, iv }) => {
  const { tokens, c } = ui;
  return h_flex().id("iv-strip").gap(tokens.space.s3).children(iv.files.map((file, i) => {
    const id = `iv-strip-${i}`;
    const shown = checking() ? CHECK_IMAGE : readCleanImage(file);
    const isOn = i === iv.at;
    const isHover = isHovered({ ui, id });
    const scale = shown?.status === "ready" ? Math.min(STRIP.w / shown.width, STRIP.h / shown.height) : 0;
    return trackHover(div().id(id).flex_none().w(STRIP.w).h(STRIP.h).flex().items_center().justify_center().overflow_hidden().rounded(tokens.radius.sm)
      .bg(c.chrome).border(isOn ? STRIP.ring : 1).border_color(isOn ? c.action : isHover ? c.focusLine : c.border).cursor_pointer()
      .opacity(isOn || isHover ? 1 : 0.6)
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleGo({ view, at: i, cx }))
      .child(shown?.status === "ready"
        ? image(shown.path).flex_none().w(Math.round(shown.width * scale)).h(Math.round(shown.height * scale))
        : icon({ name: "image", size: tokens.size.icon, color: c.textFaint })), { ui, id });
  }));
};

/** @param {{ view: any, ui: Ui, iv: IvState }} params */
const foot = ({ view, ui, iv }) => {
  const { tokens, c } = ui;
  const isMany = iv.files.length > 1;
  return h_flex().id("iv-foot").flex_none().w_full().items_center().gap(tokens.space.s6).px(tokens.space.s6).py(FOOT_PAD)
    .bg(c.chrome).border_t(1).border_color(c.hairline)
    .when(isMany, (/** @type {any} */ el) => el.child(strip({ view, ui, iv })))
    .child(div().flex_1())
    .when(isMany, (/** @type {any} */ el) => el.child(kbd({ ui, text: COPY.hintImages })))
    .child(kbd({ ui, text: COPY.hintSize(iv.isActual) }))
    .child(kbd({ ui, text: COPY.hintClose }));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { c } = ui;
  const iv = stateOf(view) ?? (checking()
    ? { overlay: null, files: ["check.svg", "check-2.svg"], at: 0, from: "Your prompt", isActual: false, handle: null, stages: { [STAGE_KEY]: "to" } }
    : null);
  const root = v_flex().id("iv").relative().size_full().bg(c.island);
  if (!iv) return root;
  const shown = readShown(iv);
  // The fitted image's room: the window less the bar, the foot and the padding (legal in render).
  const size = !checking() && typeof window !== "undefined" ? window.viewport_size() : null;
  const footH = iv.files.length > 1 ? STRIP.h + 2 * FOOT_PAD : ui.tokens.size.headH;
  const area = size ? { width: size.width - 2 * PAD_X, height: size.height - ui.tokens.size.headH - footH - 2 * PAD_Y - 2 } : null;
  const zoom = shown?.status === "ready" ? (iv.isActual ? 100 : area ? getViewerFit({ points: shown.points, area }).zoom : 100) : null;
  let panel = root.key_context(CONTEXT)
    .on_action("iv-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ view, step: -1, cx }))
    .on_action("iv-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ view, step: 1, cx }))
    .on_action("iv-actual", (/** @type {any} */ _e, /** @type {any} */ cx) => handleActual({ view, cx }))
    .on_action("iv-close", () => closeViewer(iv))
    .on_action("iv-copy", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAct({ view, act: "copy", cx }))
    .on_action("iv-preview", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAct({ view, act: "preview", cx }));
  if (iv.handle) panel = panel.track_focus(iv.handle);
  return pop(panel
    .child(bar({ view, ui, iv, shown, zoom }))
    .child(stage({ view, ui, iv, shown, area }))
    .child(foot({ view, ui, iv })), { isIn: isEntered({ stages: iv.stages, key: STAGE_KEY }), motion: ui.motion });
};
