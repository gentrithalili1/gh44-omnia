// The GitHub tab's search field while its text has GitHub qualifiers: their values are tinted. The
// input can't style parts of its text, so it types, selects and shows the caret with its glyphs
// hidden, and the same text is drawn over it in pieces. The input is as wide as its text here, so
// its own scrolling never moves it off the pieces: the whole is moved to follow the caret.
import { div } from "gpui-kit";
import { h_flex, Input } from "gpui-base";
import { settings } from "herdr";
import { getCaretIndex, getQueryPieces, getTextOffset } from "../model/githubQueryText.js";
import { withAlpha } from "../model/tokens.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("./github.js").GithubState} GithubState */
// In layout points, as last laid out: the caret's place in the text, the text's and the field's width, and how far the text is moved; the selection and the caret's index in the text as last drawn.
/** @typedef {{ caret: number, text: number, field: number, offset: number, range: import("../model/githubQueryText.js").TextRange, index: number }} SearchBox */

const NBSP = "\u00a0";
const CARET_ROOM = 6;
const CARET_W = 1;

/** @returns {SearchBox} */
export const makeSearchBox = () => ({ caret: 0, text: 0, field: 0, offset: 0, range: { start: 0, end: 0 }, index: 0 });

// GPUI drops a space at a text's edge.
/** @param {string} text */
const keepSpaces = (text) => text.replace(/ /g, NBSP);

/** @param {{ gh: GithubState, ui: Ui }} params */
export const highlightedInput = ({ gh, ui }) => {
  const { tokens, c } = ui;
  const value = gh.search.value();
  const box = gh.searchBox;
  const hidden = withAlpha({ color: c.island, amount: 0 });
  const range = gh.search.selected_range();
  box.index = getCaretIndex({ range, before: box.range, caret: box.index });
  box.range = range;
  /** @param {"caret" | "text" | "field"} key */
  const measured = (key) => (/** @type {{ width: number }} */ { width }, /** @type {any} */ cx) => {
    const next = width / (Number(settings()?.zoom ?? 1) || 1);
    if (Math.abs(next - box[key]) < 0.5) return;
    box[key] = next;
    cx.notify();
  };
  box.offset = getTextOffset({ ...box, room: CARET_ROOM });
  const line = () => div().absolute().top(0).left(0).h_full().flex().flex_row().items_center().whitespace_nowrap();
  // Each piece stands after a hidden copy of the text before it, so no rounding adds up along the line.
  /** @param {(piece: import("../model/githubQueryText.js").QueryPiece) => any} draw */
  const layer = (draw) => getQueryPieces(value).map((piece) => line()
    .when(piece.start > 0, (/** @type {any} */ el) => el.child(div().flex_none().text_color(hidden).child(keepSpaces(value.slice(0, piece.start)))))
    .child(draw(piece)));
  return div().id("gh-search-box").relative().w_full().h(tokens.size.ctlHSm - tokens.space.s2).overflow_hidden().text_size(tokens.type.sm).on_size_change(measured("field"))
    // The caret moved: the text follows it. What sends no key up is in followSearch (parts/github.js).
    .on_key_up((/** @type {any} */ _e, /** @type {any} */ cx) => cx.notify())
    .child(div().absolute().top(0).left(-box.offset).h_full().min_w_full().flex().flex_row().items_center()
      .children(layer((p) => div().flex_none().rounded(tokens.space.s1).text_color(hidden).when(p.isValue, (/** @type {any} */ el) => el.bg(c.actionTint)).child(keepSpaces(p.text))))
      // Its width is the whole's.
      .child(div().id("gh-search-width").flex_none().whitespace_nowrap().text_color(hidden).mr(CARET_ROOM * 2).on_size_change(measured("text")).child(keepSpaces(value)))
      .child(line().w_full().child(Input.new(gh.search).w_full().text_size(tokens.type.sm).text_color(hidden)))
      .children(layer((p) => div().flex_none().text_color(p.isValue ? c.action : c.text).child(keepSpaces(p.text))))
      .child(line().child(div().id("gh-search-caret").flex_none().min_w(CARET_W).text_color(hidden).on_size_change(measured("caret")).child(keepSpaces(value.slice(0, box.index))))));
};
