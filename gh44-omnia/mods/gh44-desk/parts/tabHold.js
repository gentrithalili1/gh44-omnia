// Holding a tab's × for TAB_HOLD_MS ends what the tab shows (io/rowActions.js endTab): a red fill
// rises in the × while it is held. A shorter press is the ×'s click, which only closes the tab;
// the pointer leaving the × lets go. The hold is the confirmation, so nothing asks.
import { div } from "gpui-kit";
import { TAB_HOLD_MS } from "../model/tabs.js";
import { enter, isEntered, transition } from "../ui/motion.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/**
 * id: the tab whose × is held; isEnded: the hold ran out, so the release is no click.
 * @typedef {{ id: string | null, isEnded: boolean, task: { cancel: () => void } | null, stages: import("../ui/motion.js").Stages }} TabHold
 */

const FILL_OPACITY = 0.6;

/** @param {any} view @returns {TabHold} */
export const tabHoldOf = (view) => {
  view.tabHold ??= { id: null, isEnded: false, task: null, stages: {} };
  return view.tabHold;
};

// The button came up, or the pointer left the ×.
/** @param {{ state: TabHold, cx: any }} params */
export const cancelHold = ({ state, cx }) => {
  if (state.id === null) return;
  state.task?.cancel();
  state.task = null;
  state.id = null;
  state.stages = {};
  cx.notify();
};

/** @param {{ state: TabHold, id: string, ui: Ui, cx: any, onHeld: () => void }} params */
export const pressHold = ({ state, id, ui, cx, onHeld }) => {
  cancelHold({ state, cx });
  state.id = id;
  state.isEnded = false;
  enter({ stages: state.stages, key: id, cx, motion: ui.motion });
  state.task = cx.timer.after(TAB_HOLD_MS, (/** @type {any} */ cx) => {
    if (state.id !== id) return;
    state.isEnded = true;
    cancelHold({ state, cx });
    onHeld();
  });
  cx.notify();
};

// The click that ends a full hold is no click.
/** @param {TabHold} state */
export const isHoldClick = (state) => {
  const was = state.isEnded;
  state.isEnded = false;
  return was;
};

// The fill, bottom to top over the hold; under reduced motion it is full at once.
/** @param {{ state: TabHold, id: string, ui: Ui }} params */
export const holdFill = ({ state, id, ui }) => {
  const { tokens, c, motion } = ui;
  const size = tokens.size.ctlHSm;
  const height = isEntered({ stages: state.stages, key: id }) ? size : 0;
  const fill = div().id(`tab-hold-${id}`).w_full().h(height).rounded(tokens.radius.sm).bg(c.blocked).opacity(FILL_OPACITY);
  return div().absolute().top(0).left(0).size_full().flex().flex_col().justify_end()
    .child(transition(fill, { ms: motion.isReduced ? 0 : TAB_HOLD_MS - motion.flipMs, easing: "linear", prop: "height" }));
};
