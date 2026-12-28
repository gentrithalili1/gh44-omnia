// The GitHub panel tab's search bar: one box of scope picker | search | Filters with its count, and
// under it, on one line that scrolls sideways, a chip per filter that is on. A chip opens its own
// options; its × turns it off.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { clearGithubFilter } from "../io/github.js";
import { SEARCH_CLEAR_STOP, chipStop, clearStop, getChipField } from "../model/githubFocus.js";
import { hasQueryValue } from "../model/githubQueryText.js";
import { withAlpha } from "../model/tokens.js";
import { getFieldLine, hoverLayer, isHovered, ringLayer, trackHover } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { asStop, getFocusedStop, hasRing } from "./githubFocus.js";
import { highlightedInput } from "./githubSearchText.js";
import { isGithubMenuOpen, toggleGithubMenu, withGithubMenu } from "./githubMenus.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("./github.js").GithubState} GithubState */

export const SEARCH_CONTEXT = "DeskGithubSearch";
// The keys that leave the field for the list; every other key types.
export const SEARCH_KEYS = [
  { keystroke: "down", action: "gh-search-list", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "enter", action: "gh-search-list", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "escape", action: "gh-search-escape", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "tab", action: "gh-search-next", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "shift-tab", action: "gh-search-prev", context: `${SEARCH_CONTEXT} > Input` },
];
const PLACEHOLDER = "Search titles or #";
const NARROW_PLACEHOLDER = "Search";
const SEARCH_LABEL = "Search titles or #number";
const CHIP_H = 22;
const CHIP_MAX_W = 220;
const SEARCH_CLEAR_W = 20;
// Where more chips are past an edge they fade into the panel, in steps: a background here has no gradient.
const FADE = { steps: 8, stepW: 3 };
const SCOPE_MAX_W = 142;
// On a panel narrower than this Filters and the rows' skills drop their words and the scope gives way.
const NARROW_W = 340;
/** @param {GithubState | null} gh */
export const isNarrowPanel = (gh) => gh !== null && gh.width > 0 && gh.width < NARROW_W;
// "Pull requests" whole.
const NARROW_SCOPE_W = 124;

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, isNarrow: boolean }} params */
const scopeButton = ({ gh, ui, view, isNarrow }) => {
  const { tokens, c } = ui;
  const id = "gh-scope";
  const isOn = isHovered({ ui, id }) || isGithubMenuOpen({ gh, kind: "scope" });
  const label = view.activeSet?.name ?? view.scopeLabel;
  const onPress = (/** @type {any} */ cx) => toggleGithubMenu({ gh, kind: "scope", cx });
  return asStop(trackHover(h_flex().id(id).relative().flex_none().h(tokens.size.ctlH).max_w(isNarrow ? NARROW_SCOPE_W : SCOPE_MAX_W).px(tokens.space.s4).gap(tokens.space.s3).items_center()
    .rounded_l(tokens.radius.md - 1).bg(isOn ? c.selected : c.surface).border_r(1).border_color(c.border).cursor_pointer()
    .role("button").accessibility_label(`Which pull requests: ${label}`).tooltip(isNarrow ? label : "Which pull requests")
    .text_size(tokens.type.sm).font_weight(500).text_color(c.text)
    .when(view.activeSet !== null, (/** @type {any} */ b) => b.child(icon({ name: "star", size: tokens.size.iconSm, color: c.crown })))
    .child(div().min_w(0).truncate().child(label))
    .child(icon({ name: "down", size: tokens.size.iconSm, color: c.textSubtle }))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: hasRing({ gh, name: "scope" }), radius: tokens.radius.sm }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPress(cx)), { ui, id }), { gh, name: "scope", onPress });
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, isNarrow: boolean }} params */
const filtersButton = ({ gh, ui, view, isNarrow }) => {
  const { tokens, c } = ui;
  const id = "gh-filters";
  const isOpen = isGithubMenuOpen({ gh, kind: "filters" });
  const isOn = isHovered({ ui, id }) || isOpen;
  const n = view.pickedCount;
  const color = isOn || n > 0 ? c.text : c.textMuted;
  const onPress = (/** @type {any} */ cx) => toggleGithubMenu({ gh, kind: "filters", cx });
  return asStop(trackHover(h_flex().id(id).relative().flex_none().h(tokens.size.ctlH).px(tokens.space.s4).gap(tokens.space.s3).items_center()
    .rounded_r(tokens.radius.md - 1).border_l(1).border_color(c.border).cursor_pointer().when(isOn, (/** @type {any} */ b) => b.bg(c.selected))
    .role("button").accessibility_label(n > 0 ? `Filters, ${n} on` : "Filters").when(isNarrow, (/** @type {any} */ b) => b.tooltip("Filters"))
    .text_size(tokens.type.sm).font_weight(500).text_color(color).whitespace_nowrap()
    .child(icon({ name: "filter", size: tokens.size.icon, color }))
    .when(!isNarrow, (/** @type {any} */ b) => b.child("Filters"))
    .when(n > 0, (/** @type {any} */ b) => b.child(div().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(String(n))))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: hasRing({ gh, name: "filters" }), radius: tokens.radius.sm }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPress(cx)), { ui, id }), { gh, name: "filters", onPress });
};

/** @param {{ gh: GithubState | null, ui: Ui, text: string, isNarrow: boolean, onList: (cx: any) => void, onEscape: (cx: any) => void, onClear: (cx: any) => void, onStep: (step: 1 | -1, cx: any) => void }} params */
const searchField = ({ gh, ui, text, isNarrow, onList, onEscape, onClear, onStep }) => {
  const { tokens, c } = ui;
  const value = gh ? gh.search.value() : text;
  const clearId = "gh-search-clear";
  const isClearHover = isHovered({ ui, id: clearId });
  // The placeholder is drawn here: the field's own paints in the text's color.
  return h_flex().id("gh-search").flex_1().min_w(0).h(tokens.size.ctlH).pl(tokens.space.s4).pr(value === "" ? tokens.space.s4 : tokens.space.s2).gap(tokens.space.s3).items_center().cursor_text()
    .key_context(SEARCH_CONTEXT)
    .on_action("gh-search-list", (/** @type {any} */ _e, /** @type {any} */ cx) => onList(cx))
    .on_action("gh-search-escape", (/** @type {any} */ _e, /** @type {any} */ cx) => onEscape(cx))
    .on_action("gh-search-next", (/** @type {any} */ _e, /** @type {any} */ cx) => onStep(1, cx))
    .on_action("gh-search-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => onStep(-1, cx))
    .on_click(() => gh?.search.focus())
    .child(icon({ name: "search", size: tokens.size.icon, color: c.textSubtle }))
    .child(div().relative().flex_1().min_w(0).overflow_hidden().accessibility_label(SEARCH_LABEL)
      .when(value === "", (/** @type {any} */ b) => b.child(div().absolute().top(0).left(0).w_full().truncate().text_size(tokens.type.sm).text_color(c.textSubtle).child(isNarrow ? NARROW_PLACEHOLDER : PLACEHOLDER)))
      .when(gh !== null, (/** @type {any} */ b) => b.child(hasQueryValue(value) ? highlightedInput({ gh: /** @type {GithubState} */ (gh), ui }) : Input.new(gh?.search).w_full().text_size(tokens.type.sm).text_color(c.text))))
    .when(value !== "", (/** @type {any} */ el) => el.child(asStop(trackHover(div().id(clearId).relative().flex_none().h(SEARCH_CLEAR_W).w(SEARCH_CLEAR_W).flex().items_center().justify_center().rounded(tokens.radius.sm).cursor_pointer()
      .role("button").accessibility_label("Clear search").tooltip("Clear search")
      .child(hoverLayer({ id: `${clearId}-hover`, ui, isOn: isClearHover, color: c.hover, radius: tokens.radius.sm }))
      .child(icon({ name: "x", size: tokens.size.iconSm, color: isClearHover ? c.text : c.textSubtle }))
      .child(ringLayer({ id: `${clearId}-ring`, ui, isOn: hasRing({ gh, name: SEARCH_CLEAR_STOP }), radius: tokens.radius.sm }))
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClear(cx)), { ui, id: clearId }), { gh, name: SEARCH_CLEAR_STOP, onPress: onClear })));
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, chip: GithubView["chips"][number], n: number }} params n: its place on the line. */
const filterChip = ({ gh, ui, view, chip, n }) => {
  const { tokens, c } = ui;
  const id = `gh-chip-${chip.field}`;
  const clearId = `${id}-clear`;
  const radius = tokens.radius.sm;
  const isClearHover = isHovered({ ui, id: clearId });
  const onOpen = (/** @type {any} */ cx) => {
    gh?.chipScroll.scroll_to_item(n);
    toggleGithubMenu({ gh, kind: "chip", field: chip.field, cx });
  };
  const onClear = (/** @type {any} */ cx) => {
    clearGithubFilter(chip.field);
    cx.notify();
  };
  const open = asStop(trackHover(div().id(id).relative().min_w(0).h(CHIP_H).cursor_pointer()
    .role("button").accessibility_label(`${chip.title}: ${chip.text}`)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHovered({ ui, id }) || isGithubMenuOpen({ gh, kind: "chip", field: chip.field }), color: c.selected, radius }))
    .child(h_flex().relative().h_full().min_w(0).items_center().gap(tokens.space.s2).pl(tokens.space.s3).pr(tokens.space.s2).text_size(tokens.type.xs)
      .child(div().flex_none().text_color(c.textMuted).child(`${chip.title}:`))
      .child(div().min_w(0).truncate().text_color(c.text).child(chip.text)))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: hasRing({ gh, name: chipStop(chip.field) }), radius }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onOpen(cx)), { ui, id }), { gh, name: chipStop(chip.field), onPress: onOpen });
  const clear = asStop(trackHover(div().id(clearId).relative().flex_none().h(CHIP_H).w(CHIP_H - tokens.space.s1).flex().items_center().justify_center().cursor_pointer()
    .role("button").accessibility_label(`Clear ${chip.title}`).tooltip(`Clear ${chip.title}`)
    .child(hoverLayer({ id: `${clearId}-hover`, ui, isOn: isClearHover, color: c.selected, radius }))
    .child(icon({ name: "x", size: tokens.size.iconSm, color: isClearHover ? c.text : c.textSubtle }))
    .child(ringLayer({ id: `${clearId}-ring`, ui, isOn: hasRing({ gh, name: clearStop(chip.field) }), radius }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClear(cx)), { ui, id: clearId }), { gh, name: clearStop(chip.field), onPress: onClear });
  return h_flex().id(`${id}-box`).flex_none().max_w(CHIP_MAX_W).h(CHIP_H).rounded(radius).bg(c.surface)
    .child(div().min_w(0).child(withGithubMenu({ gh, ui, view, kind: "chip", field: chip.field, trigger: open })))
    .child(clear);
};

// Over an edge of the chips' line; a press goes through it.
/** @param {{ ui: Ui, isRight: boolean }} params */
const edgeFade = ({ ui, isRight }) => {
  const steps = Array.from({ length: FADE.steps }, (_, i) => div().h_full().w(FADE.stepW).bg(withAlpha({ color: ui.c.island, amount: (isRight ? i + 1 : FADE.steps - i) / FADE.steps })));
  const el = h_flex().absolute().top(0).h_full().children(steps);
  return isRight ? el.right(0) : el.left(0);
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView }} params */
const chipLine = ({ gh, ui, view }) => {
  // As last laid out; the panel draws again after a change of the chips (parts/github.js).
  const scroll = gh?.chipScroll;
  const x = scroll?.offset().x ?? 0;
  const more = scroll ? scroll.content_size().width - scroll.viewport_size().width - x : 0;
  // A chip the keyboard is on is whole on the line, its × at the edge: nothing covers it.
  const isOnChip = Boolean(gh?.isKeyboard) && getChipField(gh ? getFocusedStop(gh) : null) !== null;
  return div().id("gh-chips").relative().w_full().h(CHIP_H)
    .on_scroll_wheel((/** @type {any} */ _e, /** @type {any} */ cx) => cx.notify())
    .child(h_flex().id("gh-chips-line").size_full().overflow_x_scroll().when(gh !== null, (/** @type {any} */ el) => el.track_scroll(scroll)).gap(ui.tokens.space.s2)
      .children(view.chips.map((chip, n) => filterChip({ gh, ui, view, chip, n }))))
    .when(x > 1 && !isOnChip, (/** @type {any} */ el) => el.child(edgeFade({ ui, isRight: false })))
    .when(more > 1 && !isOnChip, (/** @type {any} */ el) => el.child(edgeFade({ ui, isRight: true })));
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, onList: (cx: any) => void, onEscape: (cx: any) => void, onClear: (cx: any) => void, onStep: (step: 1 | -1, cx: any) => void }} params onClear: the field's ×. onStep: Tab from the field. */
export const githubBar = ({ gh, ui, view, onList, onEscape, onClear, onStep }) => {
  const { tokens, c } = ui;
  const isNarrow = isNarrowPanel(gh);
  const bar = h_flex().id("gh-bar").flex_none().w_full().rounded(tokens.radius.md).border(1)
    .border_color(gh?.isSearchFocused ? getFieldLine({ ui, isHover: false, isFocused: true }) : c.border)
    .child(withGithubMenu({ gh, ui, view, kind: "scope", trigger: scopeButton({ gh, ui, view, isNarrow }) }))
    .child(searchField({ gh, ui, text: view.text, isNarrow, onList, onEscape, onClear, onStep }))
    .child(withGithubMenu({ gh, ui, view, kind: "filters", trigger: filtersButton({ gh, ui, view, isNarrow }), isRight: true }));
  return v_flex().id("gh-tools").flex_none().w_full().p(tokens.space.s4 + tokens.space.s1).gap(tokens.space.s3).border_b(1).border_color(c.hairline)
    .child(bar)
    .when(view.chips.length > 0, (/** @type {any} */ el) => el.child(chipLine({ gh, ui, view })));
};
