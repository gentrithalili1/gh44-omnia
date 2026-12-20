// Clean mode (slice 4.1; 03 §2.4, §4.7; comps/shared/clean.js and clean.css): the member's session on
// the terminal's own surface (Lilex 13/1.6 on bg, up to about 108ch), only your prompts, the
// agent's replies, sub agent reports as reply cards, the skills it ran and a working line (round 7
// items 14 and 15: links open, an agent link focuses that agent). The stage body's `clean`
// block draws the stage member; a Grid island's clean child draws props().member. The terminal keeps
// running behind it (the conductor only selects the stack child).
// Live sessions come from the transcript (io/transcript.js, read at once when a member shows, on a
// state change and every second while it works); demo sessions are the comp's (io/ask.js
// readDemoSession, so a permission answer plays out here too). The view sticks to the bottom while
// it is there, and keeps each member's scroll while this copy lives (a ScrollHandle per member).
// Slice 4.2: clean mode talks. Under the session, a permission waits as the comp's ask block (1, 2,
// 3 and ⌘\ Open in terminal; digits answer while it has the keyboard), a question menu as one key
// per option, a sign-in or unknown menu as Open in terminal only; under the view, the ❯ input
// (↵ sends with hc send, ⇧↵ breaks the line, a lone 1 to 3 answers what waits; / at the start picks
// a skill or command, @ a file, as Claude Code's prompt does). The input takes
// the keyboard when omnia.desk.focusInput names this copy's member (a switch to Clean).
import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, Textarea, TextareaState } from "gpui-base";
import { props, checking, panes as livePanes } from "herdr";
import { glyph } from "../ui/glyphs.js";
import { hoverLayer, trackHover, isHovered, ringLayer } from "../ui/kit.js";
import { getCleanAsk, getDigitAnswer, getInputPlaceholder, getSessionLabel, getDemoAsk } from "../model/permission.js";
import { getCleanBlocks, getReplyParts, getRunWords, getMemberMode, MODE } from "../model/clean.js";
import { getMember } from "../model/world.js";
import { getStageMember } from "../model/tabs.js";
import { getWaitText } from "../model/states.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { readDemoSession, readDemoScreen } from "../io/ask.js";
import { isReportsOn } from "../io/settings.js";
import { readCleanSession } from "../io/transcript.js";
import { readMany } from "../io/hc.js";
import { showToast } from "../io/toasts.js";
import { setMemberMode } from "../io/mode.js";
import { answerCleanPermission, answerCleanQuestion, sendCleanMessage, readFocusAsk } from "../io/cleanAsk.js";
import { readAddressMember } from "../io/paneMember.js";
import { claimCleanPane, leaveMemberCleanPane } from "../io/cleanPane.js";
import { getCleanPaneOf } from "../model/cleanPane.js";
import { loadCleanList, readCleanList, readMemberFolder } from "../io/cleanInput.js";
import { getCleanQuery, getSkillMatches, insertCleanPick } from "../model/cleanInput.js";
import { getPathMatches } from "../lib/agents/triggers.js";
import { getAgentLinkAddress } from "../lib/agents/agentLink.js";
import { putOnStage } from "../io/stage.js";
import { openUrl } from "../io/shell.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/clean.js").CleanBlock} CleanBlock */
/** @typedef {import("../model/clean.js").Run} Run */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/permission.js").CleanAsk} CleanAsk */
/** @typedef {import("../model/permission.js").AnswerChoice} AnswerChoice */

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
// A live member's transcript is read again this often while it works (03 §2.4).
const READ_MS = 1_000;
// Members whose scroll this copy keeps at once; the oldest gives its handle to a new one.
const SCROLL_HANDLES = 8;
const NBSP = "\u00A0";
// clean.css .tc-key: 26px, mono 12px; .tc-ask .cmd sits 3ch in; .why is 12px.
const KEY_H = 26;
const KEY_TEXT = 12;
const CMD_INDENT = 3 * CH;
// The input grows with its text up to 6 lines (clean.css .tc-input textarea: max-height 9.6em).
const INPUT_ROWS = { min: 1, max: 6 };
const INPUT_CONTEXT = "DeskCleanIn";
// While the / or @ list shows, the arrows walk it, ↵ or ⇥ picks and esc closes it.
const PICK_CONTEXT = "DeskCleanPick";
const INPUT_KEYS = [
  ...[
    { keystroke: "enter", action: "clean-send" },
    { keystroke: "shift-enter", action: "clean-newline" },
  ].map((k) => ({ ...k, context: `${INPUT_CONTEXT} > Input` })),
  ...[
    { keystroke: "up", action: "clean-pick-prev" },
    { keystroke: "down", action: "clean-pick-next" },
    { keystroke: "enter", action: "clean-pick" },
    { keystroke: "tab", action: "clean-pick" },
    { keystroke: "escape", action: "clean-pick-dismiss" },
  ].map((k) => ({ ...k, context: `${PICK_CONTEXT} > Input` })),
];
// The / @ list's rows at most (the New agent box's PICK_ROWS).
const PICK_ROWS = 6;
// The report card's state bar, as the prompt band's (BAR_W).
const CARD_BAR = { done: "done", blocked: "blocked", needs: "needs" };
const ASK_CONTEXT = "DeskCleanAsk";
// A focusInput request older than this is history (a reload), not a request (as the sidebar's treeAsk).
const FOCUS_FRESH_MS = 3_000;
// The input takes the keyboard this long after the request, once the conductor showed the clean view.
const FOCUS_DELAY_MS = 60;
// A message typed here shows as a prompt until the transcript has it, at most this long.
const PENDING_MS = 60_000;
// How many of the session's last entries are searched for a pending message.
const PENDING_LOOKBACK = 6;
// The digit keys a focused ask block answers with (desk.js: 1, 2, 3 in .tc-ask).
const DIGIT = /^[1-9]$/;
const COPY = {
  asks: "Permission needed",
  /** @param {string} label @param {string} tool */
  wantsToRun: (label, tool) => `${label} wants to run ${tool}`,
  /** @param {string} label */
  asksYou: (label) => `${label} asks`,
  /** @param {string} label */
  signIn: (label) => `${label} needs you to sign in`,
  /** @param {string} label */
  waits: (label) => `${label} waits on you in the terminal`,
  once: "Allow once",
  deny: "Deny",
  terminal: "Open in terminal",
  terminalKey: "⌘\\",
  keysGo: "Keys go to the same terminal (hc keys).",
  other: "To type your own answer, open the terminal.",
  terminalOnly: "Clean mode cannot answer this one: answer it in the terminal.",
  /** @param {string} key @param {string} label */
  sent: (key, label) => `Sent ${key} to ${label} (hc keys, same terminal).`,
  /** @param {string} label @param {string} reason */
  answerFailed: (label, reason) => `Could not answer ${label}: ${reason}`,
  /** @param {string} label @param {string} reason */
  sendFailed: (label, reason) => `Could not send your message to ${label}: ${reason}`,
  /** @param {string} label */
  inputLabel: (label) => `Message ${label}`,
  ranSkill: "Ran skill",
  subAgent: "Sub agent",
  leadBrief: "Lead brief",
  /** @param {string | null} from */
  messageFrom: (from) => (from ? `Message from ${from}` : "Message from an agent"),
  showNote: "Show the full text",
  hideNote: "Hide it",
  /** @param {string} label */
  focusAgent: (label) => `Show ${label}`,
  /** @param {string} label */
  agentGone: (label) => `${label} is gone: its terminal ended or is on another machine.`,
  /** @param {string} reason */
  openFailed: (reason) => `Could not open the link: ${reason}`,
  pickHint: "↑↓ choose · ↵ or ⇥ pick · esc close",
};

// The member this copy shows: a Grid island's or a slot's (a pane of the team's tab, round 6; in demo
// mode a render probe's address, io/paneMember.js), else the shown tab's stage member. Under
// `herdr-app check` the comp's lead, so check runs reports, lists and the working line.
/** @param {{ world: import("../model/world.js").DeskWorld }} params @returns {DeskMember | null} */
const readShownMember = ({ world }) => {
  const own = props()?.member;
  if (typeof own === "string" && own) return readAddressMember({ world, address: own });
  const id = getStageMember({ tabs: readStore("tabs"), active: readStore("active") });
  if (!id && checking()) return world.members.find((m) => m.lead === null && world.members.some((c) => c.lead === m.id)) ?? null;
  return getMember({ world, id });
};

// Is this member's clean view on screen? A slot always shows it (round 6: a pane in Clean, or a
// child with no pane in its lead's tab); the stage and Grid's islands when its mode is clean.
/** @param {{ member: DeskMember }} params */
const isCleanShown = ({ member }) => props()?.slot === true
  || getMemberMode({ modes: readStore("modes"), id: member.id }) === MODE.clean;

// ── Reading ──

// The last read and screen of each member, kept while Herdr runs and shared by every copy (module
// scope is the mod's): a new clean pane starts from them instead of "Reading the transcript…".
const LAST = { reads: /** @type {Record<string, any>} */ ({}), screens: /** @type {Record<string, any>} */ ({}) };

// A clean pane (Clean per pane, io/cleanPane.js) claims itself when the head that split it has not
// yet: it is recorded as its member's, zoomed and focused. Its props name the member's own pane.
const CLAIM_AFTER_MS = [0, 16, 60, 150, 300];
/** @param {{ cx: any }} params */
const claimOwnPane = ({ cx }) => {
  const own = props() ?? {};
  if (own.slot !== true || typeof own.from !== "string" || typeof own.member !== "string") return;
  const member = own.member;
  const pane = own.from;
  for (const ms of CLAIM_AFTER_MS) {
    cx.timer.after(ms, () => {
      const panes = /** @type {any[]} */ (livePanes() ?? []);
      if (!getCleanPaneOf({ cleanPanes: readStore("cleanPanes"), panes, member })) claimCleanPane({ member, pane });
    });
  }
};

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

// The wait a screen read belongs to: a new wait (or a new msg) reads the dialog again.
/** @param {DeskMember} member */
const getScreenKey = (member) => `${member.state}|${member.reason}|${member.since}|${member.msg}`;

// A member that waits on you: its screen holds the dialog (the menu's keys and labels, the why).
/** @param {{ view: any, cx: any, member: DeskMember }} params */
const readScreen = async ({ view, cx, member }) => {
  const clean = view.clean;
  const key = getScreenKey(member);
  if (member.state !== "needs" || clean.screens[member.id]?.key === key || clean.reading.has(`screen:${member.id}`)) return;
  clean.reading.add(`screen:${member.id}`);
  try {
    const text = (await readMany({ terminals: [member.id], lines: 0 }))[member.id] ?? null;
    clean.screens[member.id] = { key, text };
    cx.notify();
  } catch (error) {
    // The ask still draws from hc's msg, with Claude Code's usual keys.
    clean.screens[member.id] = { key, text: null };
    console.log(`gh44-desk: screen of ${member.id} not read for clean mode: ${error}`);
  } finally {
    clean.reading.delete(`screen:${member.id}`);
  }
};

// One round: the shown member, when it is in clean mode and live, is read when it was never read,
// changed state, or works; its screen when it starts to wait on you.
/** @param {{ view: any, cx: any }} params */
const readRound = async ({ view, cx }) => {
  if (checking() || isDemo()) return;
  const member = readShownMember({ world: readWorld() });
  if (!member || !isCleanShown({ member })) return;
  const isWorking = member.state === "working" || member.state === "quiet";
  const isNew = !(member.id in view.clean.reads) || view.clean.keys[member.id] !== `${member.state}|${member.since}`;
  if (isNew || isWorking) await readMember({ view, cx, member });
  await readScreen({ view, cx, member });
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

// A link: an agent link ([1 · joke-1](http://omnia.localhost/agent/t267)) puts that agent on the
// stage and focuses its pane, as its sidebar row does; any other opens in the browser.
/** @param {{ href: string, text: string, cx: any }} params */
const handleLink = ({ href, text, cx }) => {
  const address = getAgentLinkAddress(href);
  if (address) {
    if (putOnStage({ id: address }).status === "unknown") showToast({ text: COPY.agentGone(text) });
    return;
  }
  cx.spawn(async () => {
    const outcome = await openUrl({ url: href });
    if (outcome.status === "failed") showToast({ text: COPY.openFailed(outcome.reason) });
  });
};

/** @param {{ ui: Ui, runs: Run[], id: string }} params */
const inline = ({ ui, runs, id }) => {
  const { c } = ui;
  if (runs.length === 1 && runs[0].style === "plain") return div().id(id).w_full().min_w(0).child(runs[0].text || " ");
  // A link's words are one link: hovering one underlines them all.
  const linkText = (/** @type {string} */ href) => runs.filter((r) => r.href === href).map((r) => r.text).join(" ");
  // Mixed marks: one piece per word, wrapping like text (GPUI has no inline text runs).
  return h_flex().id(id).w_full().min_w(0).flex_wrap().items_start().children(getRunWords(runs).map((w, i) => {
    const el = div().max_w_full().child(w.isSpaced ? `${w.text}${NBSP}` : w.text);
    switch (w.style) {
      case "link": {
        const href = w.href ?? "";
        const linkId = `${id}-l-${href}`;
        return trackHover(el.id(`${id}-w${i}`).text_color(c.action).cursor_pointer().when(isHovered({ ui, id: linkId }), (x) => x.underline())
          .tooltip(getAgentLinkAddress(href) ? COPY.focusAgent(linkText(href)) : href)
          .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
            cx.stop_propagation();
            handleLink({ href, text: linkText(href), cx });
          }), { ui, id: linkId });
      }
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

// A skill or command by name (`/gh44-plan`): lavender mono on its tint, as a run skill stands out.
/** @param {{ ui: Ui, name: string }} params */
const skillChip = ({ ui, name }) => div().flex_none().px(ui.tokens.space.s2).rounded(ui.tokens.radius.sm)
  .bg(ui.c.actionTint).text_color(ui.c.action).font_weight(600).child(name);

// A sub agent's report as its reply (round 7 item 15): a card with the state's bar, its glyph, its
// name as its pane title (`1 · joke-1`, a link that focuses it) and state, then the result as
// markdown.
/** @param {{ ui: Ui, block: Extract<CleanBlock, { kind: "report" }> }} params */
const reportCard = ({ ui, block }) => {
  const { tokens, c } = ui;
  const id = `cl-${block.id}`;
  const nameId = `${id}-name`;
  const bar = c[CARD_BAR[block.state]];
  return div().w_full().min_w(0).mb(tokens.space.s5).pl(tokens.space.s4).child(v_flex().id(id).relative().w_full().min_w(0).pt(tokens.space.s4).pb(tokens.space.s4).pl(tokens.space.s5).pr(tokens.space.s5)
    .rounded(tokens.radius.md).border(1).border_color(c.hairline).bg(c.surface)
    .child(div().absolute().left(0).top(0).bottom(0).w(BAR_W).rounded_l(tokens.radius.md).bg(bar))
    .child(h_flex().w_full().min_w(0).items_center().gap(CH)
      .child(glyph({ id: `${id}-g`, state: block.state, tokens, motion: ui.motion, isLabelled: true }))
      .child(trackHover(div().id(nameId).flex_none().font_weight(600).text_color(c.text).cursor_pointer()
        .when(isHovered({ ui, id: nameId }), (x) => x.underline())
        .tooltip(COPY.focusAgent(block.label))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
          cx.stop_propagation();
          if (putOnStage({ id: block.address }).status === "unknown") showToast({ text: COPY.agentGone(block.label) });
        })
        .child(block.label), { ui, id: nameId }))
      .child(div().flex_none().text_color(c.textMuted).child(block.word))
      .child(div().flex_1())
      .child(div().flex_none().text_size(KEY_TEXT).text_color(c.textSubtle).child(COPY.subAgent)))
    .when(block.result !== "", (x) => x.child(div().w_full().min_w(0).mt(tokens.space.s3).pl(MARK_W + CH)
      .child(replyBody({ ui, text: block.result, id: `${id}-b` })))));
};

// Text Omnia or another agent typed in (the lead brief, an agent's message), not you: one line,
// ◆ and its title, the first words dimmed after it; a click opens the whole text under it.
/** @param {{ view: any, ui: Ui, block: Extract<CleanBlock, { kind: "note" }>, memberId: string }} params */
const noteView = ({ view, ui, block, memberId }) => {
  const { tokens, c } = ui;
  const id = `cl-${block.id}`;
  const key = `${memberId}:${block.id}:${block.text.length}`;
  const isOpen = view.clean.openNotes.has(key);
  const isHover = isHovered({ ui, id });
  const title = block.note === "brief" ? COPY.leadBrief : COPY.messageFrom(block.from);
  const preview = block.text.replace(/[*`#]/g, "").replace(/\s+/g, " ").trim();
  const line = trackHover(h_flex().id(id).w_full().min_w(0).items_center().gap(CH).cursor_pointer().text_color(isHover ? c.text : c.textMuted)
    .child(div().flex_none().w(MARK_W).text_color(c.action).child("◆"))
    .child(div().flex_none().font_weight(600).child(title))
    .child(div().flex_none().text_color(c.textSubtle).child(isOpen ? "▾" : "▸"))
    .when(!isOpen, (x) => x.child(div().flex_1().min_w(0).truncate().text_color(c.textSubtle).child(preview)))
    .tooltip(isOpen ? COPY.hideNote : COPY.showNote)
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (isOpen) view.clean.openNotes.delete(key);
      else view.clean.openNotes.add(key);
      cx.notify();
    }), { ui, id });
  return v_flex().w_full().min_w(0).mb(tokens.space.s5).pl(tokens.space.s4)
    .child(line)
    .when(isOpen, (x) => x.child(div().w_full().min_w(0).mt(tokens.space.s3).pl(MARK_W + CH).text_color(c.textMuted)
      .child(replyBody({ ui, text: block.text, id: `${id}-b` }))));
};

/** @param {{ view: any, ui: Ui, block: CleanBlock, isFirst: boolean, memberId: string }} params */
const blockView = ({ view, ui, block, isFirst, memberId }) => {
  const { tokens, c } = ui;
  switch (block.kind) {
    case "prompt": {
      // clean.css .tc-prompt: a surface band, the lavender bar on its left, ❯ and the text semibold.
      // A slash command you typed shows as a skill chip (round 7 item 14).
      const command = block.command && block.lines[0]?.startsWith(block.command) ? block.command : null;
      const lines = block.lines.map((line, j) => {
        if (j > 0 || !command) return div().w_full().child(line || " ");
        const rest = line.slice(command.length).trim();
        return h_flex().w_full().min_w(0).items_start().gap(CH)
          .child(skillChip({ ui, name: command }))
          .when(rest !== "", (x) => x.child(div().flex_1().min_w(0).child(rest)));
      });
      return h_flex().id(`cl-${block.id}`).relative().w_full().items_start().gap(CH)
        .mt(isFirst ? 0 : tokens.space.s7).mb(tokens.space.s5).pt(tokens.space.s4).pb(tokens.space.s4).pl(tokens.space.s4).pr(tokens.space.s5)
        .bg(c.prompt).font_weight(600).text_color(c.text)
        .child(div().absolute().left(0).top(0).bottom(0).w(BAR_W).bg(c.action))
        .child(div().flex_none().w(MARK_W).text_color(c.action).child("❯"))
        .child(v_flex().flex_1().min_w(0).children(lines));
    }
    case "reply":
      // .tc-reply: the clay dot, then the markdown.
      return h_flex().id(`cl-${block.id}`).w_full().items_start().gap(CH).mb(tokens.space.s5).pl(tokens.space.s4)
        .child(div().flex_none().w(MARK_W).text_color(c.brand).child("●"))
        .child(replyBody({ ui, text: block.text, id: `cl-${block.id}-b` }));
    case "report":
      return reportCard({ ui, block });
    case "note":
      return noteView({ view, ui, block, memberId });
    case "skill":
      // A skill the agent ran (its Skill tool call), as Claude Code marks it.
      return h_flex().id(`cl-${block.id}`).w_full().items_center().gap(CH).mb(tokens.space.s5).pl(tokens.space.s4).text_color(c.textSubtle)
        .child(div().flex_none().w(MARK_W).text_color(c.action).child("✦"))
        .child(div().flex_none().child(COPY.ranSkill))
        .child(skillChip({ ui, name: `/${block.name}` }));
    case "working":
      // .tc-working: the spinning glyph and "Working · 6m".
      return h_flex().id("cl-working").w_full().items_center().gap(CH).mt(tokens.space.s5).pl(tokens.space.s4).text_color(c.textSubtle)
        .child(glyph({ id: "cl-working-g", state: block.state, tokens, motion: ui.motion }))
        .child(div().min_w(0).child(block.text));
    default:
      throw new Error(`unknown clean block: ${/** @type {any} */ (block).kind}`);
  }
};

// ── Asking (slice 4.2) ──

// What waits on the member: the comp's ask in demo mode (its stand-in question too), else hc's
// status with the screen this copy read.
/** @param {{ view: any, m: DeskMember }} params @returns {CleanAsk | null} */
const readCleanAsk = ({ view, m }) => {
  if (m.state !== "needs") return null;
  if (isDemo()) {
    const demo = getDemoAsk(readDemoSession(m.id));
    if (demo) return { kind: "permission", ask: demo };
    return getCleanAsk({ status: m, screen: readDemoScreen(m.id) });
  }
  const screen = view.clean.screens[m.id];
  return getCleanAsk({ status: m, screen: screen?.key === getScreenKey(m) ? screen.text : null });
};

/** @param {{ label: string, outcome: { status: "sent", key: string } | { status: "failed", key: string, reason: string } }} params */
const toastAnswer = ({ label, outcome }) => {
  switch (outcome.status) {
    case "sent":
      showToast({ text: COPY.sent(outcome.key, label) });
      return;
    case "failed":
      showToast({ text: COPY.answerFailed(label, outcome.reason) });
      return;
    default:
      throw new Error(`unknown answer outcome: ${/** @type {any} */ (outcome).status}`);
  }
};

// A key of the ask block or a digit: answer the permission (desk.js answer()), pick the question's
// option, or show the terminal (⌘\, desk.js answer(id, "terminal")).
/** @param {{ m: DeskMember, answer: { kind: "permission", choice: AnswerChoice } | { kind: "question", key: string, label: string } | { kind: "terminal" }, cx: any }} params */
const handleAnswer = ({ m, answer, cx }) => {
  switch (answer.kind) {
    case "terminal":
      if (!leaveMemberCleanPane({ member: m.id })) setMemberMode({ id: m.id, mode: MODE.term });
      return;
    case "permission":
      cx.spawn(async (/** @type {any} */ acx) => toastAnswer({ label: m.label, outcome: await answerCleanPermission({ world: readWorld(), member: m, choice: answer.choice, cx: acx }) }));
      return;
    case "question":
      cx.spawn(async () => toastAnswer({ label: m.label, outcome: await answerCleanQuestion({ member: m, key: answer.key, label: answer.label }) }));
      return;
    default:
      throw new Error(`unknown clean answer: ${/** @type {any} */ (answer).kind}`);
  }
};

// clean.css .tc-key: a bordered mono key, its number in ochre (lavender on the primary one).
/** @param {{ ui: Ui, id: string, keyText: string, label: string, isPrimary?: boolean, tooltip?: string | null, onClick: (cx: any) => void }} params */
const askKey = ({ ui, id, keyText, label, isPrimary = false, tooltip = null, onClick }) => {
  const { tokens, c } = ui;
  const isHover = isHovered({ ui, id });
  const el = h_flex().id(id).relative().flex_none().h(KEY_H).items_center().px(tokens.space.s4).rounded(tokens.radius.sm)
    .border(1).border_color(isPrimary ? c.action : c.border).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.hover, radius: tokens.radius.sm }))
    .child(h_flex().relative().items_center().gap(CH).font_family(ui.mono).text_size(KEY_TEXT).text_color(c.text).whitespace_nowrap()
      .child(div().font_weight(600).text_color(isPrimary ? c.action : c.needsText).child(keyText))
      .child(div().child(label)))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  const tracked = trackHover(el, { ui, id });
  return tooltip ? tracked.tooltip(tooltip) : tracked;
};

// The keys of what waits, in the menu's order: { keyText, label, answer, isPrimary, tooltip }.
/** @param {{ m: DeskMember, cleanAsk: CleanAsk }} params */
const getAskKeys = ({ m, cleanAsk }) => {
  const terminal = { keyText: COPY.terminalKey, label: COPY.terminal, answer: /** @type {const} */ ({ kind: "terminal" }), isPrimary: false, tooltip: null };
  switch (cleanAsk.kind) {
    case "permission": {
      const { ask } = cleanAsk;
      const keyOf = (/** @type {AnswerChoice} */ choice) => ask.options.find((o) => o.choice === choice)?.key ?? null;
      const session = getSessionLabel(ask);
      return [
        { choice: /** @type {AnswerChoice} */ ("once"), label: COPY.once, isPrimary: true },
        { choice: /** @type {AnswerChoice} */ ("session"), label: session, isPrimary: false },
        { choice: /** @type {AnswerChoice} */ ("deny"), label: COPY.deny, isPrimary: false },
      ].flatMap((k) => {
        const keyText = keyOf(k.choice);
        if (!keyText || !k.label) return [];
        return [{ keyText, label: k.label, answer: { kind: /** @type {const} */ ("permission"), choice: k.choice }, isPrimary: k.isPrimary, tooltip: null }];
      }).concat([terminal]);
    }
    case "question":
      return cleanAsk.options.map((o, i) => ({
        keyText: o.key, label: o.label, answer: { kind: /** @type {const} */ ("question"), key: o.key, label: o.label }, isPrimary: i === 0, tooltip: o.description,
      })).concat([terminal]);
    case "terminal":
      return [terminal];
    default:
      throw new Error(`unknown clean ask for ${m.id}: ${/** @type {any} */ (cleanAsk).kind}`);
  }
};

// The comp's askBlock (clean.css .tc-ask): an ochre frame with what waits, the command or question,
// the keys and the why line. It takes the keyboard on a click or Tab, and digits answer then.
/** @param {{ view: any, ui: Ui, m: DeskMember, cleanAsk: CleanAsk }} params */
const askBlock = ({ view, ui, m, cleanAsk }) => {
  const { tokens, c } = ui;
  const id = `cl-ask-${m.id}`;
  const keys = getAskKeys({ m, cleanAsk });
  const head = cleanAsk.kind === "permission" ? COPY.wantsToRun(m.label, cleanAsk.ask.tool)
    : cleanAsk.kind === "question" ? COPY.asksYou(m.label)
      : cleanAsk.reason === "auth" ? COPY.signIn(m.label) : COPY.waits(m.label);
  const body = cleanAsk.kind === "permission" ? cleanAsk.ask.command : cleanAsk.question ?? "";
  const why = cleanAsk.kind === "permission" ? [cleanAsk.ask.why, COPY.keysGo].filter(Boolean).join(" ")
    : cleanAsk.kind === "question" ? [COPY.keysGo, cleanAsk.hasOther ? COPY.other : null].filter(Boolean).join(" ")
      : COPY.terminalOnly;
  const handle = view.cleanAsk?.handle ?? null;
  // The focus ring inside the frame shows the block has the keyboard (digits answer then).
  let el = v_flex().id(id).relative().w_full().my(tokens.space.s6).py(tokens.space.s4).px(tokens.space.s5)
    .border(1).border_color(c.needs).rounded(tokens.radius.sm)
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: Boolean(handle?.is_focused()), radius: tokens.radius.sm }))
    .child(h_flex().w_full().items_center().gap(CH).font_weight(600).text_color(c.needsText)
      .child(glyph({ id: `${id}-g`, state: "needs", tokens, motion: ui.motion }))
      .child(div().min_w(0).child(head)))
    .when(body !== "", (x) => x.child(v_flex().w_full().min_w(0).mt(tokens.space.s3).mb(tokens.space.s4).pl(CMD_INDENT)
      .text_color(cleanAsk.kind === "permission" ? c.textCode : c.text)
      .children(body.split("\n").map((line) => div().w_full().min_w(0).child(line || " ")))))
    .when(body === "", (x) => x.child(div().h(tokens.space.s4)))
    .child(h_flex().w_full().flex_wrap().gap(tokens.space.s3).children(keys.map((k, i) => askKey({
      ui, id: `${id}-k${i}`, keyText: k.keyText, label: k.label, isPrimary: k.isPrimary, tooltip: k.tooltip,
      onClick: (cx) => handleAnswer({ m, answer: k.answer, cx }),
    }))))
    .child(div().w_full().mt(tokens.space.s4).text_size(KEY_TEXT).text_color(c.textSubtle).child(why));
  if (!handle) return el;
  // Digits answer while the block has the keyboard (desk.js: keydown in .tc-ask, capture phase).
  el = el.key_context(ASK_CONTEXT).track_focus(handle).tab_index(0)
    .on_mouse_down("left", () => handle.focus())
    .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      const keystroke = String(e?.keystroke ?? "");
      if (!DIGIT.test(keystroke)) return;
      const answer = getDigitAnswer({ text: keystroke, cleanAsk });
      if (!answer) return;
      cx.stop_propagation();
      handleAnswer({ m, answer, cx });
    });
  return el.tooltip(COPY.asks);
};

/** @type {CleanAsk[]} */
const CHECK_ASKS = [
  { kind: "permission", ask: { tool: "Bash", command: "python3 x.py \\\n  --y", options: [{ key: "1", label: "Yes", choice: "once" }, { key: "2", label: "Yes, for this session", choice: "session" }, { key: "3", label: "No", choice: "deny" }], why: "Why.", question: null } },
  { kind: "question", title: null, question: "Which?", options: [{ key: "1", label: "A", description: "First" }, { key: "2", label: "B", description: null }], hasOther: true },
  { kind: "terminal", reason: "auth", question: null },
];

// ── The input (desk.js .b-input under the clean view) ──

// The input holds the draft of the member it shows; a member change keeps each draft (desk.js S.drafts).
/** @param {{ view: any, id: string }} params */
const syncDraft = ({ view, id }) => {
  const box = view.cleanIn;
  if (!box || box.id === id) return;
  if (box.id) box.drafts[box.id] = box.input.value();
  box.id = id;
  box.input.set_value(box.drafts[id] ?? "");
};

// A message the person sent shows as a prompt until the transcript has it (live), as the comp's
// session shows it at once.
/** @param {{ view: any, id: string, entries: import("../model/clean.js").SessionEntry[] }} params */
const withPending = ({ view, id, entries }) => {
  const list = view.cleanIn?.pending?.[id] ?? [];
  if (list.length === 0) return entries;
  const recent = entries.slice(-PENDING_LOOKBACK).filter((e) => e.k === "user").map((e) => (e.text ?? "").trim());
  const now = Date.now();
  const left = list.filter((p) => now - p.at < PENDING_MS && !recent.includes(p.text.trim()));
  view.cleanIn.pending[id] = left;
  return [...entries, ...left.map((p) => ({ k: "user", text: p.text }))];
};

// ↵: a lone digit answers what waits (desk.js sendInput), anything else goes to the member.
/** @param {{ view: any, m: DeskMember, cleanAsk: CleanAsk | null, cx: any }} params */
const handleSend = ({ view, m, cleanAsk, cx }) => {
  const box = view.cleanIn;
  const text = box?.input.value().trim() ?? "";
  if (!box || !text) return;
  box.input.set_value("");
  box.drafts[m.id] = "";
  const answer = getDigitAnswer({ text, cleanAsk });
  if (answer) {
    handleAnswer({ m, answer, cx });
    cx.notify();
    return;
  }
  const isLive = !isDemo();
  if (isLive && m.state !== "needs") box.pending[m.id] = [...(box.pending[m.id] ?? []), { text, at: Date.now() }];
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await sendCleanMessage({ member: m, text, cx: acx });
    switch (outcome.status) {
      case "sent":
      case "queued":
        return;
      case "failed":
        box.pending[m.id] = (box.pending[m.id] ?? []).filter((p) => p.text !== text);
        showToast({ text: COPY.sendFailed(m.label, outcome.reason) });
        acx.notify();
        return;
      default:
        throw new Error(`unknown send outcome: ${/** @type {any} */ (outcome).status}`);
    }
  });
  cx.notify();
};

// ── The / and @ list (round 7 item 14) ──

/** @typedef {{ query: import("../model/cleanInput.js").CleanQuery, items: { value: string, label: string, title: string }[] }} CleanPicker */

/** @param {any} box */
const readInputQuery = (box) => getCleanQuery({ text: box.input.value(), cursor: box.input.selected_range().end });

// Where / and @ look: the agent's folder (skills of its repo, its files). / without one still lists
// yours, plugins' and Claude Code's.
/** @param {string} id */
const readListFolder = (id) => readMemberFolder({ id }) ?? "";

// The list over the input for the word at the cursor, or null.
/** @param {{ view: any, m: DeskMember }} params @returns {CleanPicker | null} */
const readPicker = ({ view, m }) => {
  const box = view.cleanIn;
  const query = box ? readInputQuery(box) : null;
  if (!query || box.dismissed === `${query.trigger}${query.start}`) return null;
  const folder = readListFolder(m.id);
  switch (query.trigger) {
    case "/": {
      const skills = readCleanList({ trigger: "/", folder }) ?? [];
      const items = getSkillMatches({ skills, typed: query.typed, limit: PICK_ROWS })
        .map((x) => ({ value: x.name, label: `/${x.name}`, title: x.description }));
      return items.length ? { query, items } : null;
    }
    case "@": {
      const index = folder ? readCleanList({ trigger: "@", folder }) : null;
      if (!index) return null;
      const items = getPathMatches({ index, typed: query.typed, limit: PICK_ROWS })
        .map((x) => ({ value: x.value, label: `@${x.value}`, title: "" }));
      return items.length ? { query, items } : null;
    }
    default:
      throw new Error(`unknown clean trigger: ${/** @type {any} */ (query).trigger}`);
  }
};

// A change in the input: a new / or @ word starts at the top of its list, and its list is read.
/** @param {{ view: any, cx: any }} params */
const handleInputChange = ({ view, cx }) => {
  const box = view.cleanIn;
  const query = readInputQuery(box);
  const key = query ? `${query.trigger}${query.start}` : null;
  if (key !== box.lastQuery) {
    box.lastQuery = key;
    box.pickIndex = 0;
  }
  if (query && box.id && !checking()) {
    const folder = readListFolder(box.id);
    if (query.trigger === "/" || folder) loadCleanList({ trigger: query.trigger, folder, cx });
  }
  cx.notify();
};

/** @param {{ view: any, item: { value: string }, query: import("../model/cleanInput.js").CleanQuery, cx: any }} params */
const handlePick = ({ view, item, query, cx }) => {
  const box = view.cleanIn;
  const next = insertCleanPick({ text: box.input.value(), cursor: box.input.selected_range().end, query, value: item.value });
  box.input.set_value(next.text);
  box.input.set_selected_range({ start: next.cursor, end: next.cursor });
  box.input.focus();
  cx.notify();
};

// The list over the input: the value in mono, a skill's description after it, the picked row lit.
/** @param {{ view: any, ui: Ui, list: CleanPicker }} params */
const pickList = ({ view, ui, list }) => {
  const { tokens, c } = ui;
  const picked = Math.min(view.cleanIn.pickIndex, list.items.length - 1);
  return v_flex().id("clean-pick").absolute().bottom_full().left(tokens.space.s5).right(tokens.space.s5).mb(tokens.space.s2)
    .p(tokens.space.s2).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .children(list.items.map((item, index) => {
      const id = `clean-pick-${index}`;
      return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: index === picked || isHovered({ ui, id }), color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s5).px(tokens.space.s4).text_size(tokens.type.sm)
          .child(div().flex_none().font_family(ui.mono).text_color(list.query.trigger === "/" ? c.action : c.text).child(item.label))
          .when(Boolean(item.title), (b) => b.child(div().flex_1().min_w(0).truncate().text_color(c.textMuted).child(item.title))))
        .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handlePick({ view, item, query: list.query, cx })), { ui, id });
    }))
    .child(div().w_full().px(tokens.space.s4).pt(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle).child(COPY.pickHint));
};

// The input (round 7 item 14, desk.css .b-input): a framed box across the whole pane, brighter
// while it has the keyboard; the ❯ lavender while focused. / and @ open their list over it.
/** @param {{ view: any, ui: Ui, m: DeskMember, cleanAsk: CleanAsk | null }} params */
const inputRow = ({ view, ui, m, cleanAsk }) => {
  const { tokens, c } = ui;
  const box = view.cleanIn ?? null;
  const isFocused = Boolean(box?.isFocused);
  const placeholder = getInputPlaceholder({ label: m.label, cleanAsk });
  const isEmpty = !box || box.input.value() === "";
  const list = box && !checking() ? readPicker({ view, m }) : null;
  const field = div().relative().flex_1().min_w(0)
    .when(box !== null, (x) => x.child(Textarea.new(box.input).w_full().text_size(TEXT).text_color(c.text)))
    // An input paints its own placeholder in the text color, so the row draws it (06 change 57).
    .when(isEmpty, (x) => x.child(div().absolute().top(0).left(0).right(0).truncate().text_color(c.textSubtle).child(placeholder)));
  let frame = h_flex().id(`clean-input-${m.id}`).w_full().min_w(0).items_start().gap(CH)
    .py(tokens.space.s4).px(tokens.space.s5).rounded(tokens.radius.md).bg(c.surface)
    .border(1).border_color(isFocused ? c.focusLine : c.border)
    .child(div().flex_none().w(MARK_W).font_weight(600).text_color(isFocused ? c.action : c.textSubtle).child("❯"))
    .child(field)
    .tooltip(COPY.inputLabel(m.label));
  if (box) {
    frame = frame.on_mouse_down("left", () => box.input.focus());
    if (list) {
      /** @param {number} step @param {any} cx */
      const move = (step, cx) => {
        box.pickIndex = (Math.min(box.pickIndex, list.items.length - 1) + step + list.items.length) % list.items.length;
        cx.notify();
      };
      frame = frame.key_context(PICK_CONTEXT)
        .on_action("clean-pick-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => move(-1, cx))
        .on_action("clean-pick-next", (/** @type {any} */ _e, /** @type {any} */ cx) => move(1, cx))
        .on_action("clean-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
          const item = list.items[Math.min(box.pickIndex, list.items.length - 1)];
          if (item) handlePick({ view, item, query: list.query, cx });
        })
        .on_action("clean-pick-dismiss", (/** @type {any} */ _e, /** @type {any} */ cx) => {
          box.dismissed = `${list.query.trigger}${list.query.start}`;
          cx.notify();
        });
    } else {
      frame = frame.key_context(INPUT_CONTEXT)
        .on_action("clean-send", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSend({ view, m, cleanAsk, cx }))
        .on_action("clean-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
          box.input.replace("\n");
          cx.notify();
        });
    }
  }
  return div().relative().flex_none().w_full().px(tokens.space.s5).pt(tokens.space.s3).pb(tokens.space.s4)
    .font_family(ui.mono).text_size(TEXT).line_height(LINE_HEIGHT)
    .child(frame)
    .when(list !== null, (x) => x.child(pickList({ view, ui, list: /** @type {CleanPicker} */ (list) })));
};

// omnia.desk.focusInput names this copy's member (a switch to Clean, io/mode.js): the input takes
// the keyboard on a timer once the clean view shows (never from render, 06 change 39).
/** @param {{ view: any, m: DeskMember }} params */
const syncFocusAsk = ({ view, m }) => {
  const box = view.cleanIn;
  const ask = readFocusAsk();
  const at = Number(ask?.at ?? 0);
  if (!box || !view.asyncCx || at <= box.focusAt || ask?.id !== m.id) return;
  box.focusAt = at;
  if (Date.now() - at >= FOCUS_FRESH_MS) return;
  view.asyncCx.timer.after(FOCUS_DELAY_MS, () => box.input.focus());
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
  if (isLive && !read && view.asyncCx && !checking() && isCleanShown({ member: m })) {
    view.asyncCx.timer.after(0, (cx) => void readMember({ view, cx, member: m }));
  }
  const labels = Object.fromEntries(world.members.map((x) => [x.id, x.label]));
  syncDraft({ view, id: m.id });
  syncFocusAsk({ view, m });
  // A member that waits is read at once too (its dialog's keys), not at the next round.
  if (isLive && m.state === "needs" && view.asyncCx && !checking() && view.clean.screens[m.id]?.key !== getScreenKey(m)) {
    view.asyncCx.timer.after(0, (cx) => void readScreen({ view, cx, member: m }));
  }
  const entries = withPending({ view, id: m.id, entries: isLive ? read?.entries ?? [] : readDemoSession(m.id) });
  const blocks = getCleanBlocks({ entries, state: m.state, wait: getWaitText({ since: m.since, now: world.now }), showReports: isReportsOn(), labels });
  const cleanAsk = readCleanAsk({ view, m });
  /** @type {any[]} */
  const children = blocks.map((block, i) => blockView({ view, ui, block, isFirst: i === 0, memberId: m.id }));
  if (isLive && !read) children.unshift(note({ ui, text: `Reading the transcript of ${m.label}…` }));
  else if (isLive && read?.path === null) children.unshift(note({ ui, text: `No transcript of ${m.label} on this machine. ⌘\\ shows its terminal.` }));
  if (cleanAsk) children.push(askBlock({ view, ui, m, cleanAsk }));
  // Under `herdr-app check` the lead waits on nothing: every kind of ask is built once so check runs them.
  if (checking()) children.push(...CHECK_ASKS.map((x) => askBlock({ view, ui, m, cleanAsk: x })));
  const handle = checking() ? null : getHandle({ view, id: m.id });
  followBottom({ view, id: m.id, count: blocks.length + (cleanAsk ? 1 : 0), handle });
  let area = v_flex().id(`clean-scroll-${m.id}`).size_full().overflow_y_scroll();
  if (handle) area = area.track_scroll(handle);
  return root.child(v_flex().size_full()
    .child(div().relative().flex_1().min_h(0).child(area
      .child(v_flex().id("clean-col").w_full().max_w(READ_W).flex_none().pt(tokens.space.s5).px(tokens.space.s6).pb(tokens.space.s6)
        .font_family(ui.mono).text_size(TEXT).line_height(LINE_HEIGHT).text_color(c.text)
        .children(children))
      // The end marker followBottom reveals.
      .child(div().id("clean-end").flex_none().h(1).w_full())))
    .child(inputRow({ view, ui, m, cleanAsk })));
};

// Herdr's "focus" for this copy (pane.go onto it, or a popup over it closed): the input takes the
// keyboard (desk.js: the island's input is the clean view's typing place).
/** @param {{ view: any, cx: any }} params */
export const handleFocus = ({ view }) => {
  view.cleanIn?.input.focus();
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  // reads and screens are the module's (over9k's LAST): a clean pane opened again draws at once from
  // the last read, then reads only what is new.
  view.clean = {
    reads: LAST.reads, keys: {}, reading: new Set(), handles: [], handleOf: {}, order: [], counts: {}, screens: LAST.screens,
    // The notes (lead brief, agents' messages) opened by a click: `<member>:<block id>:<length>`.
    openNotes: new Set(),
  };
  if (checking()) return;
  claimOwnPane({ cx });
  // ScrollHandles are made in init (gpui-base).
  view.clean.handles = Array.from({ length: SCROLL_HANDLES }, () => ScrollHandle.new());
  // Slice 4.2: the ❯ input (one per copy, holding each member's draft) and the ask block's keyboard stop.
  const input = TextareaState.new({ rows: INPUT_ROWS.min });
  input.set_soft_wrap(true);
  input.set_auto_grow(INPUT_ROWS.min, INPUT_ROWS.max);
  const ask = readFocusAsk();
  const askAt = Number(ask?.at ?? 0);
  // A request made just before this copy came (the conductor wrote a Grid island) still counts.
  view.cleanIn = {
    input, id: null, drafts: {}, pending: {}, isFocused: false, focusAt: Date.now() - askAt < FOCUS_FRESH_MS ? 0 : askAt,
    // The / @ list: the row picked, the word whose list esc closed, the word last seen.
    pickIndex: 0, dismissed: null, lastQuery: null,
  };
  view.cleanAsk = { handle: cx.focus_handle() };
  cx.bind_keys(INPUT_KEYS);
  input.on("change", (_e, cx) => handleInputChange({ view, cx }));
  input.on("focus", (_e, cx) => {
    view.cleanIn.isFocused = true;
    cx.notify();
  });
  input.on("blur", (_e, cx) => {
    view.cleanIn.isFocused = false;
    cx.notify();
  });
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
