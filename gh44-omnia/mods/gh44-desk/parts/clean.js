// Clean mode (slice 4.1; 03 §2.4, §4.7; comps/shared/clean.js and clean.css): the member's session on
// the terminal's own surface (Lilex 13/1.6 on bg, up to about 108ch), only your prompts, the
// agent's replies, child reports as one dimmed line and a working line. The stage body's `clean`
// block draws the stage member; a Grid island's clean child draws props().member. The terminal keeps
// running behind it (the conductor only selects the stack child).
// Live sessions come from the transcript (io/transcript.js, read at once when a member shows, on a
// state change and every second while it works); demo sessions are the comp's (io/ask.js
// readDemoSession, so a permission answer plays out here too). The view sticks to the bottom while
// it is there, and keeps each member's scroll while this copy lives (a ScrollHandle per member).
import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { props, checking } from "herdr";
import { glyph } from "../ui/glyphs.js";
import { getCleanBlocks, getReplyParts, getRunWords, getMemberMode, MODE } from "../model/clean.js";
import { getMember } from "../model/world.js";
import { getStageMember } from "../model/tabs.js";
import { getWaitText } from "../model/states.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { readDemoSession } from "../io/ask.js";
import { isReportsOn } from "../io/settings.js";
import { readCleanSession } from "../io/transcript.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/clean.js").CleanBlock} CleanBlock */
/** @typedef {import("../model/clean.js").Run} Run */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// clean.css .tclean: mono 13px at line-height 1.6 (a bare number is a multiple of the size).
const TEXT = 13;
const LINE_HEIGHT = 1.6;
// One character of Lilex at 13px (0.6em, 06 change 81): the comp's 2ch marker column, 1ch gap and
// 108ch reading width.
const CH = TEXT * 0.6;
const MARK_W = 2 * CH;
const READ_W = 108 * CH;
// The prompt band's lavender bar (clean.css: inset 2px 0 0 var(--o-action)).
const BAR_W = 2;
// clean.css .tc-report .glyph { margin-top: 4px }.
const REPORT_GLYPH_TOP = 4;
// A live member's transcript is read again this often while it works (03 §2.4).
const READ_MS = 1_000;
// Members whose scroll this copy keeps at once; the oldest gives its handle to a new one.
const SCROLL_HANDLES = 8;
const NBSP = "\u00A0";

// The member this copy shows: a Grid island's, else the shown tab's stage member. Under `herdr-app
// check` the comp's lead, so check runs reports, lists and the working line.
/** @param {{ world: import("../model/world.js").DeskWorld }} params @returns {DeskMember | null} */
const readShownMember = ({ world }) => {
  const own = props()?.member;
  const id = typeof own === "string" && own ? own : getStageMember({ tabs: readStore("tabs"), active: readStore("active") });
  if (!id && checking()) return world.members.find((m) => m.lead === null && world.members.some((c) => c.lead === m.id)) ?? null;
  return getMember({ world, id });
};

// ── Reading ──

/** @param {{ view: any, cx: any, member: DeskMember }} params */
const readMember = async ({ view, cx, member }) => {
  const clean = view.clean;
  if (clean.reading.has(member.id)) return;
  clean.reading.add(member.id);
  try {
    const before = clean.reads[member.id] ?? null;
    const next = await readCleanSession({ member, read: before });
    clean.keys[member.id] = `${member.state}|${member.since}`;
    if (next !== before) {
      clean.reads[member.id] = next;
      cx.notify();
    }
  } finally {
    clean.reading.delete(member.id);
  }
};

// One round: the shown member, when it is in clean mode and live, is read when it was never read,
// changed state, or works.
/** @param {{ view: any, cx: any }} params */
const readRound = async ({ view, cx }) => {
  if (checking() || isDemo()) return;
  const member = readShownMember({ world: readWorld() });
  if (!member || getMemberMode({ modes: readStore("modes"), id: member.id }) !== MODE.clean) return;
  const isWorking = member.state === "working" || member.state === "quiet";
  const isNew = !(member.id in view.clean.reads) || view.clean.keys[member.id] !== `${member.state}|${member.since}`;
  if (isNew || isWorking) await readMember({ view, cx, member });
};

// ── Scroll ──

// The member's scroll handle (least recently shown gives its handle up when all are taken).
/** @param {{ view: any, id: string }} params @returns {any} */
const getHandle = ({ view, id }) => {
  const clean = view.clean;
  const order = clean.order.filter((x) => x !== id);
  let index = clean.handleOf[id];
  if (index === undefined) {
    const used = new Set(Object.values(clean.handleOf));
    index = clean.handles.findIndex((_h, i) => !used.has(i));
    if (index < 0) {
      const oldest = order.shift() ?? "";
      index = clean.handleOf[oldest] ?? 0;
      delete clean.handleOf[oldest];
      delete clean.counts[oldest];
    }
    clean.handleOf[id] = index;
  }
  clean.order = [...order, id];
  return clean.handles[index] ?? null;
};

/** @param {any} handle */
const isAtBottom = (handle) => {
  const content = handle.content_size().height;
  // Before the first layout everything is 0: start at the bottom.
  if (content <= 0) return true;
  return handle.offset().y + handle.viewport_size().height >= content - 1;
};

// New blocks while the view sits at the bottom (or a member shown for the first time): reveal the
// end marker after the next layout.
/** @param {{ view: any, id: string, count: number, handle: any }} params */
const followBottom = ({ view, id, count, handle }) => {
  const before = view.clean.counts[id];
  if (before === count) return;
  view.clean.counts[id] = count;
  if (handle && (before === undefined || isAtBottom(handle))) handle.scroll_to_item(1);
};

// ── Drawing ──

/** @param {{ ui: Ui, runs: Run[], id: string }} params */
const inline = ({ ui, runs, id }) => {
  const { c } = ui;
  if (runs.length === 1 && runs[0].style === "plain") return div().id(id).w_full().min_w(0).child(runs[0].text || " ");
  // Mixed marks: one piece per word, wrapping like text (GPUI has no inline text runs).
  return h_flex().id(id).w_full().min_w(0).flex_wrap().items_start().children(getRunWords(runs).map((w) => {
    const el = div().max_w_full().child(w.isSpaced ? `${w.text}${NBSP}` : w.text);
    switch (w.style) {
      case "plain":
        return el;
      case "strong":
        return el.font_weight(600).text_color(c.text);
      case "em":
        return el.italic().text_color(c.textMuted);
      case "code":
        // clean.css .tc-reply .body code { color: var(--gh44-sky) }.
        return el.text_color(c.palette.sky);
      default:
        throw new Error(`unknown run style: ${w.style}`);
    }
  }));
};

/** @param {{ ui: Ui, text: string, id: string }} params */
const replyBody = ({ ui, text, id }) => {
  const { tokens, c } = ui;
  const parts = getReplyParts(text);
  return v_flex().flex_1().min_w(0).children(parts.map((part, i) => {
    const pid = `${id}-${i}`;
    const el = v_flex().w_full().min_w(0).when(i < parts.length - 1, (x) => x.mb(tokens.space.s4));
    switch (part.kind) {
      case "p":
        return el.children(part.lines.map((runs, j) => inline({ ui, runs, id: `${pid}-${j}` })));
      case "list":
        // clean.css: each item on its own line behind a subtle "-".
        return el.children(part.items.map((runs, j) => h_flex().w_full().items_start()
          .child(div().flex_none().w(MARK_W).text_color(c.textSubtle).child("-"))
          .child(div().flex_1().min_w(0).child(inline({ ui, runs, id: `${pid}-${j}` })))));
      case "code":
        return el.text_color(c.textCode).children(part.lines.map((line) => div().w_full().child(line || " ")));
      default:
        throw new Error(`unknown reply part: ${/** @type {any} */ (part).kind}`);
    }
  }));
};

/** @param {{ ui: Ui, block: CleanBlock, isFirst: boolean }} params */
const blockView = ({ ui, block, isFirst }) => {
  const { tokens, c } = ui;
  switch (block.kind) {
    case "prompt":
      // clean.css .tc-prompt: a surface band, the lavender bar on its left, ❯ and the text semibold.
      return h_flex().id(`cl-${block.id}`).relative().w_full().items_start().gap(CH)
        .mt(isFirst ? 0 : tokens.space.s7).mb(tokens.space.s5).pt(tokens.space.s4).pb(tokens.space.s4).pl(tokens.space.s4).pr(tokens.space.s5)
        .bg(c.prompt).font_weight(600).text_color(c.text)
        .child(div().absolute().left(0).top(0).bottom(0).w(BAR_W).bg(c.action))
        .child(div().flex_none().w(MARK_W).text_color(c.action).child("❯"))
        .child(v_flex().flex_1().min_w(0).children(block.lines.map((line) => div().w_full().child(line || " "))));
    case "reply":
      // .tc-reply: the clay dot, then the markdown.
      return h_flex().id(`cl-${block.id}`).w_full().items_start().gap(CH).mb(tokens.space.s5).pl(tokens.space.s4)
        .child(div().flex_none().w(MARK_W).text_color(c.brand).child("●"))
        .child(replyBody({ ui, text: block.text, id: `cl-${block.id}-b` }));
    case "report":
      // .tc-report: the child's glyph, its name in fg, the rest dimmed.
      return h_flex().id(`cl-${block.id}`).w_full().items_start().gap(CH).my(tokens.space.s4).pl(tokens.space.s4).text_color(c.textMuted)
        .child(div().flex_none().w(MARK_W).pt(REPORT_GLYPH_TOP)
          .child(glyph({ id: `cl-${block.id}-g`, state: block.state, tokens, motion: ui.motion, isLabelled: true })))
        .child(div().flex_1().min_w(0).child(inline({ ui, id: `cl-${block.id}-t`, runs: [
          { text: block.label, style: "strong" },
          { text: ` ${block.word}${block.result ? `: ${block.result}` : ""}`, style: "plain" },
        ] })));
    case "working":
      // .tc-working: the spinning glyph and "Working · 6m".
      return h_flex().id("cl-working").w_full().items_center().gap(CH).mt(tokens.space.s5).pl(tokens.space.s4).text_color(c.textSubtle)
        .child(glyph({ id: "cl-working-g", state: block.state, tokens, motion: ui.motion }))
        .child(div().min_w(0).child(block.text));
    default:
      throw new Error(`unknown clean block: ${/** @type {any} */ (block).kind}`);
  }
};

// Live only, before the first read lands or when no transcript is found here.
/** @param {{ ui: Ui, text: string }} params */
const note = ({ ui, text }) => div().pl(ui.tokens.space.s4).text_color(ui.c.textSubtle).child(text);

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const m = readShownMember({ world });
  const root = div().id("clean").relative().size_full().bg(c.island).overflow_hidden();
  if (!m) return root;
  const isLive = !isDemo();
  const read = isLive ? view.clean.reads[m.id] ?? null : null;
  // A member shown for the first time is read at once, not at the next round.
  if (isLive && !read && view.asyncCx && !checking() && getMemberMode({ modes: readStore("modes"), id: m.id }) === MODE.clean) {
    view.asyncCx.timer.after(0, (cx) => void readMember({ view, cx, member: m }));
  }
  const labels = Object.fromEntries(world.members.map((x) => [x.id, x.label]));
  const entries = isLive ? read?.entries ?? [] : readDemoSession(m.id);
  const blocks = getCleanBlocks({ entries, state: m.state, wait: getWaitText({ since: m.since, now: world.now }), showReports: isReportsOn(), labels });
  /** @type {any[]} */
  const children = blocks.map((block, i) => blockView({ ui, block, isFirst: i === 0 }));
  if (isLive && !read) children.unshift(note({ ui, text: `Reading the transcript of ${m.label}…` }));
  else if (isLive && read?.path === null) children.unshift(note({ ui, text: `No transcript of ${m.label} on this machine. ⌘\\ shows its terminal.` }));
  const handle = checking() ? null : getHandle({ view, id: m.id });
  followBottom({ view, id: m.id, count: blocks.length, handle });
  let area = v_flex().id(`clean-scroll-${m.id}`).size_full().overflow_y_scroll();
  if (handle) area = area.track_scroll(handle);
  return root.child(area
    .child(v_flex().id("clean-col").w_full().max_w(READ_W).flex_none().pt(tokens.space.s5).px(tokens.space.s6).pb(tokens.space.s6)
      .font_family(ui.mono).text_size(TEXT).line_height(LINE_HEIGHT).text_color(c.text)
      .children(children))
    // The end marker followBottom reveals.
    .child(div().id("clean-end").flex_none().h(1).w_full()));
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  view.clean = { reads: {}, keys: {}, reading: new Set(), handles: [], handleOf: {}, order: [], counts: {} };
  if (checking()) return;
  // ScrollHandles are made in init (gpui-base).
  view.clean.handles = Array.from({ length: SCROLL_HANDLES }, () => ScrollHandle.new());
  cx.spawn(async (cx) => {
    for (;;) {
      try {
        await readRound({ view, cx });
      } catch (error) {
        console.log(`gh44-desk: clean view read failed: ${error}`);
      }
      await cx.sleep(READ_MS);
    }
  });
};
