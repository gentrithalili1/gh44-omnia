// The Review tab's diff drawing: an open file's hunks and rows, each change block with its Reject |
// Accept control, and the Segmented pair the toolbar shares. Rows are hand-drawn, as the Changes mod draws them.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { icon, palette, MONO_FONT, GUTTER, DISABLED_OPACITY } from "../ui.js";
import { getRowTokens } from "./state.js";

/** @typedef {import("./state.js").DiffFile} DiffFile */
/** @typedef {import("./state.js").DiffRow} DiffRow */
/** @typedef {import("./state.js").ChangeBlock} ChangeBlock */
/** @typedef {ReturnType<typeof import("../ui.js").themeColors>} Colors */
/** @typedef {import("./state.js").SourceLines} SourceLines */
/** @typedef {import("./state.js").SyntaxToken} SyntaxToken */
/** @typedef {ReturnType<typeof import("./state.js").getSyntaxColors>} SyntaxColors */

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

// A block decided from its control: Accept stages it, Reject discards it.
/** @typedef {(params: { cx: import("gpui-kit").Context, block: ChangeBlock, action: "accept" | "reject" }) => void} DecideHandler */
// The pointer went on or off a block's control.
/** @typedef {(params: { block: ChangeBlock, isHovered: boolean, cx: import("gpui-kit").Context }) => void} BlockHoverHandler */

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
    .text_size(11.5).text_color(t.foreground).tooltip(action.tip)
    .when(isDisabled, (el) => el.opacity(DISABLED_OPACITY))
    .when(!isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); action.onClick(cx); cx.notify(); }))
    .child(svg(icon(iconName)).size(11).flex_none().text_color(color))
    .child(action.label);
  return h_flex().id(id).flex_none().rounded(6).border(1).border_color(t.border).bg(t.raised).shadow_sm().overflow_hidden()
    .when(Boolean(onHover), (el) => el.on_hover((isHovered, cx) => onHover?.(isHovered, cx)))
    .child(segment({ part: "reject", action: reject, iconName: "x", color: palette(t).danger }))
    .child(div().w(1).h(SEGMENT_HEIGHT).bg(t.border))
    .child(segment({ part: "accept", action: accept, iconName: "check", color: palette(t).success }));
};

// An open file's hunks: a header each, then its rows, each change block's rows together with its
// Reject | Accept control on its last row. hoveredBlock: the id of the block whose control the pointer is on.
// lines: the file's token lines for syntax colors, null while not read (plain rows).
/**
 * @param {{ t: Colors, colors: SyntaxColors, lines: SourceLines | null, file: DiffFile, hoveredBlock: string | null, isDisabled: boolean,
 *   onDecide: DecideHandler, onHoverBlock: BlockHoverHandler }} params
 */
export function fileDiff({ t, colors, lines, file, hoveredBlock, isDisabled, onDecide, onHoverBlock }) {
  if (file.isBinary) return div().mx(GUTTER).my(4).text_size(11.5).text_color(t.dim).child("Binary file, no text diff");
  let budget = MAX_FILE_ROWS;
  /** @param {{ row: DiffRow, isHovered: boolean }} params */
  const toRow = ({ row, isHovered }) => diffRow({ t, colors, row, isHovered, tokens: lines ? getRowTokens({ row, lines }) : null });
  // Rows shown per block: a block cut by MAX_FILE_ROWS gets no control.
  /** @type {number[]} */
  const shownRows = file.blocks.map(() => 0);
  const hunks = file.hunks.map((hunk, index) => {
    const rows = hunk.rows.slice(0, Math.max(0, budget));
    budget -= rows.length;
    for (const row of rows) if (row.block !== null) shownRows[row.block] += 1;
    return v_flex().id(`review-hunk-${file.path}-${index}`).flex_none()
      .when(index > 0, (el) => el.border_t(1).border_color(t.border))
      .child(div().h(HUNK_HEADER_HEIGHT).flex_none().px(10).flex().items_center().bg(t.raised).font_family(MONO_FONT).text_size(11).text_color(t.dim)
        .child(div().min_w(0).truncate().child(hunk.header)))
      .children(groupRows(rows).map((group) => {
        const block = group.block === null ? null : file.blocks[group.block];
        if (!block) return v_flex().flex_none().children(group.rows.map((row) => toRow({ row, isHovered: false })));
        const isHovered = hoveredBlock === block.id;
        const isWhole = group.rows.length === block.oldLines.length + block.newLines.length;
        return v_flex().id(`review-block-${block.id}`).flex_none().relative()
          // A border always, colored only on hover, so the outline moves nothing.
          .border(1).when(isHovered, (el) => el.border_color(t.accent))
          .children(group.rows.map((row) => toRow({ row, isHovered })))
          .when(isWhole, (el) => el.child(div().absolute().right(6).bottom(0).child(blockControl({ t, block, isDisabled, onDecide, onHoverBlock }))));
      }));
  });
  const hiddenRows = file.hunks.reduce((n, h) => n + h.rows.length, 0) - MAX_FILE_ROWS;
  const hiddenBlocks = file.blocks.filter((block, i) => shownRows[i] < block.oldLines.length + block.newLines.length).length;
  const hiddenNote = hiddenBlocks > 0 ? `${hiddenRows} more lines not shown · ${hiddenBlocks} more ${hiddenBlocks === 1 ? "change" : "changes"} in hidden rows` : `${hiddenRows} more lines not shown`;
  return v_flex().id(`review-diff-${file.path}`).flex_none().mx(GUTTER).mt(2).mb(8).rounded(6).border(1).border_color(t.border).overflow_hidden()
    .children(hunks)
    .when(hiddenRows > 0, (el) => el.child(div().px(10).py(4).text_size(11).text_color(t.dim).child(hiddenNote)));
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

// tokens: the row's syntax tokens, a span each; null: plain text.
/** @param {{ t: Colors, colors: SyntaxColors, row: DiffRow, isHovered: boolean, tokens: SyntaxToken[] | null }} params */
function diffRow({ t, colors, row, isHovered, tokens }) {
  const lineNo = row.kind === "-" ? row.oldNo : row.newNo;
  const tint = row.kind === "+" ? palette(t).success : palette(t).danger;
  return h_flex().flex_none().h(DIFF_ROW_HEIGHT).items_center().font_family(MONO_FONT).text_size(DIFF_TEXT_SIZE)
    .when(row.kind !== " ", (el) => el.bg(`${tint}${isHovered ? HOVER_TINT_ALPHA : TINT_ALPHA}`))
    .child(div().w(LINE_NO_WIDTH).flex_none().pr(6).text_right().text_color(t.dim).child(lineNo === null ? "" : String(lineNo)))
    .child(div().w(SIGN_WIDTH).flex_none().text_color(row.kind === " " ? t.dim : tint).child(row.kind === " " ? "" : row.kind))
    .child(diffRowText({ t, colors, row, tokens }));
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
