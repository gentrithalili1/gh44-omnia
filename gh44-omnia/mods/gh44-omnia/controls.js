// The control kit: every settings control and dialog piece in one strip language. A control row
// is a strip with its label (and an optional help line) on the left and its control on the right;
// a holder strip adds an icon tile in a tone. Settings show their rows in groups: one card, a line between rows. Presentational only: state lives in the views.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, props, closeOverlay } from "herdr";
import { icon, palette, radioMark, holderLook, isNeutralTone, toAnchor, MONO_FONT, SPINNER_ICON, SPINNER_PERIOD_MS, DISABLED_OPACITY } from "./ui.js";

/** @typedef {ReturnType<typeof div>} Element */

const ROW_MIN_HEIGHT = 34;
const SWITCH_WIDTH = 28;
const SWITCH_HEIGHT = 16;
const SWITCH_KNOB = 12;
// One height for a button, a select and a text field, so a field's Save lines up with it.
const CONTROL_HEIGHT = 28;
const KEY_CELL_SIZE = 22;
// A holder strip's and a dialog header's icon tile.
const TILE_SIZE = 22;
const TILE_GLYPH_SIZE = 12;
const HEADER_TILE_SIZE = 32;
const HEADER_TILE_GLYPH_SIZE = 16;
// A settings group's card: its corners, and one size and side space for every row in it.
const CARD_RADIUS = 8;
const CARD_ROW_MIN_HEIGHT = 44;
const CARD_PADDING = 12;
const ICON_BUTTON_SIZE = 22;
const ICON_BUTTON_GLYPH = 14;
const SEGMENT_HEIGHT = 28;
// A clickable text or button's hover: a touch lighter.
export const HOVER_OPACITY = 0.85;
// A dialog's width: a form, or a long text to read.
export const DIALOG_WIDTH = 560;
export const DIALOG_WIDE_WIDTH = 720;
// A dialog's fact rows (label: value): one label column and one row height.
export const FACT_LABEL_WIDTH = 96;
export const FACT_ROW_HEIGHT = 28;
// What every dialog footer with buttons says on its left.
const ESC_HINT = "Esc to close";

// A dialog's fixed parts, for sizing it to its rows: dialogHeader, each dialogSection's title and padding, dialogFooter.
export const DIALOG_HEADER_HEIGHT = 84;
export const DIALOG_SECTION_CHROME_HEIGHT = 38;
export const DIALOG_FOOTER_HEIGHT = 44;

// A dialog's height: header, body and footer, capped at maxHeight (past it the body scrolls).
/** @param {{ bodyHeight: number, maxHeight: number }} params */
export const toDialogHeight = ({ bodyHeight, maxHeight }) => Math.min(maxHeight, DIALOG_HEADER_HEIGHT + bodyHeight + DIALOG_FOOTER_HEIGHT);

// A bay: a titled group, its name with an optional count, a help line, then its strips.
/** @param {{ title: string, count?: number | null, description?: string | null, children: Element[] }} params */
export const bay = ({ title, count = null, description = null, children }) => {
  const t = theme();
  return v_flex().flex_none().gap(4)
    .child(v_flex().pb(2).gap(2)
      .child(h_flex().gap(6).items_center().text_size(11).font_semibold().text_color(t.muted)
        .child(title.toUpperCase())
        .when(count !== null, (el) => el.child(div().font_family(MONO_FONT).font_normal().text_color(t.dim).child(String(count)))))
      .when(Boolean(description), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(description ?? ""))))
    .children(children);
};

// A group of settings: a bay (without a title: only the card) whose rows share one card, a line
// between them. Every row gets the same height and side space here, so switches and buttons line up.
// Anything that is not a row (a field, chips, a text) goes in a groupCell.
/** @param {{ title?: string | null, count?: number | null, description?: string | null, children: Element[] }} params */
export const settingsGroup = ({ title = null, count = null, description = null, children }) => {
  const t = theme();
  const last = children.length - 1;
  // The card does not clip to its corners, so the end rows round their own (their hover fills them).
  const card = v_flex().flex_none().rounded(CARD_RADIUS).border(1).border_color(t.border).bg(t.canvas)
    .children(children.map((row, i) => div().flex_none().w_full()
      .when(i > 0, (el) => el.border_t(1).border_color(t.border))
      .child(row.w_full().min_h(CARD_ROW_MIN_HEIGHT).px(CARD_PADDING).py(7).border(0).rounded(0).bg(t.canvas)
        .when(i === 0, (el) => el.rounded_t(CARD_RADIUS - 1))
        .when(i === last, (el) => el.rounded_b(CARD_RADIUS - 1)))));
  return title === null ? card : bay({ title, count, description, children: [card] });
};

// What is not a row in a settings group: its parts stacked, with the rows' side space.
/** @param {{ id: string, children: Element[] }} params */
export const groupCell = ({ id, children }) => v_flex().id(`cell-${id}`).gap(6).justify_center().children(children);

// A strip without a holder: label (and help) left, control right. onClick makes the whole row the target.
// help: a line (mono for a path), or lines of its own.
/**
 * @param {{ id: string, label: string | Element, help?: string | Element | null, isHelpMono?: boolean, control?: Element | null, isDisabled?: boolean,
 *   tip?: string | null, onClick?: ((cx: import("gpui-kit").Context) => void) | null }} params
 */
export const controlRow = ({ id, label, help = null, isHelpMono = false, control = null, isDisabled = false, tip = null, onClick = null }) => {
  const t = theme();
  return h_flex().id(`control-${id}`).min_h(ROW_MIN_HEIGHT).flex_none().px(10).py(5).gap(10).items_center().rounded(4)
    .bg(t.popover).border(1).border_color(t.border)
    .when(Boolean(tip), (el) => el.tooltip(tip ?? ""))
    .when(Boolean(onClick) && !isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { onClick?.(cx); cx.notify(); }))
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(typeof label === "string" ? div().truncate().text_size(12).text_color(isDisabled ? t.muted : t.foreground).child(label) : label)
      .when(help !== null && help !== "", (el) => el.child(typeof help === "string" || help === null
        ? div().text_size(11.5).text_color(t.dim).when(isHelpMono, (line) => line.truncate().font_family(MONO_FONT)).child(help ?? "")
        : help)))
    .when(control !== null, (el) => el.child(h_flex().flex_none().gap(6).items_center().child(control)));
};

// A switch: a pill track with a knob on the right when on.
/** @param {{ isOn: boolean, isDisabled?: boolean }} params */
export const switchMark = ({ isOn, isDisabled = false }) => {
  const t = theme();
  return h_flex().w(SWITCH_WIDTH).h(SWITCH_HEIGHT).flex_none().px(2).items_center().rounded(SWITCH_HEIGHT / 2)
    .bg(isOn ? t.accent : t.input).when(isOn, (el) => el.justify_end())
    .when(isDisabled, (el) => el.opacity(DISABLED_OPACITY))
    .child(div().size(SWITCH_KNOB).rounded(SWITCH_KNOB / 2).bg(isOn ? t.accent_foreground : t.muted));
};

// Toggle row. Disabled (the last tab on): dimmed, its help says why.
/**
 * @param {{ id: string, label: string, help?: string | null, isOn: boolean, isDisabled?: boolean,
 *   onToggle: (cx: import("gpui-kit").Context) => void }} params
 */
export const toggleRow = ({ id, label, help = null, isOn, isDisabled = false, onToggle }) => controlRow({
  id, label, help, isDisabled, onClick: onToggle, control: switchMark({ isOn, isDisabled }),
});

// Radio row: one option of a single choice, its dot on the left.
/** @param {{ id: string, label: string, help?: string | null, isOn: boolean, onPick: (cx: import("gpui-kit").Context) => void }} params */
export const radioRow = ({ id, label, help = null, isOn, onPick }) => {
  const t = theme();
  return controlRow({
    id, help, onClick: onPick,
    label: h_flex().gap(8).items_center().text_size(12).text_color(t.foreground).child(radioMark({ t, isOn })).child(label),
  });
};

// A multiselect's closed text: its first pick and how many more, or "None picked".
/** @param {string[]} labels @returns {{ text: string, more: number, isEmpty: boolean }} */
export const getPickedText = (labels) => (labels.length === 0
  ? { text: "None picked", more: 0, isEmpty: true }
  : { text: labels[0], more: labels.length - 1, isEmpty: false });

// An option's mark before its label: a color dot, or a glyph drawn in its color.
/** @typedef {{ kind: "dot", color: string } | { kind: "glyph", text: string, color: string }} OptionMark */
const DOT_SIZE = 10;
const MARK_GLYPH_SIZE = 13;
/** @param {OptionMark} mark */
export const optionMark = (mark) => {
  switch (mark.kind) {
    case "dot": return div().size(DOT_SIZE).flex_none().rounded(DOT_SIZE / 2).border(1).border_color(theme().input).bg(mark.color);
    case "glyph": return div().w(MARK_GLYPH_SIZE).flex_none().flex().justify_center().font_family(MONO_FONT).text_size(MARK_GLYPH_SIZE).text_color(mark.color).child(mark.text);
    default: {
      /** @type {never} */
      const unknownMark = mark;
      return unknownMark;
    }
  }
};

// A select, closed: its value (a multiselect: first pick + "+N") and a chevron. onOpen gets the
// button's box, so the menu opens under it.
/**
 * @param {{ id: string, text: string, more?: number, isEmpty?: boolean, mark?: OptionMark | null,
 *   onOpen: (params: { anchor: import("./ui.js").Anchor | null }) => void }} params
 */
export const selectButton = ({ id, text, more = 0, isEmpty = false, mark = null, onOpen }) => {
  const t = theme();
  /** @type {import("./ui.js").Anchor | null} */
  let anchor = null;
  return h_flex().id(`select-${id}`).h(CONTROL_HEIGHT).max_w(200).px(8).gap(6).flex_none().items_center().rounded(6).border(1).border_color(t.input)
    .bg(t.background).cursor_pointer().hover((s) => s.bg(t.hover))
    .on_mouse_down("left", (e) => { anchor = toAnchor(e); })
    .on_click((_e, cx) => { cx.stop_propagation(); onOpen({ anchor }); })
    .when(mark !== null, (el) => el.child(optionMark(mark ?? { kind: "dot", color: t.input })))
    .child(div().min_w(0).truncate().text_size(12).text_color(isEmpty ? t.dim : t.foreground).child(text))
    .when(more > 0, (el) => el.child(div().flex_none().px(5).rounded(8).bg(t.raised).font_family(MONO_FONT).text_size(11).text_color(t.muted).child(`+${more}`)))
    .child(svg(icon("chevron")).size(12).flex_none().text_color(t.muted));
};

/** @typedef {"primary" | "normal" | "ghost" | "busy" | "danger" | "dangerConfirm" | "disabled"} ButtonVariant */

// A button. busy: a spinner and no click. dangerConfirm: the second click of a two-click danger.
// disabled: a normal button's box with dim text and no click, so it lines up with the buttons beside it.
/** @param {{ id: string, label: string, variant?: ButtonVariant, onClick?: ((cx: import("gpui-kit").Context) => void) | null }} params */
export const button = ({ id, label, variant = "normal", onClick = null }) => {
  const t = theme();
  const danger = palette(t).danger;
  const base = h_flex().id(id).h(CONTROL_HEIGHT).px(10).gap(6).flex_none().items_center().justify_center().rounded(6).border(1).text_size(12).font_medium();
  /** @returns {Element} */
  const styled = () => {
    switch (variant) {
      case "primary": return base.bg(t.accent).border_color(t.accent).text_color(t.accent_foreground);
      case "normal": return base.bg(t.raised).border_color(t.input).text_color(t.foreground);
      // No border color: GPUI leaves the 1px border transparent, so it lines up with the others.
      case "ghost": return base.text_color(t.muted);
      case "busy": return base.bg(t.raised).border_color(t.input).text_color(t.muted)
        .child(svg(SPINNER_ICON).size(12).text_color(t.working).spin(SPINNER_PERIOD_MS));
      case "danger": return base.border_color(danger).text_color(danger);
      case "dangerConfirm": return base.bg(danger).border_color(danger).text_color(t.background);
      // Faded as a whole, so an off button never reads as a normal one beside it.
      case "disabled": return base.bg(t.raised).border_color(t.input).text_color(t.dim).opacity(DISABLED_OPACITY);
      default: {
        /** @type {never} */
        const unknownVariant = variant;
        return unknownVariant;
      }
    }
  };
  const isClickable = variant !== "busy" && variant !== "disabled" && onClick !== null;
  return styled()
    .when(isClickable, (el) => el.cursor_pointer().hover((s) => s.opacity(HOVER_OPACITY)).on_click((_e, cx) => { cx.stop_propagation(); onClick?.(cx); cx.notify(); }))
    .child(label);
};

// A small icon-only button (× to close or remove): dim, lit on hover.
/** @param {{ id: string, tip: string, iconName?: string, onClick: (cx: import("gpui-kit").Context) => void }} params */
export const iconButton = ({ id, tip, iconName = "x", onClick }) => {
  const t = theme();
  return div().id(id).role("button").accessibility_label(tip).tooltip(tip).size(ICON_BUTTON_SIZE).flex_none().flex().items_center().justify_center()
    .rounded(6).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); })
    .child(svg(icon(iconName)).size(ICON_BUTTON_GLYPH));
};

/** @typedef {"fill" | "hug"} SegmentedLayout */

// A segmented choice: one segment per option, the picked one raised. fill: the segments share the
// width; hug: each as wide as its label. Every segment keeps a 1px border (transparent when not
// picked), so picking one moves nothing.
/**
 * @template {string} Id
 * @param {{ id: string, options: { id: Id, label: string, iconName?: string }[], picked: Id, layout?: SegmentedLayout, onPick: (id: Id, cx: import("gpui-kit").Context) => void }} params
 */
export const segmented = ({ id, options, picked, layout = "hug", onPick }) => {
  const t = theme();
  return h_flex().id(id).flex_none().p(2).rounded(8).border(1).border_color(t.border).bg(t.background)
    .when(layout === "fill", (el) => el.w_full())
    .children(options.map((o) => {
      const isOn = o.id === picked;
      return h_flex().id(`${id}-${o.id}`).h(SEGMENT_HEIGHT).px(10).gap(6).items_center().justify_center().rounded(6).border(1).text_size(12)
        .when(layout === "fill", (el) => el.flex_1())
        .when(isOn, (el) => el.bg(t.raised).border_color(t.border).text_color(t.foreground).font_medium())
        .when(!isOn, (el) => el.text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { onPick(o.id, cx); cx.notify(); }))
        .when(Boolean(o.iconName), (el) => el.child(svg(icon(o.iconName ?? "")).size(13).flex_none().text_color(isOn ? t.foreground : t.muted)))
        .child(o.label);
    }));
};

// warning: works, but something failed (a check). off: not running.
/** @typedef {"connected" | "checking" | "rejected" | "warning" | "off"} StatusTone */

// A status's mark: a dot in its tone, a spinner while checking.
/** @param {{ tone: StatusTone }} params @returns {Element} */
export const statusMark = ({ tone }) => {
  const t = theme();
  const colors = palette(t);
  /** @param {string} color */
  const dot = (color) => div().size(7).flex_none().rounded(4).bg(color);
  switch (tone) {
    case "connected": return dot(colors.success);
    case "checking": return svg(SPINNER_ICON).size(12).flex_none().text_color(t.working).spin(SPINNER_PERIOD_MS);
    case "rejected": return dot(colors.danger);
    case "warning": return dot(colors.warning);
    case "off": return dot(t.dim);
    default: {
      /** @type {never} */
      const unknownTone = tone;
      return unknownTone;
    }
  }
};

// A status line: its mark, the text and an optional help line. Also the one look for an error
// (rejected) or a check that failed (warning).
/**
 * @param {{ id: string, tone: StatusTone, text: string, help?: string | Element | null, action?: Element | null, tip?: string | null,
 *   onClick?: ((cx: import("gpui-kit").Context) => void) | null }} params
 */
export const statusLine = ({ id, tone, text, help = null, action = null, tip = null, onClick = null }) => {
  const t = theme();
  const colors = palette(t);
  /** @type {Record<StatusTone, string>} */
  const textColor = { connected: t.foreground, checking: t.foreground, rejected: colors.danger, warning: colors.warning, off: t.muted };
  return controlRow({
    id, help, control: action, tip, onClick,
    label: h_flex().min_w(0).gap(8).items_center().text_size(12).text_color(textColor[tone]).child(statusMark({ tone })).child(div().min_w(0).truncate().child(text)),
  });
};

/** @typedef {"builtIn" | "repo" | "notInstalled" | "notInRepo" | "installed" | "link"} ListTagKind */

// A tag beside a name in a list: built in, a repo's own (its name), not installed, not in repo, a link.
/** @param {{ kind: ListTagKind, text?: string, tip?: string | null, isDim?: boolean }} params */
export const listTag = ({ kind, text = "", tip = null, isDim = false }) => {
  const t = theme();
  /** @returns {Element} */
  const tag = () => {
    switch (kind) {
      case "builtIn": return div().text_color(t.dim).child("built in");
      case "installed": return div().text_color(t.dim).child("installed");
      case "link": return div().text_color(t.dim).child("link");
      case "repo": return div().px(6).h(18).flex().items_center().rounded(4).border(1).border_color(t.border).text_color(isDim ? t.dim : t.muted).child(text);
      case "notInstalled": return div().text_color(palette(t).warning).child("not installed");
      case "notInRepo": return div().text_color(palette(t).warning).child("not in repo");
      default: {
        /** @type {never} */
        const unknownKind = kind;
        return unknownKind;
      }
    }
  };
  return div().flex_none().text_size(11).when(Boolean(tip), (el) => el.tooltip(tip ?? "")).child(tag());
};

// A key cell, idle: the key letter, or a dash with none. Click to type a new one.
/** @param {{ id: string, letter: string | null, tip: string, onClick: (cx: import("gpui-kit").Context) => void }} params */
export const keyCell = ({ id, letter, tip, onClick }) => {
  const t = theme();
  return div().id(id).size(KEY_CELL_SIZE).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
    .border(1).border_color(t.border).bg(t.background).font_family(MONO_FONT).text_size(12).text_color(letter ? t.foreground : t.dim)
    .hover((s) => s.bg(t.hover)).tooltip(tip)
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); })
    .child(letter ?? "–");
};

// A key cell while typing: the input in an accent box. "No key" goes beside it.
/** @param {{ input: Element }} params */
export const keyCellEditing = ({ input }) => {
  const t = theme();
  return div().w(KEY_CELL_SIZE + 4).h(KEY_CELL_SIZE).flex_none().px(4).flex().items_center().rounded(6).border(1).border_color(t.accent).bg(t.background)
    .child(input);
};

// A text field's box: the input, and an optional button joined to its right (a secret's Save).
/** @param {{ id: string, input: Element, isFocused: boolean, iconName?: string | null, trailing?: Element | null }} params */
export const fieldBox = ({ id, input, isFocused, iconName = null, trailing = null }) => {
  const t = theme();
  return h_flex().id(`field-${id}`).h(CONTROL_HEIGHT).flex_none().items_center().rounded(6).border(1).border_color(isFocused ? t.accent : t.input).bg(t.background).overflow_hidden()
    .child(h_flex().flex_1().min_w(0).px(8).gap(6).items_center()
      .when(Boolean(iconName), (el) => el.child(svg(icon(iconName ?? "")).size(13).flex_none().text_color(t.dim)))
      .child(input))
    .when(trailing !== null, (el) => el.child(div().w(1).h_full().bg(t.border)).child(trailing));
};

// A flat action at a field's trailing end, such as Cancel: the field's full height, no border of its own.
/** @param {{ id: string, label: string, onClick: () => void }} params */
export const fieldAction = ({ id, label, onClick }) => {
  const t = theme();
  return h_flex().id(id).h_full().px(10).flex_none().items_center().text_size(12).text_color(t.muted).cursor_pointer()
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(); cx.notify(); })
    .child(label);
};

// A link line, accent, opening a URL.
/** @param {{ id: string, label: string, url: string }} params */
export const linkLine = ({ id, label, url }) => {
  const t = theme();
  return h_flex().id(id).flex_none().px(2).gap(4).items_center().text_size(11.5).text_color(t.accent).cursor_pointer().hover((s) => s.opacity(HOVER_OPACITY))
    .on_click((_e, cx) => cx.open_url(url))
    .child(label);
};

// An icon tile in a tone (a neutral tone: raised, dim glyph).
/** @param {{ tone: string, iconName: string, tip?: string | null, size?: number, glyphSize?: number }} params */
const iconTile = ({ tone, iconName, tip = null, size = TILE_SIZE, glyphSize = TILE_GLYPH_SIZE }) => {
  const look = holderLook({ t: theme(), tone });
  return div().size(size).flex_none().flex().items_center().justify_center().rounded(6).bg(look.bg)
    .when(Boolean(tip), (el) => el.tooltip(tip ?? ""))
    .child(svg(icon(iconName)).size(glyphSize).text_color(look.glyph));
};

// A strip with an icon tile in a tone, a body and a trailing part.
/**
 * @param {{ id: string, tone: string, iconName: string, tip?: string | null, body: Element, trailing?: Element | null,
 *   onClick?: ((cx: import("gpui-kit").Context) => void) | null }} params
 */
export const holderStrip = ({ id, tone, iconName, tip = null, body, trailing = null, onClick = null }) => {
  const t = theme();
  return h_flex().id(`strip-${id}`).min_h(ROW_MIN_HEIGHT).flex_none().px(10).py(5).gap(10).items_center().rounded(4)
    .bg(t.popover).border(1).border_color(t.border)
    .when(Boolean(onClick), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { onClick?.(cx); cx.notify(); }))
    .child(iconTile({ tone, iconName, tip }))
    .child(v_flex().flex_1().min_w(0).gap(3).justify_center().child(body))
    .when(trailing !== null, (el) => el.child(h_flex().flex_none().gap(6).items_center().child(trailing)));
};

// A case's action chip: the main one filled, the rest outlined.
/** @param {{ id: string, label: string, isMain: boolean }} params */
export const actionChip = ({ id, label, isMain }) => {
  const t = theme();
  return div().id(id).h(18).px(6).flex_none().flex().items_center().rounded(4).border(1).text_size(11)
    .when(isMain, (el) => el.bg(t.accent).border_color(t.accent).text_color(t.accent_foreground))
    .when(!isMain, (el) => el.border_color(t.border).text_color(t.muted))
    .child(label);
};

// ---------- dialog shell ----------

// A dialog's header: an icon tile in a tone, a small kicker line, the title and a line under it,
// and × on the right, the dialog's only close button (Esc closes it too).
/**
 * @param {{ tone: string, iconName: string, tip?: string | null, kicker?: string | Element | null, title: string, subtitle?: string | Element | null }} params
 */
export const dialogHeader = ({ tone, iconName, tip = null, kicker = null, title, subtitle = null }) => {
  const t = theme();
  /** @param {string | Element} part */
  const line = (part) => (typeof part === "string" ? div().truncate().text_size(12).text_color(t.dim).child(part) : part);
  return h_flex().flex_none().items_stretch().border_b(1).border_color(t.border)
    .child(h_flex().flex_none().pl(12).items_center()
      .child(iconTile({ tone, iconName, tip, size: HEADER_TILE_SIZE, glyphSize: HEADER_TILE_GLYPH_SIZE })))
    .child(v_flex().flex_1().min_w(0).px(12).py(10).gap(3)
      .when(kicker !== null, (el) => el.child(line(kicker ?? "")))
      .child(div().truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(title))
      .when(subtitle !== null, (el) => el.child(line(subtitle ?? ""))))
    .child(h_flex().flex_none().pt(8).pr(8).items_start()
      .child(iconButton({ id: "dialog-close", tip: "Close", onClick: () => closeOverlay(props().overlay) })));
};

// A dialog section: an uppercase title and its rows.
/** @param {{ id: string, title?: string | null, children: Element[] }} params */
export const dialogSection = ({ id, title = null, children }) => {
  const t = theme();
  return v_flex().id(`section-${id}`).flex_none().px(12).py(10).gap(4).border_b(1).border_color(t.border)
    .when(Boolean(title), (el) => el.child(div().pb(2).text_size(11).font_semibold().text_color(t.muted).child((title ?? "").toUpperCase())))
    .children(children);
};

/** @typedef {"dim" | "warning"} HintTone */

// A dialog footer: [hint · Esc to close] [Cancel or another ghost] [primary]. hint: what the keys
// do or the dialog's state, in its tone; "Esc to close" follows it.
/** @param {{ hint?: string | null, hintTone?: HintTone, buttons: Element[] }} params */
export const dialogFooter = ({ hint = null, hintTone = "dim", buttons }) => {
  const t = theme();
  return h_flex().flex_none().h(DIALOG_FOOTER_HEIGHT).px(12).gap(8).items_center()
    .child(h_flex().flex_1().min_w(0).gap(4).items_center().text_size(11.5).text_color(t.dim)
      .when(Boolean(hint), (el) => el.child(div().min_w(0).truncate().text_color(hintTone === "warning" ? palette(t).warning : t.dim).child(hint ?? "")).child("·"))
      .child(div().flex_none().child(ESC_HINT)))
    .children(buttons);
};

// A dialog's fact row: its label in the label column, then its value.
/** @param {{ id: string, label: string, value: Element }} params */
export const factRow = ({ id, label, value }) => {
  const t = theme();
  return h_flex().id(id).h(FACT_ROW_HEIGHT).flex_none().gap(8).items_center().text_size(12)
    .child(div().w(FACT_LABEL_WIDTH).flex_none().truncate().text_color(t.dim).child(label))
    .child(h_flex().flex_1().min_w(0).gap(8).items_center().child(value));
};

// The tone a case's name takes in text: its tone, or the foreground for a neutral one.
/** @param {{ tone: string }} params */
export const toneText = ({ tone }) => {
  const t = theme();
  return isNeutralTone(tone) ? t.foreground : palette(t)[tone];
};
