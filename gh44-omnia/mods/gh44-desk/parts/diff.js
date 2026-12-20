// A file's diff on the stage (slice 5.4; desk.js diffIsland, diffLines; 03 §4.10). The stage body's
// `diff` block draws the lines: each hunk's header with its own Stage (Unstage once staged) and
// Discard, then the lines with the old and new line number in an 80px mono gutter, added lines on
// the add tint, removed on the del tint. The island's head (path, "by <author>", +/−, Stage, Discard
// file, ×) sits in the stage head block above (parts/stagehead.js draws diffHead while a diff
// shows). The lines scroll in an area named after the file, so each file keeps its own scroll.
// Live, the part reads the file's diffs (io/diff.js) when the diff changes, after each action and
// every 2 s while it shows, and leaves a summary in omnia.desk.diffInfo for the head.
// Slice 5.5: review comments (desk.js openComposer, addComment, submitReview). A click on a line,
// or its + in the gutter (shown on hover, and on the line the keyboard is on: Tab, ↑↓ walk the
// lines, ↵ or space comment), opens a field under it: ↵ adds, ⇧↵ breaks the line, esc cancels.
// Comments show under their line as notes with Delete; once the author has one, a bar under the
// lines says "n comments on m files for <author>" with Discard comments (Undo) and Submit review,
// which sends them all as one message (queued while the author works).
import { div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { checking } from "herdr";
import { islandHead, button, iconButton, hoverLayer, ringLayer, trackHover, isHovered } from "../ui/kit.js";
import { fadeIn } from "../ui/motion.js";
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
import {
  getAuthorComments, getLineComments, isComposerAt, getReviewBar, getNextLineRow, getCommentOnText, getDeleteCommentText,
  REVIEW_COPY,
} from "../model/reviewDraft.js";
import {
  readReviewStore, readComposerStore, openComposer, closeComposer, addReviewComment, deleteReviewComment, discardReview, submitReview,
} from "../io/review.js";
import { emptyState } from "./stub.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/diff.js").DiffRow} DiffRow */
/** @typedef {import("../model/diff.js").StageState} StageState */
/** @typedef {import("../model/diff.js").FileDiffs} FileDiffs */
/** @typedef {import("../io/diff.js").TabDiff} TabDiff */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// How often a shown diff is read again (the author may still be editing), and how often the part
// looks for a new diff or an action between reads.
const READ_EVERY_MS = 2_000;
// The gutter (desk.css --gut-w) and diff text (base.css .diff: mono sm, line-height 1.55).
const GUTTER_W = 80;
const LINE_HEIGHT = 1.55;
// The line hover: fg at 7% over the line's tint (desk.css .dl:hover).
const LINE_HOVER_OPACITY = 0.07;
const MARKS = { add: "+ ", del: "- ", ctx: "  " };
const TAB_SPACES = "    ";
// Review comments (desk.css .dl-c, .rc, .rc-new, .rv-bar): the gutter's + (16px, 12px icon, 1px
// down), a note's widest (560px), its lavender rule (2px), the field's least height (2 rows, 44px)
// and the most it grows to, the note text's line height.
const PLUS_SIZE = 16;
const PLUS_TOP = 1;
const NOTE_MAX_W = 560;
const NOTE_RULE_W = 2;
const FIELD_MIN_H = 44;
const FIELD_ROWS = { min: 2, max: 8 };
const NOTE_LINE_HEIGHT = 1.5;
// The composer's own keys (newWork.js does the same for its field).
const RC_CONTEXT = "DeskRc";
const RC_KEYS = [
  { keystroke: "enter", action: "rc-add" },
  { keystroke: "shift-enter", action: "rc-newline" },
  { keystroke: "escape", action: "rc-cancel" },
].map((k) => ({ ...k, context: `${RC_CONTEXT} > Input` }));

// Under `herdr-app check` no tab is open: the comp's omnia-task diff stands in, so check runs the
// island and its head (the member head still runs in parts/gridhead.js).
/** @type {TabDiff} */
const CHECK_DIFF = { path: "gh44-omnia/bin/omnia-task", author: "t44", worktree: null };

// And one comment on its first line, so check runs the notes and the bar (the field shows there too).
/** @type {import("../model/reviewDraft.js").Review} */
const CHECK_REVIEW = { t44: [{ id: "check", path: CHECK_DIFF.path, label: "line 1", text: "Check this.\nTwo lines." }] };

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
// numbers right-aligned in fg-subtle, and the + to comment over them (hover, or the keyboard's
// line); then the mark and the text in fg-code. A click comments on the line. A line with notes or
// the open field keeps the hover tint (.dl.has-c).
/** @param {{ ui: Ui, row: Exclude<DiffRow, { kind: "hunk" }>, i: number, hasNotes: boolean, isKey: boolean, onComment: ((cx: any) => void) | null }} params */
const lineRow = ({ ui, row, i, hasNotes, isKey, onComment }) => {
  const { tokens, c } = ui;
  const id = `diff-line-${i}`;
  const isHover = isHovered({ ui, id });
  const isLit = isHover || hasNotes;
  const tint = row.kind === "add" ? c.addSubtle : row.kind === "del" ? c.delSubtle : null;
  const markColor = row.kind === "add" ? c.add : row.kind === "del" ? c.del : c.textSubtle;
  const num = (/** @type {number | null} */ n) => div().flex_1().flex().justify_end().child(n === null ? "" : String(n));
  const plusId = `${id}-c`;
  const plus = fadeIn(div().id(plusId).absolute().top(PLUS_TOP).left(tokens.space.s3).size(PLUS_SIZE).rounded(tokens.radius.sm)
    .flex().items_center().justify_center().bg(c.actionSolid)
    .child(ringLayer({ id: `${plusId}-ring`, ui, isOn: isKey, radius: tokens.radius.sm }))
    .child(icon({ name: "plus", size: tokens.size.iconSm, color: c.onSolid }))
    .tooltip(getCommentOnText({ label: row.label }))
    .when(onComment !== null, (el) => el.cursor_pointer().on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      onComment?.(cx);
    })), { isIn: isHover || isKey, motion: ui.motion });
  return trackHover(h_flex().id(id).relative().w_full().items_start()
    .when(tint !== null, (el) => el.bg(tint ?? ""))
    .when(onComment !== null, (el) => el.cursor_pointer().on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onComment?.(cx)))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit, color: c.text, radius: 0 }).opacity(isLit ? LINE_HOVER_OPACITY : 0))
    .child(h_flex().relative().flex_none().w(GUTTER_W).gap(tokens.space.s3).pl(tokens.space.s4).pr(tokens.space.s3)
      .font_family(ui.mono).text_size(tokens.type.sm).line_height(LINE_HEIGHT).text_color(c.textSubtle)
      .child(num(row.o)).child(num(row.n)))
    .child(h_flex().relative().flex_1().min_w(0).pl(tokens.space.s3).overflow_hidden().whitespace_nowrap()
      .font_family(ui.mono).text_size(tokens.type.sm).line_height(LINE_HEIGHT)
      .child(div().flex_none().text_color(markColor).child(MARKS[row.kind]))
      .child(div().flex_none().text_color(c.textCode).child(toShownText(row.text))))
    .when(onComment !== null, (el) => el.child(plus)), { ui, id });
};

// ---------- review comments ----------

// A note under its line (desk.css .rc): a lavender rule and a quiet tint, no card; from the end
// of the gutter, at most 560 wide; its label in xs fg-subtle over the text.
/** @param {{ ui: Ui, id: string, label: string, right?: any, children: any[] }} params */
const noteBox = ({ ui, id, label, right = null, children }) => {
  const { tokens, c } = ui;
  return div().id(id).w_full().flex_none().pl(GUTTER_W).pr(tokens.space.s6).pt(tokens.space.s2).pb(tokens.space.s3)
    .child(v_flex().relative().w_full().max_w(NOTE_MAX_W).pl(tokens.space.s5).pr(tokens.space.s3).py(tokens.space.s3)
      .bg(c.chrome).rounded_r(tokens.radius.sm)
      .child(div().absolute().top(0).left(0).bottom(0).w(NOTE_RULE_W).bg(c.action))
      .child(h_flex().w_full().min_h(tokens.size.ctlHSm).items_center().gap(tokens.space.s3).text_size(tokens.type.xs).text_color(c.textSubtle)
        .child(div().flex_1().min_w(0).truncate().child(label))
        .when(right !== null, (el) => el.child(right)))
      .children(children));
};

// The note's text, line by line (desk.css .rc-t: base, 1.5, fg, pre-wrap).
/** @param {{ ui: Ui, text: string }} params */
const noteText = ({ ui, text }) => v_flex().w_full().pr(ui.tokens.space.s3).text_size(ui.tokens.type.base).line_height(NOTE_LINE_HEIGHT)
  .text_color(ui.c.text).font_family(ui.tokens.font.sans)
  .children(text.split("\n").map((line) => div().w_full().child(line.length ? line : " ")));

/** @param {{ ui: Ui, author: string, comment: import("../model/reviewDraft.js").ReviewComment }} params */
const commentNote = ({ ui, author, comment }) => noteBox({
  ui, id: `rc-${comment.id}`, label: comment.label,
  right: iconButton({ id: `rc-${comment.id}-del`, ui, iconName: "x", size: "sm", tooltip: REVIEW_COPY.delete, onClick: (cx) => {
    cx.stop_propagation();
    deleteReviewComment({ author, id: comment.id });
  } }),
  children: [noteText({ ui, text: comment.text })],
});

// The field under the line (desk.css .rc-new): the label, the text (↵ adds, ⇧↵ breaks the line,
// esc cancels), Cancel and Add comment. Under check (no text state) an empty box stands in.
/** @param {{ view: any, ui: Ui, author: string, path: string, label: string }} params */
const composerNote = ({ view, ui, author, path, label }) => {
  const { tokens, c } = ui;
  const rc = view.rc ?? null;
  const placeholder = getCommentOnText({ label });
  const isEmpty = !rc || rc.input.value() === "";
  const handleAdd = (/** @type {any} */ cx) => {
    if (!rc) return;
    if (addReviewComment({ author, path, label, text: rc.input.value() })) {
      rc.input.set_value("");
      rc.openKey = null;
      rc.focus.focus();
    } else {
      rc.input.focus();
    }
    cx.notify();
  };
  const handleCancel = (/** @type {any} */ cx) => {
    closeComposer();
    if (rc) {
      rc.openKey = null;
      rc.focus.focus();
    }
    cx.notify();
  };
  const field = div().id("rc-field").relative().w_full().min_h(FIELD_MIN_H).py(tokens.space.s2)
    .text_size(tokens.type.base).line_height(NOTE_LINE_HEIGHT).font_family(tokens.font.sans)
    .when(isEmpty, (el) => el.child(div().absolute().top(tokens.space.s2).left(0).text_color(c.textSubtle).child(placeholder)))
    .when(rc !== null, (el) => el.key_context(RC_CONTEXT)
      .on_action("rc-add", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAdd(cx))
      .on_action("rc-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        rc.input.replace("\n");
        cx.notify();
      })
      .on_action("rc-cancel", (/** @type {any} */ _e, /** @type {any} */ cx) => handleCancel(cx))
      .child(Textarea.new(rc.input).w_full().min_h(FIELD_MIN_H).text_size(tokens.type.base).text_color(c.text)));
  return noteBox({ ui, id: "rc-new", label, children: [
    field,
    h_flex().w_full().justify_end().gap(tokens.space.s2).mt(tokens.space.s2)
      .child(button({ id: "rc-cancel", ui, label: REVIEW_COPY.cancel, variant: "ghost", size: "sm", onClick: (cx) => {
        cx.stop_propagation();
        handleCancel(cx);
      } }))
      .child(button({ id: "rc-add", ui, label: REVIEW_COPY.add, variant: "primary", size: "sm", onClick: (cx) => {
        cx.stop_propagation();
        handleAdd(cx);
      } })),
  ] }).on_click((/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation());
};

// The bar under the lines once the author has a comment (desk.css .rv-bar).
/** @param {{ ui: Ui, author: DeskMember, list: import("../model/reviewDraft.js").ReviewComment[] }} params */
const reviewBar = ({ ui, author, list }) => {
  const { tokens, c } = ui;
  const bar = getReviewBar({ list, label: author.label });
  if (!bar) return null;
  return h_flex().id("rv-bar").flex_none().items_center().gap(tokens.space.s3).mx(tokens.space.s6).mb(tokens.space.s4).pt(tokens.space.s4)
    .border_t(1).border_color(c.hairline).text_size(tokens.type.sm).text_color(c.textMuted)
    .child(div().flex_shrink(1).min_w(0).truncate().child(bar.text))
    .child(div().flex_1())
    .child(button({ id: "rv-discard", ui, label: REVIEW_COPY.discard, variant: "ghost", size: "sm", onClick: (cx) => {
      cx.stop_propagation();
      discardReview({ author: author.id });
    } }))
    .child(button({ id: "rv-submit", ui, label: REVIEW_COPY.submit, variant: "primary", size: "sm", onClick: (cx) => {
      cx.stop_propagation();
      submitReview({ member: author, cx });
    } }));
};

// Opens the field under a line and gives it the keyboard (a new line starts an empty draft, as
// desk.js openComposer does).
/** @param {{ view: any, author: string, path: string, label: string, i: number, cx: any }} params */
const handleComment = ({ view, author, path, label, i, cx }) => {
  openComposer({ author, path, label });
  const rc = view.rc ?? null;
  if (rc) {
    rc.keyRow = i;
    rc.input.set_value("");
    rc.openKey = `${author}\0${path}\0${label}`;
    rc.input.focus();
  }
  cx.notify();
};

// The keyboard on the lines (desk.js: each line's + is a Tab stop): Tab and ↓ the next line, ⇧Tab
// and ↑ the one before; Tab past either end leaves the diff; ↵ or space comments.
/** @param {{ view: any, rows: DiffRow[], e: any, cx: any, onComment: (i: number, cx: any) => void }} params */
const handleLineKey = ({ view, rows, e, cx, onComment }) => {
  const rc = view.rc;
  if (!rc?.focus.is_focused()) return;
  const from = rc.keyRow ?? null;
  const at = from ?? getNextLineRow({ rows, from: null, step: 1 });
  switch (e.keystroke) {
    case "tab":
    case "down":
    case "shift-tab":
    case "up": {
      const step = e.keystroke === "tab" || e.keystroke === "down" ? 1 : -1;
      const next = from === null && step > 0 ? at : getNextLineRow({ rows, from: at, step });
      if (next === null) return;
      rc.keyRow = next;
      break;
    }
    case "enter":
    case "space":
      if (at === null) return;
      onComment(at, cx);
      break;
    default:
      return;
  }
  cx.stop_propagation();
  cx.notify();
};

/** @param {{ ui: Ui, title: string, text?: string | null }} params */
const note = ({ ui, title, text = null }) => v_flex().size_full().bg(ui.c.island).p(ui.tokens.space.s6)
  .child(emptyState({ ui, title, text }));

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  followDiff({ view });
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
  const world = readWorld();
  const author = getMember({ world, id: d.author });
  const review = checking() ? CHECK_REVIEW : readReviewStore();
  const composer = readComposerStore();
  const list = getAuthorComments({ review, author: d.author });
  const rc = view.rc ?? null;
  const isKeyOn = Boolean(rc?.focus.is_focused());
  const keyRow = isKeyOn ? (rc.keyRow ?? getNextLineRow({ rows, from: null, step: 1 })) : null;
  const firstLine = getNextLineRow({ rows, from: null, step: 1 });
  const commentAt = (/** @type {number} */ i, /** @type {any} */ cx) => {
    const row = rows[i];
    if (!row || row.kind === "hunk") return;
    handleComment({ view, author: d.author, path: d.path, label: row.label, i, cx });
  };
  /** @param {Exclude<DiffRow, { kind: "hunk" }>} row @param {number} i */
  const lineWithNotes = (row, i) => {
    const notes = getLineComments({ review, author: d.author, path: d.path, label: row.label });
    const isOpen = isComposerAt({ composer, author: d.author, path: d.path, label: row.label }) || (checking() && i === firstLine);
    return [
      lineRow({ ui, row, i, hasNotes: notes.length > 0 || isOpen, isKey: keyRow === i, onComment: author ? (cx) => commentAt(i, cx) : null }),
      ...notes.map((comment) => commentNote({ ui, author: d.author, comment })),
      ...(isOpen ? [composerNote({ view, ui, author: d.author, path: d.path, label: row.label })] : []),
    ];
  };
  const isCut = got.total > rows.length;
  // Named after the file: a scroll area keeps its position under its id, so each file keeps its own
  // scroll (brief). Not GPUI's lazy list: its rows may hold no handlers, and the hunk buttons,
  // the line hover and 5.5's comments need them, so rows stop at MAX_ROWS instead.
  const scrollId = `diff-scroll-${hashLines([keyOf(d)])}`;
  const bar = author ? reviewBar({ ui, author, list }) : null;
  let lines = v_flex().id(scrollId).flex_1().min_h(0).w_full().overflow_y_scroll().pb(tokens.space.s4)
    .children(rows.flatMap((row, i) => (row.kind === "hunk"
      ? [hunkRow({ ui, row, i, diff: d, state: hunks[row.hunk] ?? "unstaged", rows, diffs })]
      : lineWithNotes(row, i))))
    .when(isCut, (el) => el.child(div().id("diff-cut").w_full().px(tokens.space.s4).py(tokens.space.s3).text_size(tokens.type.xs)
      .text_color(c.textSubtle).child(getCutText({ total: got.total }))));
  if (rc) {
    lines = lines.track_focus(rc.focus).tab_index(0)
      .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => handleLineKey({ view, rows, e, cx, onComment: commentAt }));
  }
  return v_flex().id("diff").size_full().bg(c.island)
    .child(lines)
    .when(bar !== null, (el) => el.child(bar));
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
    button({ id: "diffhead-stage", ui, label: getStageLabel(info.stage), size: "slim", tooltip: isStaged ? "Unstage this file" : "Stage this file",
      onClick: (cx) => {
        cx.stop_propagation();
        toggleFileStage({ diff: d, isStaged });
      } }),
    button({ id: "diffhead-discard", ui, label: DIFF_COPY.discardFile, variant: "ghost", size: "slim", tooltip: "Discard this file's changes",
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

// One look at the shown diff: the composer closed from elsewhere (esc in the tab row, Submit,
// Discard, another tab) gives the keyboard back to the lines; the diff is read when it is new, after
// an action (diffTick), or 2 s after its last read. One round at a time; a round asked for meanwhile
// runs after it.
/** @param {{ view: any, cx: any }} params */
const diffRound = async ({ view, cx }) => {
  const watch = view.diffWatch;
  if (watch.isReading) {
    watch.isAgain = true;
    return;
  }
  watch.isReading = true;
  try {
    if (view.rc.openKey && readComposerStore().open === null) {
      view.rc.openKey = null;
      view.rc.input.blur();
      cx.notify();
    }
    const shown = isDemo() ? null : readShownDiff();
    const tick = Number(readStore("diffTick"));
    if (!shown?.diff.worktree) {
      watch.readKey = null;
      return;
    }
    const key = keyOf(shown.diff);
    if (key === watch.readKey && tick === watch.readTick && Date.now() - watch.readAt < READ_EVERY_MS) return;
    watch.readKey = key;
    watch.readTick = tick;
    watch.readAt = Date.now();
    await refresh({ view, cx, diff: shown.diff });
  } catch (error) {
    console.log(`gh44-desk: diff watch: ${error}`);
  } finally {
    watch.isReading = false;
    if (watch.isAgain) {
      watch.isAgain = false;
      void diffRound({ view, cx });
    }
  }
};

// From render (round 5): a new diff on the stage, an action (diffTick) or the composer closed
// elsewhere asks for a round one tick later, so the diff reads at once instead of at the loop's next
// wake. Renders follow every store change; nothing here writes.
/** @param {{ view: any }} params */
const followDiff = ({ view }) => {
  const watch = view.diffWatch;
  if (!watch || checking() || !view.asyncCx) return;
  const shown = isDemo() ? null : readShownDiff();
  const key = shown?.diff.worktree ? keyOf(shown.diff) : null;
  const tick = Number(readStore("diffTick"));
  const isComposerGone = Boolean(view.rc?.openKey) && readComposerStore().open === null;
  if (key === watch.seenKey && tick === watch.seenTick && !isComposerGone) return;
  watch.seenKey = key;
  watch.seenTick = tick;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => void diffRound({ view, cx }));
};

// Read the shown diff when it changes (followDiff), after an action (diffTick) and every 2 s while
// it shows. Round 5: the loop wakes every 2 s, not every 250 ms; renders bring the changes.
/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "diff") return;
  // Slice 5.5: the comment field and the lines' keyboard stop, kept on the view.
  const input = TextareaState.new({ rows: FIELD_ROWS.min });
  input.set_soft_wrap(true);
  input.set_auto_grow(FIELD_ROWS.min, FIELD_ROWS.max);
  view.rc = { input, focus: cx.focus_handle(), keyRow: null, openKey: null };
  view.diffWatch = { seenKey: null, seenTick: -1, readKey: null, readTick: -1, readAt: 0, isReading: false, isAgain: false };
  cx.bind_keys(RC_KEYS);
  input.on("change", (_e, cx) => cx.notify());
  cx.spawn(async (cx) => {
    for (;;) {
      await diffRound({ view, cx });
      await cx.sleep(READ_EVERY_MS);
    }
  });
};
