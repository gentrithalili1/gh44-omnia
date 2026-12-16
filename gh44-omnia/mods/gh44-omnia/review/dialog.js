// The Review tab full screen: the same view in a dialog over the window. Its state is the tab's
// (module scope in view.js), so drafts, decisions and folds carry both ways. Esc closes the box
// being typed in, else the dialog.
import { v_flex, ScrollHandle } from "gpui-base";
import { openOverlay, closeOverlay, props, checking } from "herdr";
import { themeColors } from "../ui.js";
import { setFrame, readPanelSettings } from "../panel-data.js";
import { ReviewView } from "./view.js";

export const REVIEW_DIALOG = "review";
// A share of the window.
const DIALOG_SIZE = { width: 0.92, height: 0.9 };
// The dialog reads and redraws this often; a worktree change reads it at once.
const DIALOG_TICK_MS = 1000;

export const openReviewDialog = () => openOverlay({ mod: "gh44-omnia", kind: "dialog", ...DIALOG_SIZE, props: { dialog: REVIEW_DIALOG } });
export const closeReviewDialog = () => closeOverlay(props().overlay);

export class ReviewDialog {
  /** @param {{ cx: import("gpui-kit").Context }} params */
  constructor({ cx }) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    /** @type {{ review: unknown[] }} */
    this.visible = { review: [] };
    this.view = new ReviewView({ hub: this, isDialog: true });
    this.handle.focus();
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        this.view.tick({ cx, isShown: true });
        cx.notify();
        await cx.sleep(DIALOG_TICK_MS);
      }
    });
  }

  /** @param {import("gpui-kit").KeyEvent} e @param {import("gpui-kit").Context} cx */
  handleKey(e, cx) {
    if (e.key !== "escape") return;
    if (this.view.isTyping()) this.view.handleEscape();
    else closeReviewDialog();
    cx.stop_propagation();
    cx.notify();
  }

  render() {
    const t = themeColors();
    setFrame({ settings: readPanelSettings(), tab: "review" });
    try {
      return v_flex().id("review-dialog").size_full().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(12)
        .track_focus(this.handle).on_key_down((e, cx) => this.handleKey(e, cx))
        .child(this.view.render());
    } finally {
      setFrame(null);
    }
  }
}
