// The toast with Undo (desk.js toast, desk.css .b-toast; 05 Q27): a floating part over the status
// bar, bottom left. One toast at a time from omnia.desk.toasts: 5.2s with Undo, 2.6s without. It
// fades in and rises 6px (A6) and fades out the same way inside the panel Herdr draws for a
// floating block; the Undo button and ⌘Z (status bar) run its Undo. It draws nothing while no
// toast shows, so Herdr shows no panel.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking } from "herdr";
import { button } from "../ui/kit.js";
import { isEntered, rise } from "../ui/motion.js";
import { getShownToast, getToastLeftMs, getClosedTabText } from "../model/toasts.js";
import { readStore } from "../io/shared.js";
import { dismissToast } from "../io/toasts.js";
import { undoToast } from "../io/undo.js";

/** @typedef {import("../model/toasts.js").Toast} Toast */
/** @typedef {import("../ui/kit.js").Ui} Ui */

// Under `herdr-app check` the part draws this one, so check runs the whole builder.
/** @type {Toast} */
const CHECK_TOAST = { id: "check", text: getClosedTabText("Omnia redesign"), undo: { kind: "restoreTab" }, at: 0 };

/** @param {string} id */
const stageKey = (id) => `toast-${id}`;

// Follow the store: a new toast enters and gets its timer, a toast that left the store (its time is
// up, Undo, a newer one) leaves. Each toast has its own stage key, so one leaving never cuts the
// next one's entry short.
/** @param {{ view: any, cx: any, shown: Toast | null, motion: import("../model/motion.js").Motion }} params */
const follow = ({ view, cx, shown, motion }) => {
  if (!cx) return;
  if (shown && shown.id !== view.toast?.id) {
    if (view.toast) delete view.stages[stageKey(view.toast.id)];
    view.toast = shown;
    view.isToastLeaving = false;
    // init's AsyncContext (main.js): a timer from render's own cx never fires (06 change 39).
    const key = stageKey(shown.id);
    view.stages[key] = motion.flipMs > 0 ? "from" : "to";
    view.toastFlip = motion.flipMs > 0 ? cx.timer.after(motion.flipMs, (cx) => {
      if (view.stages[key] !== "from" || view.isToastLeaving) return;
      view.stages[key] = "to";
      cx.notify();
    }) : null;
    view.toastTimer?.cancel();
    view.toastTimer = cx.timer.after(getToastLeftMs({ toast: shown, now: Date.now() }), () => {
      if (view.toast?.id === shown.id) dismissToast(shown.id);
    });
    return;
  }
  if (!shown && view.toast && !view.isToastLeaving) {
    const gone = view.toast;
    view.isToastLeaving = true;
    // Reduced motion: gone at once (leave would notify inside this render).
    if (motion.base <= 0) {
      delete view.stages[stageKey(gone.id)];
      view.toast = null;
      return;
    }
    const key = stageKey(gone.id);
    view.stages[key] = "from";
    view.toastLeave = cx.timer.after(motion.base, (cx) => {
      delete view.stages[key];
      if (view.toast?.id === gone.id) view.toast = null;
      cx.notify();
    });
  }
};

/** @param {{ ui: Ui, toast: Toast, isIn: boolean }} params */
const toastBox = ({ ui, toast, isIn }) => {
  const { tokens, c } = ui;
  // Herdr draws the panel of a floating block (background, border, corners, shadow, 5px above and
  // below): the toast draws its row only, the Undo button's height (06 change 38).
  const box = h_flex().id("toast").relative().h(tokens.size.ctlHSm).max_w(tokens.size.toastMaxW).items_center().gap(tokens.space.s5)
    .pl(tokens.space.s4).pr(toast.undo ? 0 : tokens.space.s4)
    .text_size(tokens.type.sm).text_color(c.text)
    .child(div().min_w(0).truncate().child(toast.text))
    .when(Boolean(toast.undo), (el) => el.child(button({ id: "toast-undo", ui, label: "Undo", size: "slim", onClick: () => undoToast(toast) })))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation());
  return rise(box, { isIn, motion: ui.motion, ms: ui.motion.base, rise: ui.motion.toastRise });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  if (checking()) return toastBox({ ui, toast: CHECK_TOAST, isIn: true });
  const shown = getShownToast({ toasts: readStore("toasts"), now: Date.now() });
  follow({ view, cx: view.asyncCx, shown, motion: ui.motion });
  const toast = view.toast;
  const key = toast ? stageKey(toast.id) : null;
  if (!toast || !key || !(key in view.stages)) return div().id("toast-none");
  return toastBox({ ui, toast, isIn: isEntered({ stages: view.stages, key }) });
};
