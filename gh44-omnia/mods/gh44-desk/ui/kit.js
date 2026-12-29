// The control kit: every Desk control at the 03 §4.17 sizes, in the comp's states (hover
// surface-hover, selected surface-active, multi-selected lavender-subtle, keyboard focus a 2px
// lavender ring inside the item). GPUI animates no colors (Q11), so each state is a layer whose
// opacity fades in motion.fast. Presentational only: the part owns state and passes `ui`.
//
//   const ui = makeUi({ pointer: this.pointer, motion: this.motion });   // in render
//   button({ id: "start", ui, label: "Start", variant: "primary", onClick: (cx) => … })
//
// Later slices add builders here by appending only (05 §7 rule 5).
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { getTokens, getAppearance } from "../model/tokens.js";
import { getMotion } from "../model/motion.js";
import { icon } from "./icons.js";
import { fadeIn, crossfade } from "./motion.js";

/** @typedef {ReturnType<typeof getTokens>} Tokens */
/** @typedef {import("../model/motion.js").Motion} Motion */
/** @typedef {{ hovered: string | null }} Pointer */
/** @typedef {{ tokens: Tokens, c: Tokens["color"], motion: Motion, pointer: Pointer, mono: string }} Ui */
/** @typedef {(cx: any) => void} Handler */

// One pointer per part instance: which control the pointer is over.
/** @returns {Pointer} */
export const createPointer = () => ({ hovered: null });

// The render context every builder takes. Tokens follow Herdr's appearance now.
/** @param {{ pointer: Pointer, motion?: Motion }} params @returns {Ui} */
export const makeUi = ({ pointer, motion = getMotion() }) => {
  const s = settings() ?? {};
  const tokens = getTokens({ appearance: getAppearance(s) });
  const mono = typeof s.font === "string" && s.font ? s.font : tokens.font.mono;
  return { tokens, c: tokens.color, motion, pointer, mono };
};

/** @param {{ ui: Ui, id: string }} params */
export const isHovered = ({ ui, id }) => ui.pointer.hovered === id;

// Tracks the pointer over el (which must have an id): redraws this part when it enters or leaves.
/** @template T @param {T} el @param {{ ui: Ui, id: string, onHover?: ((isOn: boolean, cx: any) => void) | null }} params @returns {T} */
export const trackHover = (el, { ui, id, onHover = null }) => /** @type {any} */ (el).on_hover((isOn, cx) => {
  const pointer = ui.pointer;
  const next = isOn ? id : pointer.hovered === id ? null : pointer.hovered;
  onHover?.(isOn, cx);
  if (next === pointer.hovered) return;
  pointer.hovered = next;
  cx.notify();
});

// Round 5 (item 4): state layers switch at once, as Herdr's own lists do, and only a layer that is
// on is built. They used to stay mounted with a 120 ms opacity fade, so every row of every part
// built all of them on every render; dropping that cut Desk's script time per render by about a
// third (docs/redesign/feedback/round-5-perf.md). An off layer is an empty absolute box: callers
// keep their .child(), and it takes no room.
const offLayer = () => div().absolute();

// A fill under an item's content while isOn (A2).
/** @param {{ id: string, ui: Ui, isOn: boolean, color: string, radius: number }} params */
export const hoverLayer = ({ id, isOn, color, radius }) => (isOn
  ? div().id(id).absolute().top(0).left(0).size_full().rounded(radius).bg(color)
  : offLayer());

// The 2px keyboard-focus ring drawn inside the item, so scroll areas never clip it (A11 drop rings too).
/** @param {{ id: string, ui: Ui, isOn: boolean, radius: number, color?: string, width?: number }} params */
export const ringLayer = ({ id, ui, isOn, radius, color = ui.c.focus, width = ui.tokens.size.ring }) => (isOn
  ? div().id(id).absolute().top(0).left(0).size_full().rounded(radius).border(width).border_color(color)
  : offLayer());

// Only the layers that are on, for .children(): a part's busiest rows build no empty box per off layer.
// Same looks as hoverLayer and ringLayer. A fill has a color; a ring is `isRing`.
/** @param {{ ui: Ui, radius: number, layers: { id: string, isOn: boolean, color?: string, isRing?: boolean }[] }} params */
export const litLayers = ({ ui, radius, layers }) => layers.filter((l) => l.isOn).map(({ id, color, isRing = false }) => (isRing
  ? ringLayer({ id, ui, isOn: true, radius, color })
  : hoverLayer({ id, ui, isOn: true, color: color ?? "", radius })));

// The state layers of a list item or control that are on, bottom to top: selected, multi-selected, hover, ring.
/** @param {{ id: string, ui: Ui, radius: number, isHover: boolean, isSelected?: boolean, isMulti?: boolean, isFocused?: boolean, hoverColor?: string }} params */
const stateLayers = ({ id, ui, radius, isHover, isSelected = false, isMulti = false, isFocused = false, hoverColor = ui.c.hover }) => [
  isSelected ? hoverLayer({ id: `${id}-sel`, ui, isOn: true, color: ui.c.selected, radius }) : null,
  isMulti ? hoverLayer({ id: `${id}-multi`, ui, isOn: true, color: ui.c.multiSelected, radius }) : null,
  isHover && !isSelected ? hoverLayer({ id: `${id}-hover`, ui, isOn: true, color: hoverColor, radius }) : null,
  isFocused ? ringLayer({ id: `${id}-ring`, ui, isOn: true, radius }) : null,
].filter((layer) => layer !== null);

// Wires a click (and the pointer cursor) on an interactive element, unless disabled.
/** @template T @param {T} el @param {{ onClick?: Handler | null, isDisabled?: boolean }} params @returns {T} */
const clickable = (el, { onClick = null, isDisabled = false }) => (onClick && !isDisabled
  ? /** @type {any} */ (el).cursor_pointer().on_click((_e, cx) => onClick(cx))
  : el);

// A list row (28px): sidebar rows and group headers, section headers, menu items, settings nav,
// changed files. children sit over the state layers; indent is the left padding.
/**
 * @param {{ id: string, ui: Ui, children: any[], isSelected?: boolean, isMulti?: boolean, isFocused?: boolean,
 *   indent?: number, height?: number, gap?: number, onClick?: Handler | null, tooltip?: string | null }} params
 */
export const row = ({ id, ui, children, isSelected = false, isMulti = false, isFocused = false, indent = ui.tokens.space.s2, height = ui.tokens.size.rowH, gap = ui.tokens.space.s3, onClick = null, tooltip = null }) => {
  const radius = ui.tokens.radius.sm;
  const el = div().id(id).relative().h(height).w_full().flex_none()
    .children(stateLayers({ id, ui, radius, isHover: isHovered({ ui, id }), isSelected, isMulti, isFocused }))
    .child(h_flex().relative().size_full().items_center().gap(gap).pl(indent).pr(ui.tokens.space.s3).min_w(0).children(children));
  const tracked = trackHover(clickable(el, { onClick }), { ui, id });
  return tooltip ? tracked.tooltip(tooltip) : tracked;
};

// A keyboard hint: mono, xs, fg-subtle (base.css kbd).
/** @param {{ ui: Ui, text: string, color?: string }} params */
export const kbd = ({ ui, text, color = ui.c.textSubtle }) => div().flex_none().font_family(ui.mono).text_size(ui.tokens.type.xs).text_color(color).child(text);

const BUTTON_LOOK = {
  default: { bg: "surface", text: "text", hover: "hover" },
  primary: { bg: "actionSolid", text: "onSolid", hover: "onSolid" },
  ghost: { bg: null, text: "textMuted", hover: "hover" },
  danger: { bg: "redSolid", text: "onSolid", hover: "onSolid" },
};
// The primary button's hover: the comp's brightness(1.08), as on-solid at this opacity.
export const PRIMARY_HOVER_OPACITY = 0.08;
export const PRIMARY_KBD_OPACITY = 0.8;

// A button: 28px (sm 24px), radius md, 12px (sm 8px) side padding, sm (sm xs) text at weight 500.
// size "slim" is a plain button held to 24px (desk.css .isl-head .btn, .b-toast
// .btn): sm text and 12px padding kept. variant: default (surface), primary (lavender solid), danger (red solid: it ends something), ghost
// (no fill until hover). Its kbd hint is fg-muted (dialogs remap subtle to muted, desk.css), on a
// primary button on-solid at 0.8 (base.css .btn.primary kbd).
/**
 * @param {{ id: string, ui: Ui, label: string, variant?: "default" | "primary" | "danger" | "ghost", size?: "md" | "sm" | "slim",
 *   iconName?: string | null, kbdText?: string | null, isDisabled?: boolean, isFocused?: boolean, onClick?: Handler | null, tooltip?: string | null }} params
 */
export const button = ({ id, ui, label, variant = "default", size = "md", iconName = null, kbdText = null, isDisabled = false, isFocused = false, onClick = null, tooltip = null }) => {
  const { tokens, c } = ui;
  const look = BUTTON_LOOK[variant] ?? BUTTON_LOOK.default;
  const isSmall = size === "sm";
  const isShort = isSmall || size === "slim";
  const radius = tokens.radius.md;
  const isHover = isHovered({ ui, id }) && !isDisabled;
  const textColor = isDisabled ? c.textDisabled : variant === "ghost" && isHover ? c.text : c[look.text];
  const isSolid = variant === "primary" || variant === "danger";
  const bg = isDisabled || !look.bg ? null : c[look.bg] ?? c.palette[look.bg];
  const [hover] = litLayers({ ui, radius, layers: [{ id: `${id}-hover`, isOn: isHover, color: isSolid ? c.onSolid : c[look.hover] }] });
  if (hover && isSolid) hover.opacity(PRIMARY_HOVER_OPACITY);
  const el = div().id(id).relative().flex_none().h(isShort ? tokens.size.ctlHSm : tokens.size.ctlH).rounded(radius)
    .when(Boolean(bg), (b) => b.bg(bg ?? ""))
    .children([...(hover ? [hover] : []), ...litLayers({ ui, radius, layers: [{ id: `${id}-ring`, isOn: isFocused, isRing: true }] })])
    .child(h_flex().relative().h_full().items_center().gap(tokens.space.s3).px(isSmall ? tokens.space.s4 : tokens.space.s5)
      .text_size(isSmall ? tokens.type.xs : tokens.type.sm).font_weight(500).text_color(textColor).whitespace_nowrap()
      .when(Boolean(iconName), (b) => b.child(icon({ name: iconName ?? "", size: tokens.size.icon, color: textColor })))
      .child(div().child(label))
      .when(Boolean(kbdText), (b) => b.child(isSolid
        ? kbd({ ui, text: kbdText ?? "", color: c.onSolid }).opacity(PRIMARY_KBD_OPACITY)
        : kbd({ ui, text: kbdText ?? "", color: c.textMuted }))));
  const tracked = trackHover(clickable(el, { onClick, isDisabled }), { ui, id });
  return tooltip ? tracked.tooltip(tooltip) : tracked;
};

// The tab row's signals (desk.css .dot-badge, .with-n): a 6px needs dot clear of the icon, or a
// count after it.
/** @typedef {{ kind: "dot" } | { kind: "count", n: number } | null} Badge */

// An icon button: 28px with a 16px icon (tab row), sm 24px with a 14px icon (rows, tiles, island
// heads, dialog heads). isPressed is the toggled look (surface-active, fg). iconSize overrides the
// icon (the tab row's +: 14 in a 28 box); idleColor the resting color (fg-muted in dialogs).
/**
 * @param {{ id: string, ui: Ui, iconName: string, size?: "md" | "sm", isPressed?: boolean, isDisabled?: boolean, isFocused?: boolean,
 *   badge?: Badge, tooltip?: string | null, onClick?: Handler | null, iconSize?: number | null, idleColor?: string | null, ariaLabel?: string | null }} params
 */
export const iconButton = ({ id, ui, iconName, size = "md", isPressed = false, isDisabled = false, isFocused = false, badge = null, tooltip = null, onClick = null, iconSize = null, idleColor = null, ariaLabel = null }) => {
  const { tokens, c } = ui;
  const isSmall = size === "sm";
  const box = isSmall ? tokens.size.ctlHSm : tokens.size.ctlH;
  const radius = tokens.radius.sm;
  const isHover = isHovered({ ui, id }) && !isDisabled;
  const color = isDisabled ? c.textDisabled : isHover || isPressed ? c.text : idleColor ?? c.textSubtle;
  const hasCount = badge?.kind === "count" && badge.n > 0;
  const el = div().id(id).relative().flex_none().h(box).rounded(radius)
    .when(!hasCount, (b) => b.w(box))
    .children(litLayers({ ui, radius, layers: [
      { id: `${id}-pressed`, isOn: isPressed && !isDisabled, color: c.selected },
      { id: `${id}-hover`, isOn: isHover && !isPressed, color: c.hover },
      { id: `${id}-ring`, isOn: isFocused, isRing: true },
    ] }))
    .child(h_flex().relative().h_full().items_center().justify_center().gap(tokens.space.s2)
      .when(hasCount, (b) => b.pl(tokens.space.s3).pr(tokens.space.s3))
      .child(icon({ name: iconName, size: iconSize ?? (isSmall ? tokens.size.icon : tokens.size.iconLg), color }))
      .when(hasCount, (b) => b.child(div().font_family(ui.mono).text_size(tokens.type.xs).text_color(color).child(String(badge?.kind === "count" ? badge.n : "")))))
    .when(badge?.kind === "dot", (b) => b.child(div().absolute().top(3).right(3).size(tokens.size.dotBadge).rounded(tokens.size.dotBadge / 2).bg(c.needs)))
    // An icon-only button names itself for a screen reader (ariaLabel).
    .when(Boolean(ariaLabel), (b) => b.role("button").accessibility_label(ariaLabel ?? ""));
  const tracked = trackHover(clickable(el, { onClick, isDisabled }), { ui, id });
  return tooltip ? tracked.tooltip(tooltip) : tracked;
};

// A segmented control: 28 outside (1px padding and border on bg-subtle), 24 buttons inside.
// options: [{ value, label?, iconName?, tooltip?, ariaLabel? }]; isLabelShown false keeps icons only.
// groupLabel names the group for a screen reader; each option announces its ariaLabel (else its
// label) and whether it is the chosen one.
/**
 * @param {{ id: string, ui: Ui, options: { value: string, label?: string, iconName?: string, tooltip?: string, ariaLabel?: string }[], value: string,
 *   onChange: (value: string, cx: any) => void, isLabelShown?: boolean, groupLabel?: string | null }} params
 */
export const seg = ({ id, ui, options, value, onChange, isLabelShown = true, groupLabel = null }) => {
  const { tokens, c } = ui;
  const radius = tokens.radius.sm;
  return h_flex().id(id).flex_none().p(1).gap(tokens.space.s1).rounded(tokens.radius.md).bg(c.chrome).border(1).border_color(c.hairline)
    .when(groupLabel !== null, (el) => el.role("group").accessibility_label(groupLabel ?? ""))
    .children(options.map((option) => {
      const optionId = `${id}-${option.value}`;
      const isOn = option.value === value;
      const isHover = isHovered({ ui, id: optionId });
      const color = isOn || isHover ? c.text : c.textSubtle;
      const el = div().id(optionId).relative().h(tokens.size.ctlHSm).rounded(radius).cursor_pointer()
        .child(hoverLayer({ id: `${optionId}-on`, ui, isOn, color: c.selected, radius }))
        .child(h_flex().relative().h_full().items_center().gap(tokens.space.s2).px(isLabelShown && option.label ? tokens.space.s4 : tokens.space.s3)
          .text_size(tokens.type.sm).text_color(color).whitespace_nowrap()
          .when(Boolean(option.iconName), (b) => b.child(icon({ name: option.iconName ?? "", size: tokens.size.icon, color })))
          .when(isLabelShown && Boolean(option.label), (b) => b.child(div().child(option.label ?? ""))))
        .on_click((_e, cx) => {
          if (!isOn) onChange(option.value, cx);
        })
        .when(Boolean(option.ariaLabel ?? option.label), (b) => b.role("button").accessibility_label(option.ariaLabel ?? option.label ?? "").aria_selected(isOn));
      const tracked = trackHover(el, { ui, id: optionId });
      return option.tooltip ? tracked.tooltip(option.tooltip) : tracked;
    }));
};

// A switch (A7): 40 × 24 track, surface-active, crossfading to lavender solid when on; a 20px knob
// whose `left` slides 2 → 18 in motion.fast.
/** @param {{ id: string, ui: Ui, isOn: boolean, isDisabled?: boolean, onChange?: ((isOn: boolean, cx: any) => void) | null, tooltip?: string | null }} params */
export const switchControl = ({ id, ui, isOn, isDisabled = false, onChange = null, tooltip = null }) => {
  const { tokens, c, motion } = ui;
  const { switchW, ctlHSm, switchKnob, switchPad } = tokens.size;
  const radius = ctlHSm / 2;
  const knob = div().id(`${id}-knob`).absolute().top(switchPad).left(isOn ? switchW - switchKnob - switchPad : switchPad)
    .size(switchKnob).rounded(switchKnob / 2).bg(isOn ? c.onSolid : c.textMuted);
  const el = div().id(id).relative().flex_none().w(switchW).h(ctlHSm).rounded(radius).bg(c.selected)
    .when(isDisabled, (b) => b.opacity(0.5))
    .child(fadeIn(div().id(`${id}-on`).absolute().top(0).left(0).size_full().rounded(radius).bg(c.actionSolid), { isIn: isOn, motion }))
    .child(motion.fast > 0 ? knob.transition("left", { duration: motion.fast, easing: motion.easing }) : knob);
  const tracked = clickable(el, { onClick: onChange ? (cx) => onChange(!isOn, cx) : null, isDisabled });
  return tooltip ? tracked.tooltip(tooltip) : tracked;
};

// A field's own 1px border color: fieldFocus (neutral) while focused, the blocked line while invalid, border on hover, else the hairline. One border, no
// overlay box: a second rounded line over it showed the fill at the corners.
/** @param {{ ui: Ui, isHover: boolean, isFocused: boolean, isInvalid?: boolean }} params */
export const getFieldLine = ({ ui, isHover, isFocused, isInvalid = false }) => {
  if (isFocused) return ui.c.fieldFocus;
  if (isInvalid) return ui.c.blockedLine;
  return isHover ? ui.c.border : ui.c.hairline;
};

// The field look every select and text input shares: 28px, radius md, border-subtle on bg, border
// on hover, fieldFocus while focused, the blocked line while its value is missing or wrong. Put
// an Input (or a label) inside as children.
/** @param {{ id: string, ui: Ui, children: any[], isFocused?: boolean, isInvalid?: boolean, width?: number | null, onClick?: Handler | null }} params */
export const field = ({ id, ui, children, isFocused = false, isInvalid = false, width = null, onClick = null }) => {
  const { tokens, c } = ui;
  const radius = tokens.radius.md;
  const isHover = isHovered({ ui, id });
  const el = div().id(id).relative().flex_none().h(tokens.size.ctlH).rounded(radius).bg(c.island).border(1).border_color(getFieldLine({ ui, isHover, isFocused, isInvalid }))
    .when(width !== null, (b) => b.w(width ?? 0))
    .child(h_flex().relative().h_full().items_center().gap(tokens.space.s3).px(tokens.space.s4).text_size(tokens.type.sm).text_color(c.text).min_w(0).children(children));
  return trackHover(clickable(el, { onClick }), { ui, id });
};

// A select: the field look with its value and a 12px down chevron; onClick opens the menu.
/** @param {{ id: string, ui: Ui, label: string, isFocused?: boolean, width?: number | null, onClick?: Handler | null }} params */
export const select = ({ id, ui, label, isFocused = false, width = null, onClick = null }) => field({
  id, ui, isFocused, width, onClick,
  children: [
    div().flex_1().min_w(0).truncate().child(label),
    icon({ name: "down", size: ui.tokens.size.iconSm, color: ui.c.textSubtle }),
  ],
});

// A chip: 20px, radius sm, xs text, fg-muted on surface (base.css .chip). Mono for ids and ports.
/** @param {{ ui: Ui, label: string, iconName?: string | null, isMono?: boolean }} params */
export const chip = ({ ui, label, iconName = null, isMono = false }) => {
  const { tokens, c } = ui;
  return h_flex().flex_none().h(tokens.size.chipH).px(tokens.space.s3).gap(tokens.space.s2).items_center().rounded(tokens.radius.sm)
    .bg(c.surface).text_size(tokens.type.xs).text_color(c.textMuted).whitespace_nowrap()
    .when(isMono, (b) => b.font_family(ui.mono))
    .when(Boolean(iconName), (b) => b.child(icon({ name: iconName ?? "", size: tokens.size.iconSm, color: c.textMuted })))
    .child(div().child(label));
};

const TAG_LOOK = {
  needs: { text: "needsText", bg: "needsSubtle" },
  blocked: { text: "blockedText", bg: "blockedSubtle" },
  lead: { text: "text", bg: "selected" },
  neutral: { text: "textMuted", bg: "surface" },
};

// A tag: 18px label, not a control. needs and blocked (reason tags), lead (the Lead mark), neutral
// (space and port chips).
/** @param {{ ui: Ui, label: string, tone?: "needs" | "blocked" | "lead" | "neutral", color?: string | null }} params */
export const tag = ({ ui, label, tone = "neutral", color = null }) => {
  const { tokens, c } = ui;
  const look = TAG_LOOK[tone] ?? TAG_LOOK.neutral;
  return div().flex_none().h(tokens.size.tagH).px(tokens.space.s3).flex().items_center().rounded(tokens.radius.sm)
    .bg(c[look.bg]).text_size(tokens.type.xs).font_weight(500).text_color(color ?? c[look.text]).whitespace_nowrap().child(label);
};

// A count badge (group and tab counts): mono xs fg-subtle, tabular.
/** @param {{ ui: Ui, n: number | string, color?: string }} params */
export const badge = ({ ui, n, color = ui.c.textSubtle }) => div().flex_none().font_family(ui.mono).text_size(ui.tokens.type.xs).text_color(color).child(String(n));

// A dot: 8px circle in a color (status bar machine dot, section color).
const DOT_PX = 8;
/** @param {{ color: string, size?: number }} params */
export const dot = ({ color, size = DOT_PX }) => div().flex_none().size(size).rounded(size / 2).bg(color);

// A 12px chevron that crossfades right ↔ down (A3; the comp rotates it, GPUI cannot).
/** @param {{ id: string, ui: Ui, isOpen: boolean, color?: string, size?: number }} params */
export const chevron = ({ id, ui, isOpen, color = ui.c.textSubtle, size = ui.tokens.size.iconSm }) => crossfade({
  id, isB: isOpen, size, motion: ui.motion,
  a: icon({ name: "right", size, color }),
  b: icon({ name: "down", size, color }),
});

// An island head: 40px, 16px left and 8px right padding, a hairline under it (desk.css .isl-head).
/** @param {{ id: string, ui: Ui, children: any[] }} params */
export const islandHead = ({ id, ui, children }) => h_flex().id(id).flex_none().h(ui.tokens.size.headH).w_full().items_center()
  .gap(ui.tokens.space.s4).pl(ui.tokens.space.s6).pr(ui.tokens.space.s4).border_b(1).border_color(ui.c.hairline).children(children);

// A thin upright line between groups of buttons in a row (the tab row's, before Settings).
/** @param {{ ui: Ui }} params */
export const vline = ({ ui }) => div().flex_none().w(1).h(ui.tokens.size.iconLg).mx(ui.tokens.space.s2).bg(ui.c.border);

// The marks of a picked row: a radio when one of a list is picked, a checkbox when several can be. The
// row around it takes the click and has the role. isFocused: the keyboard is on it.
const MARK = { size: 14, radius: 3, line: 1.5, check: 10, dot: 6 };

/** @typedef {{ ui: Ui, isOn: boolean, isFocused?: boolean }} MarkParams */

/** @param {MarkParams & { radius: number, child: () => any }} params */
const mark = ({ ui, isOn, isFocused = false, radius, child }) => {
  const { c } = ui;
  return div().flex_none().size(MARK.size).flex().items_center().justify_center().rounded(radius)
    .border(MARK.line).border_color(isFocused ? c.focus : isOn ? c.actionSolid : c.textSubtle)
    .when(isOn, (el) => el.bg(c.actionSolid).child(child()));
};

/** @param {MarkParams} params */
export const checkboxMark = (params) => mark({ ...params, radius: MARK.radius, child: () => icon({ name: "check", size: MARK.check, color: params.ui.c.onSolid }) });

/** @param {MarkParams} params */
export const radioMark = (params) => mark({ ...params, radius: MARK.size / 2, child: () => div().size(MARK.dot).rounded(MARK.dot / 2).bg(params.ui.c.onSolid) });
