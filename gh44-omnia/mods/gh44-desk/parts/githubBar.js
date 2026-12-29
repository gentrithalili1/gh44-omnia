// The GitHub panel tab's search bar: one box of scope picker | search | Filters with its count, and
// under it, on one line that scrolls sideways, a chip per filter that is on. A chip opens its own
// options; its × turns it off.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { clearGithubFilter } from "../io/github.js";
import { SEARCH_CLEAR_STOP, chipStop, clearStop, getChipField } from "../model/githubFocus.js";
import { hasQueryValue } from "../model/githubQueryText.js";
import { getFieldLine, hoverLayer, isHovered, ringLayer, trackHover } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { asStop, getFocusedStop, hasRing } from "./githubFocus.js";
import { chipLine, filterChip } from "./filterChips.js";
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
const SEARCH_CLEAR_W = 20;
const SCOPE_MAX_W = 142;
// On a panel narrower than this Filters drops its word and the scope gives way.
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
const githubChip = ({ gh, ui, view, chip, n }) => {
  const { field, title, text } = chip;
  const onOpen = (/** @type {any} */ cx) => {
    gh?.chipScroll.scroll_to_item(n);
    toggleGithubMenu({ gh, kind: "chip", field, cx });
  };
  const onClear = (/** @type {any} */ cx) => {
    clearGithubFilter(field);
    cx.notify();
  };
  return filterChip({
    id: `gh-chip-${field}`, ui, title, text, isOpen: isGithubMenuOpen({ gh, kind: "chip", field }), onOpen, onClear,
    ring: hasRing({ gh, name: chipStop(field) }) ? "open" : hasRing({ gh, name: clearStop(field) }) ? "clear" : null,
    asOpen: (el) => asStop(el, { gh, name: chipStop(field), onPress: onOpen }),
    asClear: (el) => asStop(el, { gh, name: clearStop(field), onPress: onClear }),
    withMenu: (trigger) => withGithubMenu({ gh, ui, view, kind: "chip", field, trigger }),
  });
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, onList: (cx: any) => void, onEscape: (cx: any) => void, onClear: (cx: any) => void, onStep: (step: 1 | -1, cx: any) => void }} params onClear: the field's ×. onStep: Tab from the field. */
export const githubBar = ({ gh, ui, view, onList, onEscape, onClear, onStep }) => {
  const { tokens, c } = ui;
  const isNarrow = isNarrowPanel(gh);
  const isOnChip = Boolean(gh?.isKeyboard) && getChipField(gh ? getFocusedStop(gh) : null) !== null;
  const bar = h_flex().id("gh-bar").flex_none().w_full().rounded(tokens.radius.md).border(1)
    .border_color(gh?.isSearchFocused ? getFieldLine({ ui, isHover: false, isFocused: true }) : c.border)
    .child(withGithubMenu({ gh, ui, view, kind: "scope", trigger: scopeButton({ gh, ui, view, isNarrow }) }))
    .child(searchField({ gh, ui, text: view.text, isNarrow, onList, onEscape, onClear, onStep }))
    .child(withGithubMenu({ gh, ui, view, kind: "filters", trigger: filtersButton({ gh, ui, view, isNarrow }), isRight: true }));
  return v_flex().id("gh-tools").flex_none().w_full().p(tokens.space.s4 + tokens.space.s1).gap(tokens.space.s3).border_b(1).border_color(c.hairline)
    .child(bar)
    .when(view.chips.length > 0, (/** @type {any} */ el) => el.child(chipLine({
      id: "gh-chips", ui, scroll: gh?.chipScroll ?? null, behind: c.island, hasFade: !isOnChip, chips: view.chips.map((chip, n) => githubChip({ gh, ui, view, chip, n })),
    })));
};
