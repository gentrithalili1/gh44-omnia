// One header for every pane Desk shows (round 6): a pane of the stage's tab block (parts/panehead.js)
// and the paneless card (parts/stagehead.js) draw the same 40px row, as gh44-omnia's pane header
// does: the status glyph, the name (a lead's with the gold Lead pill and its sub agent count, a
// child's as `n · name`), where it works (repo/worktree, then the branch), then a permission's Allow once and Deny
// inline, ⋯ (Herdr's pane menu), zoom and close. The lines from a lead to its sub agents are the links band's (parts/panehead.js),
// which drops into the middle of each sub agent's top edge. A pane that waits on you is outlined
// and washed in ochre. Narrow heads drop the count and the repo, then the branch
// and ⋯, then the worktree (model/paneHead.js getHeadFit); on a mini head the name may shrink to its glyph and a
// waiting pane's zoom gives way too; close stays.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { tag, iconButton, button } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { getHeadFit } from "../model/paneHead.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/paneHead.js").HeadFit} HeadFit */
/** @typedef {import("../model/paneHead.js").HeadPlace} HeadPlace */
/** @typedef {import("../model/permission.js").PendingAsk} PendingAsk */

// The links band's corner radius, the sidebar tree's elbow (R5-T1).
export const LINK_RADIUS = 5;
// A title gives way only on a mini head, past this (about "4 · dir…"): the place and ⋯ go first.
const TITLE_MIN_W = 56;
// A plain pane's program mark.
const PLAIN_ICON = "terminal";

/**
 * @typedef {{
 *   id: string, ui: Ui, fit: HeadFit, state: string | null, title: string, isLeadPill?: boolean, count?: string | null, place?: HeadPlace | null,
 *   isFocused?: boolean, isZoomed?: boolean, isPaneOutlined?: boolean, ask?: PendingAsk | null,
 *   onAnswer?: ((choice: "once" | "deny", cx: any) => void) | null, onMenu?: ((cx: any) => void) | null,
 *   onZoom?: ((cx: any) => void) | null, zoomTooltip?: string, onClose?: ((cx: any) => void) | null, closeTooltip?: string,
 *   logo?: import("../model/logos.js").DeskLogo | null,
 * }} TeamHeadParams
 */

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

// Where the pane works: the repo quiet, its worktree lit (a main checkout's folder with the folder
// mark), then the branch; both truncate when the head is short. The whole path is the tooltip.
/** @param {{ id: string, ui: Ui, place: HeadPlace, fit: HeadFit }} params */
const placeLine = ({ id, ui, place, fit }) => {
  const { tokens, c } = ui;
  const { repo, folder, isWorktree, branch, path } = place;
  const mark = (/** @type {string} */ name) => icon({ name, size: tokens.size.icon, color: c.textSubtle });
  const isBranchShown = branch !== null && fit !== "tight";
  const folderEl = folder === null ? null : h_flex().id(`${id}-folder`).flex_shrink(1).min_w(0).items_center().gap(tokens.space.s3)
    .when(path !== null, (el) => el.tooltip(path))
    .child(mark(isWorktree ? "worktree" : "folder"))
    .child(h_flex().flex_shrink(1).min_w(0)
      .when(repo !== null && fit === "full", (el) => el.child(div().flex_none().text_color(c.textSubtle).child(`${repo}/`)))
      .child(div().flex_shrink(1).min_w(0).truncate().text_color(c.text).child(folder)));
  return h_flex().id(id).flex_shrink(1).min_w(0).items_center().gap(tokens.space.s5).ml(tokens.space.s4)
    .font_family(ui.mono).text_size(tokens.type.sm).text_color(c.textMuted)
    .when(folderEl !== null, (el) => el.child(folderEl))
    .when(isBranchShown, (el) => el.child(h_flex().id(`${id}-branch`).flex_shrink(1).min_w(0).items_center().gap(tokens.space.s3)
      .tooltip(`Branch ${branch}`)
      .child(mark("branch"))
      .child(div().flex_shrink(1).min_w(0).truncate().child(branch))));
};

/** @param {TeamHeadParams} params */
export const teamHead = ({
  id, ui, fit, state, title, logo = null, isLeadPill = false, count = null, place = null, isFocused = true, isZoomed = false, isPaneOutlined = false, ask = null,
  onAnswer = null, onMenu = null, onZoom = null, zoomTooltip = isZoomed ? "Show all panes  ⌘⇧↵" : "Zoom  ⌘⇧↵",
  onClose = null, closeTooltip = "Close",
}) => {
  const { tokens, c } = ui;
  const isNeeds = ask !== null || state === "needs";
  const mark = state === null
    ? icon({ name: PLAIN_ICON, size: tokens.size.icon, color: isFocused ? c.textMuted : c.textSubtle })
    : glyph({ id: `${id}-glyph`, state, tokens, motion: ui.motion, isLabelled: true, logo, role: logo && isLeadPill ? "lead" : "agent" });
  const titleColor = isFocused ? c.text : c.textMuted;
  return h_flex().id(id).relative().size_full().min_w(0).overflow_hidden().items_center().gap(tokens.space.s4)
    .pl(tokens.space.s6).pr(tokens.space.s4)
    .bg(isNeeds ? c.needsSubtle : c.island).border_b(1).border_color(isNeeds ? c.needsLine : c.hairline)
    // The ochre outline of a card that waits on you (the paneless card); a pane of the
    // tab block has its own, on its block in the layout document (io/outline.js).
    .when(isNeeds && !isPaneOutlined, (el) => el.child(div().id(`${id}-needs`).absolute().top(0).left(0).size_full().border(1).border_color(c.needsLine)))
    .child(mark)
    .child(div().flex_shrink(1).min_w(fit === "mini" ? 0 : TITLE_MIN_W).truncate().text_size(tokens.type.base).font_weight(600).text_color(titleColor).child(title))
    .when(isLeadPill, (el) => el.child(tag({ ui, label: "Lead", tone: "crown" })))
    .when(fit === "full" && count !== null && ask === null, (el) => el.child(div().flex_none()
      .text_size(tokens.type.xs).text_color(c.textSubtle).font_family(ui.mono).child(count)))
    .when(fit !== "mini" && place !== null && ask === null, (el) => el.child(placeLine({ id: `${id}-place`, ui, place: /** @type {HeadPlace} */ (place), fit })))
    .child(div().flex_1().min_w(tokens.space.s2))
    .when(ask !== null && onAnswer !== null, (el) => el.child(answerGroup({ id, ui, ask: /** @type {PendingAsk} */ (ask), fit, onAnswer: /** @type {any} */ (onAnswer) })))
    // ⋯, zoom, close.
    .when(onMenu !== null && (fit === "full" || fit === "compact"), (el) => el.child(iconButton({ id: `${id}-menu`, ui, iconName: "more", size: "sm", tooltip: "Pane menu", onClick: (cx) => {
      cx.stop_propagation();
      onMenu?.(cx);
    } })))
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
