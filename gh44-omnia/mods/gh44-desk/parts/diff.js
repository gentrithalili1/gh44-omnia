// A file's diff on the stage (slice 5.4; desk.js diffIsland, diffLines; 03 §4.10). The stage body's
// `diff` block draws the lines: each hunk's header with its own Stage (Unstage once staged) and
// Discard, then the lines with the old and new line number in an 80px mono gutter, added lines on
// the add tint, removed on the del tint. The island's head (path, "by <author>", +/−, Stage, Discard
// file, ×) sits in the stage head block above (parts/stagehead.js draws diffHead while a diff
// shows). The lines scroll in an area named after the file, so each file keeps its own scroll.
// Live, the part reads the file's diffs (io/diff.js) when the diff changes, after each action and
// every 2 s while it shows, and leaves a summary in omnia.desk.diffInfo for the head.
// Slice 5.5 adds review comments on the lines.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking } from "herdr";
import { islandHead, button, iconButton, hoverLayer, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import {
  getDiffRows, getDemoDiffRows, getHunkStages, getFileStage, getStageAction, getStageLabel, getHunkLine, dropGoneHunks,
  getDemoHunkStage, countRows, DIFF_COPY, MAX_ROWS, getCutText,
} from "../model/diff.js";
import { hashLines } from "../lib/review/diff.js";
import { getMember } from "../model/world.js";
import { DEMO_SHARED } from "../model/demo.js";
import { getGenericDiff } from "../model/demoData.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld, isDemo } from "../io/live.js";
import { focusMember } from "../io/nav.js";
import { readFileDiff, readShownDiff, closeShownDiff, toggleFileStage, discardFile, runHunkAction } from "../io/diff.js";
import { emptyState } from "./stub.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/diff.js").DiffRow} DiffRow */
/** @typedef {import("../model/diff.js").StageState} StageState */
/** @typedef {import("../model/diff.js").FileDiffs} FileDiffs */
/** @typedef {import("../io/diff.js").TabDiff} TabDiff */

// How often a shown diff is read again (the author may still be editing), and how often the part
// looks for a new diff or an action between reads.
const READ_EVERY_MS = 2_000;
const TICK_MS = 250;
// The gutter (desk.css --gut-w) and diff text (base.css .diff: mono sm, line-height 1.55).
const GUTTER_W = 80;
const LINE_HEIGHT = 1.55;
// The line hover: fg at 7% over the line's tint (desk.css .dl:hover).
const LINE_HOVER_OPACITY = 0.07;
const MARKS = { add: "+ ", del: "- ", ctx: "  " };
const TAB_SPACES = "    ";

// Under `herdr-app check` no tab is open: the comp's omnia-task diff stands in, so check runs the
// island and its head (the member head still runs in parts/gridhead.js).
/** @type {TabDiff} */
const CHECK_DIFF = { path: "gh44-omnia/bin/omnia-task", author: "t44", worktree: null };

/** @returns {{ tabId: string, diff: TabDiff } | null} */
const readDiffShown = () => readShownDiff() ?? (checking() ? { tabId: "check", diff: CHECK_DIFF } : null);

/** @param {TabDiff} diff */
const keyOf = (diff) => `${diff.worktree ?? "demo"}\0${diff.path}`;

// ---------- what shows ----------

/** @param {string} path */
const findDemoFile = (path) => {
  for (const groups of Object.values(/** @type {Record<string, any[]>} */ (DEMO_SHARED.changes ?? {}))) {
    for (const g of groups) {
      const f = (g.files ?? []).find((/** @type {any} */ x) => x.path === path);
      if (f) return f;
    }
  }
  return null;
};

/**
 * The shown diff as the island draws it: rows, each hunk's stage state, the file's, the counts.
 * status: none (no diff), reading (live, not read yet), gone (no changes left), ready.
 * @param {{ view: any, diff: TabDiff | null }} params
 * @returns {{ status: "none" | "reading" | "gone" } | { status: "ready", rows: DiffRow[], total: number, hunks: StageState[],
 *   file: StageState, add: number, del: number, isBinary: boolean, diffs: FileDiffs | null }}
 */
const readShown = ({ view, diff }) => {
  if (!diff) return { status: "none" };
  if (isDemo()) {
    const f = findDemoFile(diff.path);
    if (!f) return { status: "gone" };
    const state = /** @type {import("../model/diff.js").DemoDiffState} */ (readStore("diffDemo"));
    const source = (f.diff && /** @type {Record<string, string[][]>} */ (DEMO_SHARED.diffs)[f.diff]) || getGenericDiff({ path: f.path, add: f.add, del: f.del });
    const all = getDemoDiffRows({ rows: source });
    const rows = dropGoneHunks({ rows: all, path: diff.path, state });
    if (!rows.length) return { status: "gone" };
    const hunkCount = all.filter((r) => r.kind === "hunk").length;
    const hunks = Array.from({ length: hunkCount }, (_, hunk) => getDemoHunkStage({ path: diff.path, hunk, state }));
    const shown = hunks.filter((_, i) => rows.some((r) => r.hunk === i));
    const isWholeDiff = rows.length === all.length;
    // The comp's own counts while the whole demo diff shows (its generic diffs are short).
    const counts = isWholeDiff ? { add: Number(f.add) || 0, del: Number(f.del) || 0 } : countRows(rows);
    const file = shown.every((s) => s === "staged") ? "staged" : shown.some((s) => s === "staged") ? "partial" : "unstaged";
    return { status: "ready", rows, total: rows.length, hunks, file, ...counts, isBinary: false, diffs: null };
  }
  const read = view.diffRead;
  if (!read || read.key !== keyOf(diff)) return { status: "reading" };
  const head = read.diffs.head;
  if (!head) return { status: "gone" };
  const all = getDiffRows({ file: head });
  return {
    status: "ready", rows: all.slice(0, MAX_ROWS), total: all.length, hunks: getHunkStages(read.diffs), file: getFileStage(read.diffs),
    add: head.add, del: head.del, isBinary: head.isBinary, diffs: read.diffs,
  };
};

// ---------- the lines ----------

/** @param {string} text */
const toShownText = (text) => (text.length ? text.replaceAll("\t", TAB_SPACES) : " ");

// A hunk header (base.css .diff .hunk: fg-subtle on bg-subtle, 4px 8px) with its Stage and Discard.
/** @param {{ ui: Ui, row: DiffRow, i: number, diff: TabDiff, state: StageState, rows: DiffRow[], diffs: FileDiffs | null }} params */
const hunkRow = ({ ui, row, i, diff, state, rows, diffs }) => {
  const { tokens, c } = ui;
  const stageAction = getStageAction(state);
  const line = getHunkLine({ rows, hunk: row.hunk });
  return h_flex().id(`diff-hunk-${i}`).w_full().items_center().gap(tokens.space.s2).pl(tokens.space.s4).pr(tokens.space.s3).py(tokens.space.s1)
    .bg(c.chrome)
    .child(div().flex_1().min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).line_height(LINE_HEIGHT).text_color(c.textSubtle)
      .child(row.text))
    .child(button({
      id: `diff-hunk-${i}-stage`, ui, label: stageAction === "stage" ? DIFF_COPY.hunkStage : DIFF_COPY.hunkUnstage, variant: "ghost", size: "sm",
      tooltip: `${stageAction === "stage" ? "Stage" : "Unstage"} this hunk`,
      onClick: (cx) => {
        cx.stop_propagation();
        runHunkAction({ diff, diffs, hunk: row.hunk, action: stageAction, line });
      },
    }))
    .child(button({
      id: `diff-hunk-${i}-discard`, ui, label: DIFF_COPY.hunkDiscard, variant: "ghost", size: "sm", tooltip: "Discard this hunk",
      onClick: (cx) => {
        cx.stop_propagation();
        runHunkAction({ diff, diffs, hunk: row.hunk, action: "discard", line });
      },
    }));
};

// One line (desk.css .diff-isl .dl): the tint spans the gutter; the gutter holds the old and new
// numbers right-aligned in fg-subtle; then the mark and the text in fg-code.
/** @param {{ ui: Ui, row: Exclude<DiffRow, { kind: "hunk" }>, i: number }} params */
const lineRow = ({ ui, row, i }) => {
  const { tokens, c } = ui;
  const id = `diff-line-${i}`;
  const isHover = isHovered({ ui, id });
  const tint = row.kind === "add" ? c.addSubtle : row.kind === "del" ? c.delSubtle : null;
  const markColor = row.kind === "add" ? c.add : row.kind === "del" ? c.del : c.textSubtle;
  const num = (/** @type {number | null} */ n) => div().flex_1().flex().justify_end().child(n === null ? "" : String(n));
  return trackHover(h_flex().id(id).relative().w_full().items_start()
    .when(tint !== null, (el) => el.bg(tint ?? ""))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.text, radius: 0 }).opacity(isHover ? LINE_HOVER_OPACITY : 0))
    .child(h_flex().relative().flex_none().w(GUTTER_W).gap(tokens.space.s3).pl(tokens.space.s4).pr(tokens.space.s3)
      .font_family(ui.mono).text_size(tokens.type.sm).line_height(LINE_HEIGHT).text_color(c.textSubtle)
      .child(num(row.o)).child(num(row.n)))
    .child(h_flex().relative().flex_1().min_w(0).pl(tokens.space.s3).overflow_hidden().whitespace_nowrap()
      .font_family(ui.mono).text_size(tokens.type.sm).line_height(LINE_HEIGHT)
      .child(div().flex_none().text_color(markColor).child(MARKS[row.kind]))
      .child(div().flex_none().text_color(c.textCode).child(toShownText(row.text)))), { ui, id });
};

/** @param {{ ui: Ui, title: string, text?: string | null }} params */
const note = ({ ui, title, text = null }) => v_flex().size_full().bg(ui.c.island).p(ui.tokens.space.s6)
  .child(emptyState({ ui, title, text }));

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const diff = readDiffShown()?.diff ?? null;
  const got = readShown({ view, diff });
  switch (got.status) {
    case "none":
      return div().id("diff").size_full().bg(c.island);
    case "reading":
      return note({ ui, title: DIFF_COPY.reading });
    case "gone":
      return note({ ui, title: DIFF_COPY.gone });
    case "ready":
      break;
    default:
      throw new Error(`unknown diff status: ${JSON.stringify(got)}`);
  }
  if (got.isBinary || !got.rows.length) return note({ ui, title: DIFF_COPY.binary });
  const d = /** @type {TabDiff} */ (diff);
  const { rows, hunks, diffs } = got;
  const isCut = got.total > rows.length;
  // Named after the file: a scroll area keeps its position under its id, so each file keeps its own
  // scroll (brief). Not GPUI's lazy list: its rows may hold no handlers, and the hunk buttons,
  // the line hover and 5.5's comments need them, so rows stop at MAX_ROWS instead.
  const scrollId = `diff-scroll-${hashLines([keyOf(d)])}`;
  return v_flex().id("diff").size_full().bg(c.island)
    .child(v_flex().id(scrollId).flex_1().min_h(0).w_full().overflow_y_scroll().pb(tokens.space.s4)
      .children(rows.map((row, i) => (row.kind === "hunk"
        ? hunkRow({ ui, row, i, diff: d, state: hunks[row.hunk] ?? "unstaged", rows, diffs })
        : lineRow({ ui, row, i }))))
      .when(isCut, (el) => el.child(div().id("diff-cut").w_full().px(tokens.space.s4).py(tokens.space.s3).text_size(tokens.type.xs)
        .text_color(c.textSubtle).child(getCutText({ total: got.total })))));
};

// ---------- the head (drawn by parts/stagehead.js) ----------

// The file's Stage state and counts for the head: the diff part's last read (live), the demo state,
// else the Changes row's counts until the first read lands.
/** @param {{ diff: TabDiff }} params */
const readHeadInfo = ({ diff }) => {
  if (isDemo()) {
    const got = readShown({ view: {}, diff });
    return got.status === "ready" ? { add: got.add, del: got.del, stage: got.file } : { add: 0, del: 0, stage: /** @type {StageState} */ ("unstaged") };
  }
  const info = /** @type {{ key?: string, add?: number, del?: number, stage?: StageState } | null} */ (readStore("diffInfo"));
  if (info?.key === keyOf(diff)) return { add: info.add ?? 0, del: info.del ?? 0, stage: info.stage ?? "unstaged" };
  return { add: null, del: null, stage: /** @type {StageState} */ ("unstaged") };
};

// The island head while a diff shows (desk.js diffIsland header): the changes icon, the path in
// mono, "by <author>" (a link that puts the author on the stage) · +add −del, Stage or Unstage,
// Discard file, ×. Below 560px the context line goes (desk.css @container). Null: no diff shows.
/** @param {{ view: any, ui: Ui }} params */
export const diffHead = ({ view, ui }) => {
  const shown = readDiffShown();
  if (!shown) return null;
  const { tokens, c } = ui;
  const d = shown.diff;
  const world = readWorld();
  const author = getMember({ world, id: d.author });
  const info = readHeadInfo({ diff: d });
  const isStaged = info.stage === "staged";
  const isNarrow = view.isNarrow === true;
  const linkId = "diffhead-author";
  const isLinkHover = isHovered({ ui, id: linkId });
  const ctx = h_flex().flex_shrink(1).min_w(0).items_center().gap(tokens.space.s2).whitespace_nowrap().overflow_hidden()
    .text_size(tokens.type.xs).text_color(c.textSubtle)
    .child(div().flex_none().child("by"))
    .when(author !== null, (el) => el.child(trackHover(div().id(linkId).flex_none().cursor_pointer().underline()
      .text_color(isLinkHover ? c.text : c.textMuted).child(author?.label ?? "")
      .tooltip(`Show ${author?.label ?? ""} on the stage`)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (author) focusMember({ id: author.id });
        cx.notify();
      }), { ui, id: linkId })))
    .when(info.add !== null, (el) => el.child(div().flex_none().child("·"))
      .child(div().flex_none().font_family(ui.mono).text_color(c.add).child(`+${info.add}`))
      .child(div().flex_none().font_family(ui.mono).text_color(c.del).child(`−${info.del}`)));
  return islandHead({ id: "diffhead", ui, children: [
    icon({ name: "changes", size: tokens.size.icon, color: c.textSubtle }),
    div().flex_shrink(1).min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).font_weight(500).text_color(c.text).child(d.path),
    ...(isNarrow ? [] : [ctx]),
    div().flex_1().min_w(tokens.space.s3),
    button({ id: "diffhead-stage", ui, label: getStageLabel(info.stage), size: "sm", tooltip: isStaged ? "Unstage this file" : "Stage this file",
      onClick: (cx) => {
        cx.stop_propagation();
        toggleFileStage({ diff: d, isStaged });
      } }),
    button({ id: "diffhead-discard", ui, label: DIFF_COPY.discardFile, variant: "ghost", size: "sm", tooltip: "Throw away this file's changes",
      onClick: (cx) => {
        cx.stop_propagation();
        discardFile({ diff: d });
      } }),
    iconButton({ id: "diffhead-close", ui, iconName: "x", size: "sm", tooltip: DIFF_COPY.close, onClick: (cx) => {
      cx.stop_propagation();
      closeShownDiff();
    } }),
  ] });
};

// ---------- reading (live) ----------

/** @param {{ view: any, cx: any, diff: TabDiff }} params */
const refresh = async ({ view, cx, diff }) => {
  if (!diff.worktree) return;
  const key = keyOf(diff);
  try {
    const diffs = await readFileDiff({ root: diff.worktree, path: diff.path });
    view.diffRead = { key, diffs, at: Date.now() };
    const head = diffs.head;
    writeStore({ name: "diffInfo", value: head
      ? { key, add: head.add, del: head.del, stage: getFileStage(diffs), status: "ready" }
      : { key, add: 0, del: 0, stage: "unstaged", status: "gone" } });
  } catch (error) {
    console.log(`gh44-desk: the diff of ${diff.path} not read this round: ${error}`);
  }
  cx.notify();
};

// Read the shown diff when it changes, after an action (diffTick) and every 2 s while it shows.
/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) return;
  cx.spawn(async (cx) => {
    /** @type {string | null} */
    let lastKey = null;
    let lastTick = -1;
    let lastAt = 0;
    for (;;) {
      try {
        const shown = isDemo() ? null : readShownDiff();
        const tick = Number(readStore("diffTick"));
        if (shown?.diff.worktree) {
          const key = keyOf(shown.diff);
          if (key !== lastKey || tick !== lastTick || Date.now() - lastAt >= READ_EVERY_MS) {
            lastKey = key;
            lastTick = tick;
            lastAt = Date.now();
            await refresh({ view, cx, diff: shown.diff });
          }
        } else {
          lastKey = null;
        }
      } catch (error) {
        console.log(`gh44-desk: diff watch: ${error}`);
      }
      await cx.sleep(TICK_MS);
    }
  });
};
