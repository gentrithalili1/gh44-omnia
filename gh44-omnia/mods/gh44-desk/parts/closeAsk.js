// The question before a Close ends something (an agent, a team, a selection, a space): what stops,
// Cancel and a red Close. A dialog overlay of gh44-desk ({ part: "closeAsk", ask, action }), opened
// by io/rowActions.js openCloseAsk in place of Herdr's confirm dialog. ↵ runs the lit button (Close
// at first), Tab and ←→ light the other, esc cancels. Close queues its action with isConfirmed, so
// each dialog closes what it says.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, checking } from "herdr";
import { CLOSE_ASK_COPY } from "../model/menus.js";
import { queueRowAction, forgetCloseAsk } from "../io/rowActions.js";
import { button } from "../ui/kit.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { getEscapeKeys } from "./dialogKeys.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {"cancel" | "close"} AskStop */
/** @typedef {{ handle: any, overlay: string | null, title: string, detail: string, action: import("../model/menus.js").MenuAction | null,
 *   stop: AskStop, stages: Record<string, "from" | "to"> }} AskState */

const PANEL_W = 400;
// A long list of names scrolls past this.
const DETAIL_MAX_H = 120;
const STAGE_KEY = "panel";
const CONTEXT = "DeskCloseAsk";
// Tab bound here too: unbound, it is the window's and takes the keyboard out of the dialog.
const KEYS = [
  ...getEscapeKeys({ context: CONTEXT, action: "ask-cancel" }),
  ...["tab", "shift-tab", "left", "right"].map((keystroke) => ({ keystroke, action: "ask-step", context: CONTEXT })),
];

/** @param {any} view @returns {AskState | null} */
const stateOf = (view) => view.closeAskUi ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "closeAsk") return;
  const p = props() ?? {};
  /** @type {AskState} */
  const ask = {
    handle: cx.focus_handle(), overlay: typeof p.overlay === "string" ? p.overlay : null,
    title: String(p.ask?.title ?? ""), detail: String(p.ask?.detail ?? ""), action: p.action ?? null, stop: "close", stages: {},
  };
  view.closeAskUi = ask;
  cx.bind_keys(KEYS);
  ask.handle.focus();
  enter({ stages: ask.stages, key: STAGE_KEY, cx, motion: view.motion });
};

/** @param {{ view: any }} params */
export const close = ({ view }) => {
  forgetCloseAsk(stateOf(view)?.overlay ?? null);
};

/** @param {{ ask: AskState | null, stop: AskStop }} params */
const handleAnswer = ({ ask, stop }) => {
  if (!ask) return;
  forgetCloseAsk(ask.overlay);
  if (ask.overlay) closeOverlay(ask.overlay);
  if (stop === "close" && ask.action) queueRowAction({ ...ask.action, isConfirmed: true });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const ask = stateOf(view);
  const stop = ask?.stop ?? "close";
  let panel = v_flex().id("ask-panel").relative().w(PANEL_W).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_2xl().overflow_hidden()
    .role("alert_dialog").accessibility_label(ask?.title ?? "")
    .child(v_flex().w_full().gap(tokens.space.s3).p(tokens.space.s6)
      .child(div().text_size(tokens.type.md).font_weight(600).text_color(c.text).child(ask?.title ?? ""))
      .child(div().id("ask-detail").w_full().max_h(DETAIL_MAX_H).overflow_y_scroll().text_size(tokens.type.sm).text_color(c.textMuted).child(ask?.detail ?? "")))
    .child(h_flex().w_full().items_center().justify_end().gap(tokens.space.s3).px(tokens.space.s5).py(tokens.space.s4).border_t(1).border_color(c.hairline)
      .child(button({ id: "ask-cancel", ui, label: CLOSE_ASK_COPY.cancel, variant: "ghost", kbdText: "esc", isFocused: stop === "cancel", onClick: () => handleAnswer({ ask, stop: "cancel" }) }))
      .child(button({ id: "ask-close", ui, label: CLOSE_ASK_COPY.close, variant: "danger", kbdText: "↵", onClick: () => handleAnswer({ ask, stop: "close" }) })));
  if (ask) {
    panel = panel.key_context(CONTEXT).track_focus(ask.handle)
      .on_action("ask-cancel", () => handleAnswer({ ask, stop: "cancel" }))
      .on_action("ask-step", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        ask.stop = ask.stop === "close" ? "cancel" : "close";
        cx.notify();
      })
      .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (e.key === "enter" || e.key === "space") handleAnswer({ ask, stop: ask.stop });
      else return;
      cx.stop_propagation();
    });
  }
  const isIn = ask ? isEntered({ stages: ask.stages, key: STAGE_KEY }) : true;
  return div().id("ask-root").size_full().flex().items_center().justify_center()
    .child(pop(div().id("ask-pop").relative().child(panel), { isIn, motion: ui.motion }));
};
