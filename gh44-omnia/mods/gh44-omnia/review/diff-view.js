// The Review tab's diff drawing: an open file's hunks and rows, each change block with its Reject |
// Accept control, the Segmented pair the toolbar shares, and the comment composer and draft cards.
// Rows are hand-drawn, as the Changes mod draws them.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Textarea } from "gpui-base";
import { icon, palette, stop, MONO_FONT, GUTTER, DISABLED_OPACITY } from "../ui.js";
import { button, iconButton } from "../controls.js";
import { isInAnchor, getRowTokens, getOpenLine, toHunkRange } from "./state.js";

/** @typedef {import("./state.js").DiffFile} DiffFile */
/** @typedef {import("./state.js").DiffRow} DiffRow */
/** @typedef {import("./state.js").ChangeBlock} ChangeBlock */
/** @typedef {import("./state.js").CommentAnchor} CommentAnchor */
/** @typedef {import("./state.js").DraftComment} DraftComment */
/** @typedef {import("./state.js").SourceLines} SourceLines */
/** @typedef {import("./state.js").SyntaxToken} SyntaxToken */
/** @typedef {ReturnType<typeof import("./state.js").getSyntaxColors>} SyntaxColors */
/** @typedef {ReturnType<typeof import("../ui.js").themeColors>} Colors */

const HUNK_HEADER_HEIGHT = 26;
const DIFF_ROW_HEIGHT = 20;
const LINE_NO_WIDTH = 38;
const SIGN_WIDTH = 14;
const DIFF_TEXT_SIZE = 11.5;
// A diff row's tint: the theme's green or red at about 12%.
const TINT_ALPHA = "1f";
// A file shows this many diff rows; the rest are counted.
const MAX_FILE_ROWS = 600;
const SEGMENT_HEIGHT = 20;
// A hovered block's tint and outline.
const HOVER_TINT_ALPHA = "33";
// The composer's rows: the accent at about 15%.
const SELECTED_ALPHA = "26";
const COMMENT_TEXT_HEIGHT = 64;
const CHIP_HEIGHT = 20;
const NEW_DOT_SIZE = 6;
// Quick comments: a click fills the comment.
const QUICK_COMMENTS = ["Explain this", "Add a test", "Simpler?", "Better name", "Revert this"];

// A block decided from its control: Accept stages it, Reject discards it.
/** @typedef {(params: { cx: import("gpui-kit").Context, block: ChangeBlock, action: "accept" | "reject" }) => void} DecideHandler */
// The pointer went on or off a block's control.
/** @typedef {(params: { block: ChangeBlock, isHovered: boolean, cx: import("gpui-kit").Context }) => void} BlockHoverHandler */
// A row clicked opens the composer on it; with shift held, it extends the composer's range to it.
/** @typedef {(params: { cx: import("gpui-kit").Context, row: DiffRow, isShift: boolean }) => void} RowClickHandler */
// What shows under a row: its draft cards and the composer.
/** @typedef {(row: DiffRow) => import("gpui-kit").Element[]} BelowRow */
// A hunk header's "Open L<n>": the editor's label, and what opens the file at that line. null: no editor, no control.
/** @typedef {{ label: string, onOpen: (params: { cx: import("gpui-kit").Context, line: number }) => void } | null} OpenHunk */

// The mark of a block new since the last send: the theme's blue.
/** @param {Colors} t */
export const getNewColor = (t) => t.ansi4;

// "n new": a blue pill (a file row) or chip (the toolbar).
/** @param {{ t: Colors, count: number }} params */
export const newPill = ({ t, count }) => div().flex_none().px(6).rounded(8).bg(`${getNewColor(t)}${TINT_ALPHA}`).text_size(10.5).font_medium()
  .text_color(getNewColor(t)).child(`${count} new`);

// A hunk's rows in runs: each change block's rows together, context rows between.
/** @param {DiffRow[]} rows @returns {{ block: number | null, rows: DiffRow[] }[]} */
const groupRows = (rows) => {
  /** @type {{ block: number | null, rows: DiffRow[] }[]} */
  const groups = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && last.block === row.block) last.rows.push(row);
    else groups.push({ block: row.block, rows: [row] });
  }
  return groups;
};

// The Segmented pair: one bordered control, red ✕ on the left, green ✓ on the right, a divider between.
/** @typedef {{ label: string, tip: string, onClick: (cx: import("gpui-kit").Context) => void }} SegmentAction */
/**
 * @param {{ t: Colors, id: string, reject: SegmentAction, accept: SegmentAction, isDisabled: boolean,
 *   onHover?: (isHovered: boolean, cx: import("gpui-kit").Context) => void }} params
 */
export const segmentedPair = ({ t, id, reject, accept, isDisabled, onHover }) => {
  /** @param {{ part: string, action: SegmentAction, iconName: string, color: `#${string}` }} params */
  const segment = ({ part, action, iconName, color }) => h_flex().id(`${id}-${part}`).h(SEGMENT_HEIGHT).px(7).gap(4).items_center()
    .text_size(11.5).text_color(t.foreground).accessibility_label(action.tip).tooltip(action.tip)
    .when(isDisabled, (el) => el.opacity(DISABLED_OPACITY))
    // Hover: the segment's red or green tint, so the side about to act shows.
    .when(!isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(`${color}${TINT_ALPHA}`))
      .on_click((_e, cx) => { cx.stop_propagation(); action.onClick(cx); cx.notify(); }))
    .child(svg(icon(iconName)).size(11).flex_none().text_color(color))
    // An empty label: an icon-only segment (a file row's pair).
    .when(action.label !== "", (el) => el.child(action.label));
  return h_flex().id(id).flex_none().rounded(6).border(1).border_color(t.border).bg(t.raised).shadow_sm().overflow_hidden()
    .when(Boolean(onHover), (el) => el.on_hover((isHovered, cx) => onHover?.(isHovered, cx)))
    .child(segment({ part: "reject", action: reject, iconName: "x", color: palette(t).danger }))
    .child(div().w(1).h(SEGMENT_HEIGHT).bg(t.border))
    .child(segment({ part: "accept", action: accept, iconName: "check", color: palette(t).success }));
};

// An open file's hunks: a header each, then its rows, each change block's rows together with its
// Reject | Accept control on its last row. hoveredBlock: the id of the block whose control the pointer is on.
// selection: the composer's anchor, its rows lit. belowRow: the drafts and composer under a row.
// newBlocks: the ids of the blocks new since the last send, marked; with isNewOnly, only their hunks show.
// lines: the file's token lines for syntax colors, null while not read (plain rows). onOpenHunk: each hunk header's "Open L<n>".
/**
 * @param {{ t: Colors, colors: SyntaxColors, lines: SourceLines | null, file: DiffFile, hoveredBlock: string | null, isDisabled: boolean, selection: CommentAnchor | null,
 *   newBlocks: Set<string>, isNewOnly: boolean, onOpenHunk: OpenHunk, onDecide: DecideHandler, onHoverBlock: BlockHoverHandler, onRowClick: RowClickHandler,
 *   belowRow: BelowRow }} params
 */
export function fileDiff({ t, colors, lines, file, hoveredBlock, isDisabled, selection, newBlocks, isNewOnly, onOpenHunk, onDecide, onHoverBlock, onRowClick, belowRow }) {
  if (file.isBinary) return div().mx(GUTTER).my(4).text_size(11.5).text_color(t.dim).child("Binary file, no text diff");
  let budget = MAX_FILE_ROWS;
  // Rows shown per block: a block cut by MAX_FILE_ROWS gets no control.
  /** @type {number[]} */
  const shownRows = file.blocks.map(() => 0);
  /** @param {{ row: DiffRow, isHovered: boolean, isNew: boolean, control: import("gpui-kit").Element | null }} params */
  const rowAndBelow = ({ row, isHovered, isNew, control }) => [
    diffRow({ t, colors, tokens: lines ? getRowTokens({ row, lines }) : null, file, row, isHovered, isSelected: selection !== null && isInAnchor({ anchor: selection, row }), isNew, control, onRowClick }),
    ...belowRow(row),
  ];
  /** @param {number} index */
  const hasNew = (index) => file.blocks.some((block) => block.hunk === index && newBlocks.has(block.id));
  const shownHunks = file.hunks.map((hunk, index) => ({ hunk, index })).filter(({ index }) => !isNewOnly || hasNew(index));
  const hunks = shownHunks.map(({ hunk, index }, at) => {
    const rows = hunk.rows.slice(0, Math.max(0, budget));
    budget -= rows.length;
    for (const row of rows) if (row.block !== null) shownRows[row.block] += 1;
    return v_flex().id(`review-hunk-${file.path}-${index}`).flex_none()
      .when(at > 0, (el) => el.border_t(1).border_color(t.border))
      .child(h_flex().h(HUNK_HEADER_HEIGHT).flex_none().px(10).gap(6).items_center().bg(t.raised).font_family(MONO_FONT).text_size(11).text_color(t.dim)
        .child(div().flex_none().text_color(t.muted).child(toHunkRange(hunk)))
        .when(hunk.symbol !== "", (el) => el.child(div().min_w(0).truncate().child(`· ${hunk.symbol}`)))
        .when(hasNew(index), (el) => el.child(div().flex_none().px(5).rounded(4).bg(`${getNewColor(t)}${TINT_ALPHA}`).text_size(10.5).text_color(getNewColor(t)).child("New")))
        .when(onOpenHunk !== null, (el) => el.child(div().flex_1()).child(openHunkLink({ t, id: `review-hunk-open-${file.path}-${index}`, line: getOpenLine({ file, hunk: index }), openHunk: onOpenHunk }))))
      .children(groupRows(rows).map((group) => {
        const block = group.block === null ? null : file.blocks[group.block];
        if (!block) return v_flex().flex_none().children(group.rows.flatMap((row) => rowAndBelow({ row, isHovered: false, isNew: false, control: null })));
        const isHovered = hoveredBlock === block.id;
        const isWhole = group.rows.length === block.oldLines.length + block.newLines.length;
        const isNewBlock = newBlocks.has(block.id);
        const [first] = group.rows;
        const last = group.rows.at(-1);
        return v_flex().id(`review-block-${block.id}`).flex_none()
          // A border always, colored only on hover, so the outline moves nothing.
          .border(1).when(isHovered, (el) => el.border_color(t.accent))
          .children(group.rows.flatMap((row) => rowAndBelow({
            row, isHovered, isNew: isNewBlock && row === first,
            control: isWhole && row === last ? blockControl({ t, block, isDisabled, onDecide, onHoverBlock }) : null,
          })));
      }));
  });
  const hiddenRows = shownHunks.reduce((n, { hunk }) => n + hunk.rows.length, 0) - MAX_FILE_ROWS;
  const isShownHunk = new Set(shownHunks.map(({ index }) => index));
  const hiddenBlocks = file.blocks.filter((block, i) => isShownHunk.has(block.hunk) && shownRows[i] < block.oldLines.length + block.newLines.length).length;
  const hiddenNote = hiddenBlocks > 0 ? `${hiddenRows} more lines not shown · ${hiddenBlocks} more ${hiddenBlocks === 1 ? "change" : "changes"} in hidden rows` : `${hiddenRows} more lines not shown`;
  return v_flex().id(`review-diff-${file.path}`).flex_none().mx(GUTTER).mt(2).mb(8).rounded(6).border(1).border_color(t.border).overflow_hidden()
    .children(hunks)
    .when(hiddenRows > 0, (el) => el.child(div().px(10).py(4).text_size(11).text_color(t.dim).child(hiddenNote)));
}

// "Open L43", its tooltip naming the editor ("Open in Zed").
/** @param {{ t: Colors, id: string, line: number, openHunk: NonNullable<OpenHunk> }} params */
function openHunkLink({ t, id, line, openHunk }) {
  const tip = `Open in ${openHunk.label} at line ${line}`;
  return h_flex().id(id).flex_none().gap(4).items_center().cursor_pointer().text_color(t.dim).accessibility_label(tip).tooltip(tip)
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => { cx.stop_propagation(); openHunk.onOpen({ cx, line }); })
    .child(svg(icon("link")).size(10))
    .child(`Open L${line}`);
}

// A block's Reject | Accept pair: one raised control, opaque so the line under it stays hidden.
// Hovering it outlines the block's rows.
/** @param {{ t: Colors, block: ChangeBlock, isDisabled: boolean, onDecide: DecideHandler, onHoverBlock: BlockHoverHandler }} params */
function blockControl({ t, block, isDisabled, onDecide, onHoverBlock }) {
  return segmentedPair({
    t, id: `review-decide-${block.id}`,
    reject: { label: "Reject", tip: "Reject: discard this change", onClick: (cx) => onDecide({ cx, block, action: "reject" }) },
    accept: { label: "Accept", tip: "Accept: stage this change", onClick: (cx) => onDecide({ cx, block, action: "accept" }) },
    isDisabled,
    onHover: (isHovered, cx) => onHoverBlock({ block, isHovered, cx }),
  });
}

// A diff row; a click comments on it. isNew: the first row of a block new since the last send, a blue
// dot in its gutter. control: its block's Reject | Accept pair, on the block's last row. tokens: the row's
// syntax tokens, a span each; null: plain text.
/**
 * @param {{ t: Colors, colors: SyntaxColors, tokens: SyntaxToken[] | null, file: DiffFile, row: DiffRow, isHovered: boolean, isSelected: boolean, isNew: boolean, control: import("gpui-kit").Element | null,
 *   onRowClick: RowClickHandler }} params
 */
function diffRow({ t, colors, tokens, file, row, isHovered, isSelected, isNew, control, onRowClick }) {
  const lineNo = row.kind === "-" ? row.oldNo : row.newNo;
  const tint = row.kind === "+" ? palette(t).success : palette(t).danger;
  return h_flex().id(`review-row-${file.path}-${row.oldNo ?? ""}-${row.newNo ?? ""}`).relative().flex_none().h(DIFF_ROW_HEIGHT).items_center()
    .font_family(MONO_FONT).text_size(DIFF_TEXT_SIZE).cursor_pointer()
    .on_click((e, cx) => { onRowClick({ cx, row, isShift: e.modifiers.shift }); cx.notify(); })
    .when(row.kind !== " ", (el) => el.bg(`${tint}${isHovered ? HOVER_TINT_ALPHA : TINT_ALPHA}`))
    .when(isSelected, (el) => el.bg(`${t.accent}${SELECTED_ALPHA}`))
    .when(isNew, (el) => el.child(div().absolute().left(4).top((DIFF_ROW_HEIGHT - NEW_DOT_SIZE) / 2).size(NEW_DOT_SIZE).rounded(NEW_DOT_SIZE / 2)
      .bg(getNewColor(t))))
    .child(div().w(LINE_NO_WIDTH).flex_none().pr(6).text_right().text_color(t.dim).child(lineNo === null ? "" : String(lineNo)))
    .child(div().w(SIGN_WIDTH).flex_none().text_color(row.kind === " " ? t.dim : tint).child(row.kind === " " ? "" : row.kind))
    .child(diffRowText({ t, colors, row, tokens }))
    .when(control !== null, (el) => el.child(div().absolute().right(6).bottom(0).on_mouse_down("left", stop).child(control)));
}

// A row's text: one span per token; plain when no tokens. Both clip at the row's end, no ellipsis, so
// a row ends the same with or without colors.
/** @param {{ t: Colors, colors: SyntaxColors, row: DiffRow, tokens: SyntaxToken[] | null }} params */
function diffRowText({ t, colors, row, tokens }) {
  if (!tokens || tokens.length === 0) {
    return div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_color(row.kind === " " ? t.muted : t.foreground).child(row.text || " ");
  }
  return h_flex().flex_1().min_w(0).overflow_hidden()
    .children(tokens.map((token) => div().flex_none().whitespace_nowrap().text_color(token.kind ? colors[token.kind] : t.foreground).child(token.text)));
}

// "app.js:3" or "app.js:3–6", the file's name only.
/** @param {CommentAnchor} anchor */
const toPlace = (anchor) => {
  const name = anchor.path.slice(anchor.path.lastIndexOf("/") + 1);
  return anchor.start === anchor.end ? `${name}:${anchor.start}` : `${name}:${anchor.start}–${anchor.end}`;
};

// The comment box under the clicked row: quick comments, the text, Cancel, Send now (null: a send is
// going) and Add to review.
/**
 * @param {{ t: Colors, anchor: CommentAnchor, input: import("gpui-base").TextareaState, isFocused: boolean,
 *   onQuick: (text: string, cx: import("gpui-kit").Context) => void, onCancel: (cx: import("gpui-kit").Context) => void,
 *   onAdd: (cx: import("gpui-kit").Context) => void, onSendNow: ((cx: import("gpui-kit").Context) => void) | null }} params
 */
export function commentComposer({ t, anchor, input, isFocused, onQuick, onCancel, onAdd, onSendNow }) {
  const hasText = input.value().trim() !== "";
  return v_flex().id("review-composer").flex_none().mx(8).my(6).p(8).gap(6).rounded(6).border(1).border_color(t.accent).bg(t.background)
    .text_size(12)
    // A press inside keeps the keyboard in the box (the body would take it for the panel).
    .on_mouse_down("left", stop)
    .child(h_flex().gap(6).items_center()
      .child(div().min_w(0).truncate().text_size(11.5).font_semibold().text_color(t.foreground).child(`Comment on ${toPlace(anchor)}`))
      .child(div().flex_1())
      .child(div().flex_none().text_size(11).text_color(t.dim).child("Shift-click extends")))
    .child(h_flex().gap(4).flex_wrap().children(QUICK_COMMENTS.map((text) => div().id(`review-quick-${text}`).h(CHIP_HEIGHT).px(8).flex().items_center()
      .rounded(CHIP_HEIGHT / 2).border(1).border_color(t.border).text_size(11).text_color(t.muted).cursor_pointer()
      .hover((s) => s.text_color(t.foreground).bg(t.hover))
      .on_click((_e, cx) => { onQuick(text, cx); cx.notify(); })
      .child(text))))
    .child(div().id("review-composer-text").h(COMMENT_TEXT_HEIGHT).rounded(6).border(1).border_color(isFocused ? t.accent : t.input).px(8).py(6)
      .bg(t.background).overflow_y_scrollbar()
      .child(Textarea.new(input).w_full().h_full().text_size(12).text_color(t.foreground)))
    .child(h_flex().gap(6).items_center()
      .child(div().text_size(11).text_color(t.dim).child("⌘↵ add"))
      .child(div().flex_1())
      .child(button({ id: "review-composer-cancel", label: "Cancel", variant: "normal", onClick: onCancel }))
      .child(button({ id: "review-composer-send", label: "Send now", variant: hasText && onSendNow !== null ? "normal" : "disabled", onClick: onSendNow }))
      .child(button({ id: "review-composer-add", label: "Add to review", variant: hasText ? "primary" : "disabled", onClick: onAdd })));
}

// A draft under its row (or file): where it is, its text, Send now (null: a send is going) and Delete.
// An outdated one is dashed and tagged, with the line it was made on struck through.
/**
 * @param {{ t: Colors, draft: DraftComment, isOutdated: boolean, onDelete: (cx: import("gpui-kit").Context) => void,
 *   onSendNow: ((cx: import("gpui-kit").Context) => void) | null }} params
 */
export function draftCard({ t, draft, isOutdated, onDelete, onSendNow }) {
  const warning = palette(t).warning;
  return v_flex().id(`review-draft-${draft.id}`).flex_none().mx(8).my(4).px(8).py(6).gap(4).rounded(6).border(1)
    .border_color(isOutdated ? warning : t.border).when(isOutdated, (el) => el.border_dashed()).bg(t.raised)
    .text_size(12).on_mouse_down("left", stop)
    .child(h_flex().gap(6).items_center()
      .child(div().min_w(0).truncate().text_size(11).font_semibold().text_color(t.muted).child(`Draft ${toPlace(draft.anchor)}`))
      .when(isOutdated, (el) => el.child(div().flex_none().px(5).rounded(4).border(1).border_color(warning).text_size(10.5).text_color(warning).child("Outdated")))
      .child(div().flex_1())
      .child(div().id(`review-draft-send-${draft.id}`).flex_none().text_size(11.5).text_color(onSendNow ? t.accent : t.dim)
        .tooltip("Send only this comment to the agent")
        .when(onSendNow !== null, (el) => el.cursor_pointer().hover((s) => s.underline())
          .on_click((_e, cx) => { cx.stop_propagation(); onSendNow?.(cx); cx.notify(); }))
        .child("Send now"))
      .child(iconButton({ id: `review-draft-delete-${draft.id}`, tip: "Delete draft", onClick: onDelete })))
    .when(isOutdated, (el) => el.child(h_flex().gap(4).min_w(0).text_size(11).text_color(t.dim)
      .child(div().flex_none().child("Line was"))
      .child(div().min_w(0).truncate().font_family(MONO_FONT).line_through().child(draft.anchor.lines[0] ?? ""))))
    .child(div().text_color(t.foreground).child(draft.text));
}
