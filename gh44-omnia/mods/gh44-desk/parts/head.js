// One header for every pane Desk shows (round 6): a pane of the stage's tab block (parts/panehead.js)
// and the clean or paneless card (parts/stagehead.js) draw the same 40px row, as gh44-omnia's pane header does: the status glyph, the name (a lead's with the
// gold Lead pill, a child's as `n · name`), a quiet line (children · branch · ctx, or age · ctx),
// then a permission's Allow once and Deny inline, ⋯ (Herdr's pane menu), Terminal / Clean, zoom
// and close. The lines from a lead to its sub agents are the links band's (parts/panehead.js),
// which drops into the middle of each sub agent's top edge. A pane that waits on you is outlined
// and washed in ochre. Narrow heads keep only the quiet
// line's first piece and drop the switch's labels, then that piece and ⋯ (model/paneHead.js
// getHeadFit); the switch gives way to a permission's buttons on a tight head and goes on a mini
// one, where the name may shrink to its glyph and a waiting pane's zoom gives way too; close stays.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { tag, seg, iconButton, button } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { getHeadFit } from "../model/paneHead.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/paneHead.js").HeadFit} HeadFit */
/** @typedef {import("../model/permission.js").PendingAsk} PendingAsk */

const MODES = [
  { value: "term", label: "Terminal", iconName: "terminal", tooltip: "Terminal  ⌘\\" },
  { value: "clean", label: "Clean", iconName: "clean", tooltip: "Clean  ⌘\\" },
];
// The links band's corner radius, the sidebar tree's elbow (R5-T1).
export const LINK_RADIUS = 5;
// The back button's name, cut past this many characters.
const BACK_TITLE_MAX = 24;
// A title gives way only on a mini head, past this (about "4 · dir…"): the quiet line and ⋯ go first.
const TITLE_MIN_W = 56;
// A plain pane's program mark.
const PLAIN_ICON = "terminal";

/**
 * @typedef {{
 *   id: string, ui: Ui, fit: HeadFit, state: string | null, title: string, isLeadPill?: boolean, meta?: string[],
 *   isFocused?: boolean, isZoomed?: boolean, isPaneOutlined?: boolean, ask?: PendingAsk | null,
 *   mode?: "term" | "clean" | null, onMode?: ((mode: string, cx: any) => void) | null,
 *   onAnswer?: ((choice: "once" | "deny", cx: any) => void) | null, onMenu?: ((cx: any) => void) | null,
 *   onZoom?: ((cx: any) => void) | null, zoomTooltip?: string, onClose?: ((cx: any) => void) | null, closeTooltip?: string,
 *   back?: HeadLink | null,
 * }} TeamHeadParams
 */
// Round 8 (spike clean-back): a full-width head's way back after a jump, the agent shown before it
// named at the head's start (⌘[ does the same at any width).
/** @typedef {{ title: string, tooltip: string, onClick: (cx: any) => void }} HeadLink */

/** @param {string} title */
const getShortTitle = (title) => (title.length > BACK_TITLE_MAX ? `${title.slice(0, BACK_TITLE_MAX - 1)}…` : title);

// The head's width as a fit, noted by its root on each size change (window points → layout units).
/** @param {{ view: any, el: any }} params */
export const withHeadFit = ({ view, el }) => el.on_size_change(({ width }, cx) => {
  const zoom = Number(settings()?.zoom ?? 1) || 1;
  const fit = getHeadFit(width / zoom);
  if (fit === view.headFit) return;
  view.headFit = fit;
  cx.notify();
});

/** @typedef {"line" | "lit" | "needs"} LinkTone */

// Round 8 item 1: links that show. A sub agent's line in the faint text grey (the tree line's
// border grey barely showed), lavender while it has the keyboard, ochre while it waits on you.
/** @param {{ ui: Ui, tone: LinkTone }} params */
export const getLinkColor = ({ ui, tone }) => (tone === "needs" ? ui.c.needs : tone === "lit" ? ui.c.focus : ui.c.textFaint);

// A permission waiting on this pane: what it asks (wide heads only), Allow once and Deny.
/** @param {{ id: string, ui: Ui, ask: PendingAsk, fit: HeadFit, onAnswer: (choice: "once" | "deny", cx: any) => void }} params */
const answerGroup = ({ id, ui, ask, fit, onAnswer }) => {
  const { tokens, c } = ui;
  // One line, so it truncates inside the 40 px head: a command's `\` line breaks become spaces.
  const detail = [ask.tool, ask.command].filter(Boolean).join(" · ").replace(/\s*\\?\s*\n\s*/g, " ");
  return h_flex().id(`${id}-ask`).flex_shrink(fit === "full" ? 1 : 0).min_w(0).items_center().gap(tokens.space.s3)
    .on_click((_e, cx) => cx.stop_propagation())
    .when(fit === "full", (el) => el
      .child(tag({ ui, label: "Permission", tone: "needs" }))
      .child(div().flex_shrink(1).min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textMuted).child(detail)))
    .child(button({ id: `${id}-once`, ui, label: fit === "tight" || fit === "mini" ? "Allow" : "Allow once", variant: "primary", size: "sm", tooltip: `Allow once: ${detail}`, onClick: (cx) => onAnswer("once", cx) }))
    .child(button({ id: `${id}-deny`, ui, label: "Deny", variant: "ghost", size: "sm", onClick: (cx) => onAnswer("deny", cx) }));
};

/** @param {TeamHeadParams} params */
export const teamHead = ({
  id, ui, fit, state, title, isLeadPill = false, meta = [], isFocused = true, isZoomed = false, isPaneOutlined = false, ask = null,
  mode = null, onMode = null, onAnswer = null, onMenu = null, onZoom = null, zoomTooltip = isZoomed ? "Show all panes  ⌘⇧↵" : "Zoom  ⌘⇧↵",
  onClose = null, closeTooltip = "Close", back = null,
}) => {
  const { tokens, c } = ui;
  const isNeeds = ask !== null || state === "needs";
  const mark = state === null
    ? icon({ name: PLAIN_ICON, size: tokens.size.icon, color: isFocused ? c.textMuted : c.textSubtle })
    : glyph({ id: `${id}-glyph`, state, tokens, motion: ui.motion, isLabelled: true });
  const titleColor = isFocused ? c.text : c.textMuted;
  return h_flex().id(id).relative().size_full().min_w(0).overflow_hidden().items_center().gap(tokens.space.s4)
    .pl(tokens.space.s6).pr(tokens.space.s4)
    .bg(isNeeds ? c.needsSubtle : c.island).border_b(1).border_color(isNeeds ? c.needsLine : c.hairline)
    // The ochre outline of a card that waits on you (the clean card); a pane of the
    // tab block has its own, on its block in the layout document (io/outline.js).
    .when(isNeeds && !isPaneOutlined, (el) => el.child(div().id(`${id}-needs`).absolute().top(0).left(0).size_full().border(1).border_color(c.needsLine)))
    .when(back !== null && fit === "full", (el) => el
      .child(button({ id: `${id}-back`, ui, label: getShortTitle(back?.title ?? ""), variant: "ghost", size: "sm", iconName: "left", tooltip: back?.tooltip ?? null, onClick: (cx) => {
        cx.stop_propagation();
        back?.onClick(cx);
      } }))
      .child(div().flex_none().w(1).h(tokens.space.s6).bg(c.border)))
    .child(mark)
    .child(div().flex_shrink(1).min_w(fit === "mini" ? 0 : TITLE_MIN_W).truncate().text_size(tokens.type.base).font_weight(600).text_color(titleColor).child(title))
    .when(isLeadPill, (el) => el.child(tag({ ui, label: "Lead", tone: "crown" })))
    .when(fit === "full" && meta.length > 0 && ask === null, (el) => el.child(div().flex_shrink(1).min_w(0).truncate()
      .text_size(tokens.type.xs).text_color(c.textSubtle).font_family(ui.mono).child(meta.join(" · "))))
    .when(fit === "compact" && meta.length > 0 && ask === null && !isLeadPill, (el) => el.child(div().flex_none()
      .text_size(tokens.type.xs).text_color(c.textSubtle).font_family(ui.mono).child(meta[0])))
    .child(div().flex_1().min_w(tokens.space.s2))
    .when(ask !== null && onAnswer !== null, (el) => el.child(answerGroup({ id, ui, ask: /** @type {PendingAsk} */ (ask), fit, onAnswer: /** @type {any} */ (onAnswer) })))
    // ⋯ sits left of the switch (round 8): ⋯, Terminal | Clean, zoom, close.
    .when(onMenu !== null && (fit === "full" || fit === "compact"), (el) => el.child(iconButton({ id: `${id}-menu`, ui, iconName: "more", size: "sm", tooltip: "Pane menu", onClick: (cx) => {
      cx.stop_propagation();
      onMenu?.(cx);
    } })))
    // A tight head keeps the switch as two icons, unless Allow once and Deny need the room.
    .when(mode !== null && onMode !== null && (fit === "full" || fit === "compact" || (fit === "tight" && ask === null)), (el) => el.child(seg({
      id: `${id}-mode`, ui, options: MODES, value: mode ?? "term", isLabelShown: fit === "full", groupLabel: "Show as",
      onChange: (value, cx) => {
        cx.stop_propagation();
        onMode?.(value, cx);
      },
    })))
    .child(h_flex().flex_none().items_center().gap(tokens.space.s1)
      // A mini head that waits on you gives zoom's room to Allow and Deny (⌘⇧↵ still zooms).
      .when(onZoom !== null && !(fit === "mini" && ask !== null), (el) => el.child(iconButton({ id: `${id}-zoom`, ui, iconName: isZoomed ? "collapse" : "expand", size: "sm", isPressed: isZoomed, tooltip: zoomTooltip, onClick: (cx) => {
        cx.stop_propagation();
        onZoom?.(cx);
      } })))
      .when(onClose !== null, (el) => el.child(iconButton({ id: `${id}-close`, ui, iconName: "x", size: "sm", tooltip: closeTooltip, onClick: (cx) => {
        cx.stop_propagation();
        onClose?.(cx);
      } }))));
};
