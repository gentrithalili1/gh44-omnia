// What the GitHub tab shows while a list has no stored answer: two sections in the shape of the real
// ones (parts/githubLayout.js has the sizes), breathing slowly. One opacity for all of it, turned
// every PULSE_MS, so a beat costs one draw; under reduced motion it stands still.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { transition } from "../ui/motion.js";
import { ACTION_H, DISC_SIZE, GROUP_GAP, GUTTER_W, HEAD_GAP, ICON_GAP, LINE_GAP, LINE_H, ROW_GAP, ROW_H, ROW_PAD } from "./githubLayout.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("./github.js").GithubState} GithubState */

const PULSE_MS = 900;
const DIM = 0.55;
const TITLE_H = 9;
const META_H = 7;
// The button in a narrow panel: its icon and ▾.
const ICON_BUTTON_W = 2 * ACTION_H + 8;
const HEAD = { height: 9, count: 12 };
// Parts of the text column: a title and who and when under it, no two rows alike; head and button: px.
const SECTIONS = [
  { head: 72, rows: [{ title: 0.92, meta: 0.56, button: 128 }, { title: 0.7, meta: 0.68, button: 96 }, { title: 0.84, meta: 0.48, button: 150 }] },
  { head: 104, rows: [{ title: 0.62, meta: 0.6, button: 112 }, { title: 0.88, meta: 0.5, button: 90 }, { title: 0.74, meta: 0.64, button: 136 }, { title: 0.94, meta: 0.44, button: 104 }, { title: 0.66, meta: 0.58, button: 144 }] },
];

// The next beat, asked for by a draw that shows the skeleton; once the list is there no more follow.
/** @param {{ view: any, gh: GithubState, ui: Ui, isLoading: boolean }} params */
export const pulseSkeleton = ({ view, gh, ui, isLoading }) => {
  if (!isLoading || gh.isPulsing || ui.motion.isReduced) return;
  gh.isPulsing = true;
  view.asyncCx.timer.after(PULSE_MS, (/** @type {any} */ cx) => {
    gh.isPulsing = false;
    gh.isSkeletonDim = !gh.isSkeletonDim;
    cx.notify();
  });
};

/** @param {{ gh: GithubState | null, ui: Ui, isNarrow?: boolean }} params isNarrow: the rows' buttons show an icon alone. */
export const githubSkeleton = ({ gh, ui, isNarrow = false }) => {
  const { tokens, c, motion } = ui;
  const bar = (/** @type {{ width: number | string, height: number, color?: string }} */ { width, height, color = c.selected }) => div().w(width).h(height).rounded(height / 2).bg(color);
  const line = (/** @type {any} */ start, /** @type {any} */ text) => h_flex().w_full().h(LINE_H).items_center().gap(ICON_GAP).child(start).child(div().flex_1().min_w(0).child(text));
  const round = () => h_flex().flex_none().w(GUTTER_W).justify_center().child(div().size(DISC_SIZE).rounded(DISC_SIZE / 2).bg(c.selected));
  // One opacity for the whole skeleton, so a beat is one transition.
  const el = v_flex().id("gh-loading").w_full().accessibility_label("Loading pull requests").opacity(gh?.isSkeletonDim && !motion.isReduced ? DIM : 1)
    .children(SECTIONS.flatMap(({ head, rows }, i) => [
      h_flex().w_full().h(tokens.size.rowH).mt(i === 0 ? 0 : GROUP_GAP - ROW_GAP).mb(HEAD_GAP).px(tokens.space.s2).items_center().gap(tokens.space.s4)
        .child(bar({ width: head, height: HEAD.height })).child(bar({ width: HEAD.count, height: HEAD.height })),
      ...rows.map(({ title, meta, button }) => h_flex().w_full().h(ROW_H).mb(ROW_GAP).px(ROW_PAD.x).items_center().gap(ICON_GAP).rounded(tokens.radius.sm).bg(c.card)
        .child(v_flex().flex_1().min_w(0).gap(LINE_GAP)
          .child(line(round(), bar({ width: `${title * 100}%`, height: TITLE_H })))
          .child(line(round(), bar({ width: `${meta * 100}%`, height: META_H }))))
        .child(div().min_w(0).w(isNarrow ? ICON_BUTTON_W : button).h(ACTION_H).rounded(tokens.radius.sm).bg(c.selected))),
    ]));
  return transition(el, { ms: motion.isReduced ? 0 : PULSE_MS, easing: "ease-in-out" });
};
