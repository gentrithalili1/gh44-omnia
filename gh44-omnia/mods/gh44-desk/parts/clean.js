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
// Slice 4.2: clean mode talks. Round 8 (variant B, docs/redesign/spikes/clean-answer): while the
// member waits, the input is the answer dock: what it asks (the tool and command, or the question,
// its options and tabs) over the field. With the field empty a digit answers, or toggles a
// multi-select's box, and esc cancels as Claude Code's own esc; ↵ sends what you typed as the
// answer (a deny's reason, your own answer) or a multi-select's picks. Only a sign-in or a menu
// Desk cannot read still points to the terminal. The ❯ input
// (↵ sends with hc send, ⇧↵ breaks the line; / at the start picks
// a skill or command, @ a file, as Claude Code's prompt does, # a PR or issue of the agent's repo).
// Skills, PRs and pasted or dropped images are New work's chips (parts/promptField.js); a + at the
// end of the field adds an image or file (⌘O) or opens the # list. The input takes the keyboard
// when omnia.desk.focusInput names this copy's member (a switch to Clean).
// Round 8 (docs/redesign/spikes/clean-images, variant A): a prompt's pasted images show as [Image #n]
// chips in its words and as thumbnails under them (their paths and the "open it with Read" line
// left out); a click on either, or on an image chip in the input, opens the full-window viewer
// (parts/imageView.js). Web addresses in prompts and replies (https://…, localhost:4444) open in
// the browser. A message's words are selectable (a drag selects, ⌘C copies) and its copy button at
// its right, shown while the pointer is on it, copies it whole.
import { div, image } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, Textarea, TextareaState, TextView } from "gpui-base";
import { props, checking } from "herdr";
import { glyph } from "../ui/glyphs.js";
import { hoverLayer, trackHover, isHovered, iconButton } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { getCleanAsk, getDigitAnswer, getInputPlaceholder, getSessionLabel, getDemoAsk, getAnswerSteps } from "../model/permission.js";
import {
  getCleanBlocks, getReplyMarkdown, getPromptMarkdown, getMarkdownLinkText, getRunWords, getPromptRuns, getThumbSize, getMemberMode, MODE, THUMB,
} from "../model/clean.js";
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
import { answerCleanPermission, answerCleanQuestion, sendCleanMessage, sendCleanAnswerSteps, readFocusAsk } from "../io/cleanAsk.js";
import { readAddressMember, readMemberPane } from "../io/paneMember.js";
import { openRowMenu } from "../io/rowActions.js";
import { getCleanMenuKey, getCleanBlockText } from "../model/cleanMenu.js";
import { leaveMemberSlot } from "../io/cleanPane.js";
import { loadCleanList, readCleanList, readCleanLinksStatus, readMemberFolder } from "../io/cleanInput.js";
import { getCleanQuery, getSkillMatches, isLocalAddress, getLinksRepo } from "../model/cleanInput.js";
import { getLinkMatches } from "../model/newWork.js";
import { sweepImageFolders } from "../io/newWork.js";
import { getPathMatches, toToken, getTokenKind } from "../lib/agents/triggers.js";
import { getImageTask } from "../lib/agents/handover.js";
import {
  tokenChip, readLinkState, getLinkDotColor, readTokenRanges, insertPickedToken, insertPickedText, attachPastedImage, attachPaths, attachPickedFiles,
  attachPastedLink, openToken,
} from "./promptField.js";
import { getAgentLinkAddress } from "../lib/agents/agentLink.js";
import { putOnStage } from "../io/stage.js";
import { openUrl } from "../io/shell.js";
import { loadCleanImage, readCleanImage, openImageViewer } from "../io/imageView.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/clean.js").CleanBlock} CleanBlock */
/** @typedef {import("../model/clean.js").Run} Run */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/permission.js").CleanAsk} CleanAsk */
/** @typedef {import("../model/permission.js").AnswerChoice} AnswerChoice */
/** @typedef {import("../model/permission.js").TypedAnswer} TypedAnswer */

// clean.css .tclean: mono 13px at line-height 1.6 (a bare number is a multiple of the size).
const TEXT = 13;
const LINE_HEIGHT = 1.6;
// One character of Lilex at 13px (0.6em, 06 change 81): the comp's 2ch marker column, 1ch gap and
// 108ch reading width.
const CH = TEXT * 0.6;
const MARK_W = 2 * CH;
const READ_W = 108 * CH;
// A message's copy button (24px) is taller than a line of text: it reaches this far past the line.
const COPY_NUDGE = 2;
// The copy button shows its check this long after a click.
const COPIED_MS = 1_500;
// The prompt band's lavender bar (clean.css: inset 2px 0 0 var(--o-action)).
const BAR_W = 2;
// A live member's transcript is read again this often while it works (03 §2.4).
const READ_MS = 1_000;
// Members whose scroll this copy keeps at once; the oldest gives its handle to a new one.
const SCROLL_HANDLES = 8;
const NBSP = "\u00A0";
// clean.css .tc-key: 26px, mono 12px; .why is 12px.
const KEY_H = 26;
const KEY_TEXT = 12;
// The answer dock (spike .vb-dock): its question in 15px, its body (a long command, many options)
// scrolls past this height, a multi-select's box.
const DOCK_Q_TEXT = 15;
const DOCK_BODY_MAX = 300;
const DOCK_BOX = 14;
// After an answer the screen is read again this soon: the next of several questions, or no menu.
const REREAD_MS = 350;
// The input grows with its text up to 6 lines (clean.css .tc-input textarea: max-height 9.6em).
const INPUT_ROWS = { min: 1, max: 6 };
const INPUT_CONTEXT = "DeskCleanIn";
// The answer dock's field while it is empty and something waits: a digit answers, esc cancels.
const ANSWER_CONTEXT = "DeskCleanAnswer";
const ANSWER_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
// While the / @ # list or the + menu shows, the arrows walk it, ↵ or ⇥ picks and esc closes it.
const PICK_CONTEXT = "DeskCleanPick";
const PICK_KEYS = [
  { keystroke: "up", action: "clean-pick-prev" },
  { keystroke: "down", action: "clean-pick-next" },
  { keystroke: "enter", action: "clean-pick" },
  { keystroke: "tab", action: "clean-pick" },
  { keystroke: "escape", action: "clean-pick-dismiss" },
];
const INPUT_KEYS = [
  ...[
    { keystroke: "enter", action: "clean-send" },
    { keystroke: "shift-enter", action: "clean-newline" },
    { keystroke: "cmd-o", action: "clean-attach-files" },
  ].map((k) => ({ ...k, context: `${INPUT_CONTEXT} > Input` })),
  ...[
    ...ANSWER_DIGITS.map((d) => ({ keystroke: d, action: `clean-answer-${d}` })),
    { keystroke: "escape", action: "clean-answer-esc" },
    { keystroke: "enter", action: "clean-send" },
    { keystroke: "shift-enter", action: "clean-newline" },
    { keystroke: "cmd-o", action: "clean-attach-files" },
  ].map((k) => ({ ...k, context: `${ANSWER_CONTEXT} > Input` })),
  ...[...PICK_KEYS, { keystroke: "cmd-o", action: "clean-attach-files" }].map((k) => ({ ...k, context: `${PICK_CONTEXT} > Input` })),
];
// The + menu: its width, its items (an image or file from the system's picker, the # list).
const PLUS_W = 236;
/** @typedef {"files" | "link"} PlusItem */
/** @type {{ value: PlusItem, icon: string, hint: string }[]} */
const PLUS_ITEMS = [
  { value: "files", icon: "image", hint: "⌘O" },
  { value: "link", icon: "pr", hint: "#" },
];
// A PR's or issue's state dot in the # list.
const LINK_DOT = 6;
// The + button (24px) is taller than a line of text (13 × 1.6): it reaches this far past the line
// so the input keeps its one-line height.
const PLUS_NUDGE = 2;
// The / @ list's rows at most (the New agent box's PICK_ROWS).
const PICK_ROWS = 6;
// The report card's state bar, as the prompt band's (BAR_W).
const CARD_BAR = { done: "done", blocked: "blocked", needs: "needs" };
// A focusInput request older than this is history (a reload), not a request (as the sidebar's treeAsk).
const FOCUS_FRESH_MS = 3_000;
// The input takes the keyboard this long after the request, once the conductor showed the clean view.
const FOCUS_DELAY_MS = 60;
// A message typed here shows as a prompt until the transcript has it, at most this long.
const PENDING_MS = 60_000;
// How many of the session's last entries are searched for a pending message.
const PENDING_LOOKBACK = 6;
const COPY = {
  /** @param {string} label @param {string} tool */
  wantsToRun: (label, tool) => `${label} wants to run ${tool}`,
  /** @param {string} label */
  asksYou: (label) => `${label} asks`,
  /** @param {string} label */
  signIn: (label) => `${label} needs you to sign in`,
  /** @param {string} label */
  waits: (label) => `${label} waits on you in the terminal`,
  /** @param {string} label */
  waitsBelow: (label) => `${label} waits on you below`,
  /** @param {number} count */
  questions: (count) => `${count} questions`,
  once: "Allow once",
  deny: "Deny",
  terminal: "Open in terminal",
  terminalKey: "⌘\\",
  /** @param {number} count */
  submit: (count) => (count > 0 ? `Submit ${count}` : "Submit"),
  next: "Next",
  /** @param {string} keys */
  permissionHint: (keys) => `${keys} answer · type a reason, ↵ denies · esc cancels`,
  /** @param {string} keys */
  answerHint: (keys) => `${keys} answer · esc cancels`,
  /** @param {string} keys @param {boolean} isNext */
  toggleHint: (keys, isNext) => `${keys} toggle · ↵ ${isNext ? "next" : "submit"} · esc cancels`,
  terminalHint: "Only the terminal can answer this one",
  /** @param {string} label */
  answered: (label) => `Sent your answer to ${label}.`,
  /** @param {string} label */
  cancelled: (label) => `Sent esc to ${label}: Claude Code cancels what it asked.`,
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
  add: "Add an image, a file or a PR",
  plus: { files: "Image or file…", link: "PR or issue" },
  linksLoading: "Reading this repo's PRs and issues…",
  linksFailed: "gh could not list this repo's PRs or issues",
  linksNone: "No open PRs or issues in this repo",
  /** @param {number} n */
  openImage: (n) => `Open image ${n}`,
  /** @param {string} name */
  imageGone: (name) => `${name} is gone`,
  imageGoneTip: "Pasted images live a day; Desk keeps a copy only of the ones it showed",
  /** @param {string} label */
  promptImagesFrom: (label) => `Your prompt to ${label}`,
  /** @param {string} label */
  inputImagesFrom: (label) => `In your message to ${label}, not sent yet`,
  copyMessage: "Copy message",
  copied: "Copied",
};
// A thumbnail's number tag: 11px mono on the island, its corner inset.
const THUMB_TAG_INSET = 4;
// An [Image #n] chip in a prompt: New work's chip (parts/promptField.js tokenChip), 12px sans.
const CHIP_TEXT = 12;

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

// This copy holds the member's screen for its wait, and no answer since asks to read it again.
/** @param {{ view: any, member: DeskMember }} params */
const isScreenFresh = ({ view, member }) => {
  const screen = view.clean.screens[member.id];
  return screen?.key === getScreenKey(member) && !screen.isStale;
};

// A member that waits on you: its screen holds the dialog (the menu's keys and labels, the why).
/** @param {{ view: any, cx: any, member: DeskMember }} params */
const readScreen = async ({ view, cx, member }) => {
  const clean = view.clean;
  const key = getScreenKey(member);
  if (member.state !== "needs" || isScreenFresh({ view, member }) || clean.reading.has(`screen:${member.id}`)) return;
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

/** @param {{ ui: Ui, runs: Run[], id: string, onImage?: ((n: number, cx: any) => void) | null }} params */
const inline = ({ ui, runs, id, onImage = null }) => {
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
      case "image":
        return imageChip({ ui, id: `${id}-w${i}`, text: w.text, isSpaced: w.isSpaced, onClick: onImage && w.n !== undefined ? (cx) => onImage(/** @type {number} */ (w.n), cx) : null });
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

// Words as a selectable text view (round 8: a drag selects, ⌘C copies), its links as handleLink's.
/** @param {{ id: string, markdown: string }} params */
const textView = ({ id, markdown }) => div().w_full().min_w(0).child(TextView.markdown(id, markdown).selectable(true).raw_html(false)
  .on_link_click((/** @type {string} */ url, /** @type {any} */ cx) => handleLink({ href: url, text: getMarkdownLinkText({ markdown, url }), cx })));

/** @param {{ text: string, id: string }} params */
const replyBody = ({ text, id }) => div().flex_1().min_w(0).child(textView({ id: `${id}-tv`, markdown: getReplyMarkdown(text) }));

// A message's copy button at its right (round 8): there while the pointer is on the message (its
// slot keeps the room otherwise); a click copies the message's text and shows a check for a moment.
/** @param {{ view: any, ui: Ui, key: string, text: string }} params */
const copyButton = ({ view, ui, key, text }) => {
  const { tokens, c } = ui;
  const slot = div().flex_none().w(tokens.size.ctlHSm);
  const isCopied = view.clean.copied?.key === key;
  if (text === "" || (!isCopied && view.clean.hoverBlock !== key)) return slot;
  return slot.my(-COPY_NUDGE).child(iconButton({
    id: `cl-copy-${key}`, ui, iconName: isCopied ? "check" : "copy", size: "sm", tooltip: isCopied ? COPY.copied : COPY.copyMessage,
    ariaLabel: COPY.copyMessage, idleColor: isCopied ? c.done : null,
    onClick: (/** @type {any} */ cx) => {
      cx.stop_propagation();
      cx.write_to_clipboard(text);
      const copied = { key, at: Date.now() };
      view.clean.copied = copied;
      cx.notify();
      cx.spawn(async (/** @type {any} */ acx) => {
        await acx.sleep(COPIED_MS);
        if (view.clean.copied !== copied) return;
        view.clean.copied = null;
        acx.notify();
      });
    },
  }));
};

// A prompt's [Image #n]: New work's chip; with a file, a click opens the viewer on it.
/** @param {{ ui: Ui, id: string, text: string, isSpaced: boolean, onClick: ((cx: any) => void) | null }} params */
const imageChip = ({ ui, id, text, isSpaced, onClick }) => {
  const { tokens, c } = ui;
  const isHover = onClick !== null && isHovered({ ui, id });
  const chip = h_flex().id(id).flex_none().h(tokens.size.chipH).px(tokens.space.s2).gap(tokens.space.s2).items_center().rounded(tokens.radius.sm)
    .bg(c.selected).border(1).border_color(isHover ? c.action : c.selected).font_family(tokens.font.sans).font_weight(400).text_size(CHIP_TEXT).text_color(c.text)
    .when(isSpaced, (x) => x.mr(CH))
    .child(icon({ name: "image", size: tokens.size.iconSm, color: isHover ? c.action : c.textMuted }))
    .child(text);
  if (!onClick) return chip;
  return trackHover(chip.cursor_pointer().on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
    cx.stop_propagation();
    onClick(cx);
  }), { ui, id });
};

// An image file this copy has not read yet is read (copied into the app's folder, its size taken)
// once, and the view draws again when it is there.
/** @param {{ view: any, file: string }} params */
const requestImage = ({ view, file }) => {
  if (checking() || !view.asyncCx || view.clean.imageWaits.has(file)) return;
  view.clean.imageWaits.add(file);
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    void loadCleanImage(file).then(() => cx.notify());
  });
};

// A prompt's images under its words: each whole in a box at most THUMB.h high, its number at the
// corner; a click opens the viewer on it. One whose file is gone says so.
/** @param {{ view: any, ui: Ui, block: Extract<CleanBlock, { kind: "prompt" }>, onOpen: (at: number, cx: any) => void }} params */
const promptThumbs = ({ view, ui, block, onOpen }) => {
  const { tokens, c } = ui;
  return h_flex().id(`cl-${block.id}-imgs`).w_full().flex_wrap().items_start().gap(tokens.space.s4).mt(tokens.space.s4).font_weight(400)
    .children(block.images.map((img, i) => {
      const id = `cl-${block.id}-img${i}`;
      const shown = readCleanImage(img.file);
      if (!shown) requestImage({ view, file: img.file });
      const box = div().id(id).relative().flex_none().overflow_hidden().rounded(tokens.radius.md).border(1);
      if (shown?.status === "gone") {
        return box.h(THUMB.h).px(tokens.space.s6).border_dashed().border_color(c.border).flex().flex_col().items_center().justify_center().gap(tokens.space.s2)
          .text_size(tokens.type.xs).font_family(tokens.font.sans).text_color(c.textSubtle).tooltip(COPY.imageGoneTip)
          .child(icon({ name: "image", size: tokens.size.icon, color: c.textFaint }))
          .child(COPY.imageGone(img.file.split("/").pop() ?? img.file));
      }
      if (shown?.status !== "ready") return box.size(THUMB.h).bg(c.island).border_color(c.hairline);
      const size = getThumbSize(shown);
      const isHover = isHovered({ ui, id });
      return trackHover(box.w(Math.max(THUMB.minW, size.width)).h(size.height).flex().items_center().justify_center().bg(c.island)
        .border_color(isHover ? c.action : c.border).cursor_pointer().tooltip(COPY.openImage(img.n))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onOpen(i, cx))
        .child(image(shown.path).flex_none().w(size.width).h(size.height))
        .child(div().absolute().left(THUMB_TAG_INSET).bottom(THUMB_TAG_INSET).px(tokens.space.s2).rounded(tokens.radius.sm).bg(c.island)
          .text_size(tokens.type.xs).text_color(isHover ? c.action : c.text).child(`#${img.n}`)), { ui, id });
    }));
};

// A skill or command by name (`/gh44-plan`): lavender mono on its tint, as a run skill stands out.
/** @param {{ ui: Ui, name: string }} params */
const skillChip = ({ ui, name }) => div().flex_none().px(ui.tokens.space.s2).rounded(ui.tokens.radius.sm)
  .bg(ui.c.actionTint).text_color(ui.c.action).font_weight(600).child(name);

// A sub agent's report as its reply (round 7 item 15): a card with the state's bar, its glyph, its
// name as its pane title (`1 · joke-1`, a link that focuses it) and state, then the result as
// markdown.
/** @param {{ ui: Ui, block: Extract<CleanBlock, { kind: "report" }>, copy: any }} params */
const reportCard = ({ ui, block, copy }) => {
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
      .child(div().flex_none().text_size(KEY_TEXT).text_color(c.textSubtle).child(COPY.subAgent))
      .child(copy))
    .when(block.result !== "", (x) => x.child(div().w_full().min_w(0).mt(tokens.space.s3).pl(MARK_W + CH)
      .child(replyBody({ text: block.result, id: `${id}-b` })))));
};

// Text Omnia or another agent typed in (the lead brief, an agent's message), not you: one line,
// ◆ and its title, the first words dimmed after it; a click opens the whole text under it.
/** @param {{ view: any, ui: Ui, block: Extract<CleanBlock, { kind: "note" }>, memberId: string, copy: any }} params */
const noteView = ({ view, ui, block, memberId, copy }) => {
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
    .child(div().flex_1().min_w(0).truncate().text_color(c.textSubtle).child(isOpen ? "" : preview))
    .child(copy)
    .tooltip(isOpen ? COPY.hideNote : COPY.showNote)
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (isOpen) view.clean.openNotes.delete(key);
      else view.clean.openNotes.add(key);
      cx.notify();
    }), { ui, id });
  return v_flex().w_full().min_w(0).mb(tokens.space.s5).pl(tokens.space.s4)
    .child(line)
    .when(isOpen, (x) => x.child(div().w_full().min_w(0).mt(tokens.space.s3).pl(MARK_W + CH).text_color(c.textMuted)
      .child(replyBody({ text: block.text, id: `${id}-b` }))));
};

// copy: the message's copy button (copyButton), at the right of its first line.
/** @param {{ view: any, ui: Ui, block: CleanBlock, isFirst: boolean, memberId: string, copy: any }} params */
const blockView = ({ view, ui, block, isFirst, memberId, copy }) => {
  const { tokens, c } = ui;
  switch (block.kind) {
    case "prompt": {
      // clean.css .tc-prompt: a surface band, the lavender bar on its left, ❯ and the text semibold.
      // A slash command you typed shows as a skill chip (round 7 item 14); pasted images as chips
      // in the words and thumbnails under them, web addresses as links (round 8).
      const command = block.command && block.lines[0]?.startsWith(block.command) ? block.command : null;
      const files = block.images.map((x) => x.file);
      const label = getMember({ world: readWorld(), id: memberId })?.label ?? memberId;
      const handleOpen = (/** @type {number} */ at) => openImageViewer({ files, at, from: COPY.promptImagesFrom(label) });
      const handleImage = (/** @type {number} */ n) => {
        const at = block.images.findIndex((x) => x.n === n);
        if (at >= 0) handleOpen(at);
      };
      const words = (/** @type {string} */ text, /** @type {string} */ wid) => {
        const runs = getPromptRuns(text);
        // Words and addresses are selectable text; a line with an image chip keeps its pieces.
        if (!runs.some((r) => r.style === "image")) return textView({ id: wid, markdown: getPromptMarkdown(runs) });
        return inline({ ui, runs, id: wid, onImage: (n) => handleImage(n) });
      };
      const lines = block.lines.map((line, j) => {
        const wid = `cl-${block.id}-p${j}`;
        if (j > 0 || !command) return words(line, wid);
        const rest = line.slice(command.length).trim();
        return h_flex().w_full().min_w(0).items_start().gap(CH)
          .child(skillChip({ ui, name: command }))
          .when(rest !== "", (x) => x.child(div().flex_1().min_w(0).child(words(rest, wid))));
      });
      if (block.images.length > 0) lines.push(promptThumbs({ view, ui, block, onOpen: (at) => handleOpen(at) }));
      return h_flex().id(`cl-${block.id}`).relative().w_full().items_start().gap(CH)
        .mt(isFirst ? 0 : tokens.space.s7).mb(tokens.space.s5).pt(tokens.space.s4).pb(tokens.space.s4).pl(tokens.space.s4).pr(tokens.space.s5)
        .bg(c.prompt).font_weight(600).text_color(c.text)
        .child(div().absolute().left(0).top(0).bottom(0).w(BAR_W).bg(c.action))
        .child(div().flex_none().w(MARK_W).text_color(c.action).child("❯"))
        .child(v_flex().flex_1().min_w(0).children(lines))
        .child(copy);
    }
    case "reply":
      // .tc-reply: the clay dot, then the markdown.
      return h_flex().id(`cl-${block.id}`).w_full().items_start().gap(CH).mb(tokens.space.s5).pl(tokens.space.s4)
        .child(div().flex_none().w(MARK_W).text_color(c.brand).child("●"))
        .child(replyBody({ text: block.text, id: `cl-${block.id}-b` }))
        .child(copy);
    case "report":
      return reportCard({ ui, block, copy });
    case "note":
      return noteView({ view, ui, block, memberId, copy });
    case "skill":
      // A skill the agent ran (its Skill tool call), as Claude Code marks it.
      return h_flex().id(`cl-${block.id}`).w_full().items_center().gap(CH).mb(tokens.space.s5).pl(tokens.space.s4).text_color(c.textSubtle)
        .child(div().flex_none().w(MARK_W).text_color(c.action).child("✦"))
        .child(div().flex_none().child(COPY.ranSkill))
        .child(skillChip({ ui, name: `/${block.name}` }))
        .child(div().flex_1())
        .child(copy);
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
    if (demo) return { kind: "permission", ask: demo, cursor: 0 };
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

// After an answer the dock reads the screen again (keeping the old one meanwhile): several
// questions show the next one, a multi-select its ticks.
/** @param {{ view: any, id: string, cx: any }} params */
const rereadScreen = async ({ view, id, cx }) => {
  await cx.sleep(REREAD_MS);
  const screen = view.clean.screens[id];
  if (screen) screen.isStale = true;
  cx.notify();
};

// A key of the dock or a digit: answer the permission (desk.js answer()), pick the question's
// option, or show the terminal (⌘\, desk.js answer(id, "terminal")).
/** @param {{ view: any, m: DeskMember, answer: { kind: "permission", choice: AnswerChoice } | { kind: "question", key: string, label: string } | { kind: "terminal" }, cx: any }} params */
const handleAnswer = ({ view, m, answer, cx }) => {
  switch (answer.kind) {
    // A slot goes back to its terminal (io/cleanPane.js); the stage's clean view switches its mode.
    case "terminal":
      cx.spawn(async (/** @type {any} */ acx) => {
        const outcome = await leaveMemberSlot({ member: m.id, cx: acx });
        if (outcome === null) setMemberMode({ id: m.id, mode: MODE.term });
        else if (outcome.status === "failed") showToast({ text: `Could not show ${m.label} as Terminal: ${outcome.reason}` });
      });
      return;
    case "permission":
      cx.spawn(async (/** @type {any} */ acx) => {
        toastAnswer({ label: m.label, outcome: await answerCleanPermission({ world: readWorld(), member: m, choice: answer.choice, cx: acx }) });
        await rereadScreen({ view, id: m.id, cx: acx });
      });
      return;
    case "question":
      cx.spawn(async (/** @type {any} */ acx) => {
        toastAnswer({ label: m.label, outcome: await answerCleanQuestion({ member: m, key: answer.key, label: answer.label }) });
        await rereadScreen({ view, id: m.id, cx: acx });
      });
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

// The dock's keys for a permission (1 Allow once, 2 the session's words, 3 Deny), in the menu's
// order and only those it offers; a sign-in or unread menu has Open in terminal only.
/** @param {{ m: DeskMember, cleanAsk: CleanAsk }} params */
const getDockKeys = ({ m, cleanAsk }) => {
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
        return [{ keyText, label: k.label, answer: { kind: /** @type {const} */ ("permission"), choice: k.choice }, isPrimary: k.isPrimary }];
      });
    }
    case "question":
      return [];
    case "terminal":
      return [{ keyText: COPY.terminalKey, label: COPY.terminal, answer: /** @type {const} */ ({ kind: "terminal" }), isPrimary: false }];
    default:
      throw new Error(`unknown clean ask for ${m.id}: ${/** @type {any} */ (cleanAsk).kind}`);
  }
};

// "1–3": the keys a hint names.
/** @param {string[]} keys */
const getKeyRange = (keys) => (keys.length > 1 ? `${keys[0]}–${keys[keys.length - 1]}` : keys[0] ?? "");

// The dock's hint at the end of its keys row.
/** @param {CleanAsk} cleanAsk */
const getDockHint = (cleanAsk) => {
  switch (cleanAsk.kind) {
    case "permission":
      return COPY.permissionHint(getKeyRange(cleanAsk.ask.options.filter((o) => o.choice !== null).map((o) => o.key)));
    case "question": {
      const keys = getKeyRange(cleanAsk.options.map((o) => o.key));
      return cleanAsk.isMulti ? COPY.toggleHint(keys, cleanAsk.tabs !== null) : COPY.answerHint(keys);
    }
    case "terminal":
      return COPY.terminalHint;
    default:
      throw new Error(`unknown clean ask: ${/** @type {any} */ (cleanAsk).kind}`);
  }
};

// A multi-select's picks in this copy: the screen's ticks until you toggle one.
/** @param {{ view: any, m: DeskMember, cleanAsk: CleanAsk }} params @returns {string[]} */
const readPicks = ({ view, m, cleanAsk }) => {
  if (cleanAsk.kind !== "question" || !cleanAsk.isMulti) return [];
  return view.cleanIn?.picks?.[getPicksKey({ m, cleanAsk })] ?? cleanAsk.checked;
};

/** @param {{ m: DeskMember, cleanAsk: CleanAsk }} params */
const getPicksKey = ({ m, cleanAsk }) => `${m.id}|${getScreenKey(m)}|${cleanAsk.kind === "question" ? cleanAsk.question : ""}`;

/** @param {{ view: any, m: DeskMember, cleanAsk: CleanAsk, key: string, cx: any }} params */
const handleTogglePick = ({ view, m, cleanAsk, key, cx }) => {
  const box = view.cleanIn;
  if (!box) return;
  const picks = readPicks({ view, m, cleanAsk });
  box.picks[getPicksKey({ m, cleanAsk })] = picks.includes(key) ? picks.filter((k) => k !== key) : [...picks, key];
  cx.notify();
};

// The several questions' tabs: each one's word, ✔ once answered, the first unanswered lit (Submit
// when all are).
/** @param {{ ui: Ui, id: string, tabs: import("../model/permission.js").QuestionTab[] }} params */
const dockTabs = ({ ui, id, tabs }) => {
  const { tokens, c } = ui;
  const current = Math.max(0, tabs.findIndex((t) => !t.isDone && t.label !== "Submit"));
  const lit = tabs.every((t) => t.isDone || t.label === "Submit") ? tabs.length - 1 : current;
  return h_flex().w_full().flex_wrap().gap(tokens.space.s2).children(tabs.map((t, i) => h_flex().id(`${id}-tab${i}`).flex_none().h(tokens.size.rowH)
    .items_center().gap(tokens.space.s2).px(tokens.space.s4).rounded(tokens.radius.sm).text_size(tokens.type.sm)
    .bg(i === lit ? c.selected : c.surface).text_color(i === lit ? c.text : c.textMuted)
    .when(t.isDone, (x) => x.child(div().text_color(c.done).child("✔")))
    .child(t.label)));
};

// One option of a question: its key, a box for a multi-select, its label and description. A click
// answers it, or toggles its box.
/** @param {{ view: any, ui: Ui, m: DeskMember, cleanAsk: CleanAsk & { kind: "question" }, option: import("../model/permission.js").QuestionOption, picks: string[], index: number, cx?: any }} params */
const dockOption = ({ view, ui, m, cleanAsk, option, picks, index }) => {
  const { tokens, c } = ui;
  const id = `cl-dock-${m.id}-o${option.key}`;
  const isOn = picks.includes(option.key);
  return trackHover(h_flex().id(id).relative().w_full().min_w(0).items_start().gap(tokens.space.s4).py(tokens.space.s2).px(tokens.space.s3)
    .rounded(tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHovered({ ui, id }), color: c.hover, radius: tokens.radius.sm }))
    .child(div().relative().flex_none().w(MARK_W).font_weight(600).text_color(index === 0 && !cleanAsk.isMulti ? c.action : c.needsText).child(option.key))
    .when(cleanAsk.isMulti, (x) => x.child(div().relative().flex_none().mt(3).size(DOCK_BOX).rounded(tokens.radius.sm).border(1)
      .border_color(isOn ? c.action : c.border).bg(isOn ? c.actionTint : c.surface).flex().items_center().justify_center()
      .text_size(tokens.type.xs).text_color(c.action).child(isOn ? "✔" : "")))
    .child(v_flex().relative().flex_1().min_w(0)
      .child(div().text_color(c.text).child(option.label))
      .when(Boolean(option.description) && option.description !== option.label, (x) => x.child(div().text_size(KEY_TEXT).text_color(c.textMuted).child(option.description ?? ""))))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      if (cleanAsk.isMulti) handleTogglePick({ view, m, cleanAsk, key: option.key, cx });
      else handleAnswer({ view, m, answer: { kind: "question", key: option.key, label: option.label }, cx });
    }), { ui, id });
};

// The answer dock's top (spike .vb-dock): what waits in ochre, the tabs of several questions, the
// question, then the command or options (scrolling past DOCK_BODY_MAX), the keys and the hint. The
// field under it is the input.
/** @param {{ view: any, ui: Ui, m: DeskMember, cleanAsk: CleanAsk }} params */
const answerDock = ({ view, ui, m, cleanAsk }) => {
  const { tokens, c } = ui;
  const id = `cl-dock-${m.id}`;
  const picks = readPicks({ view, m, cleanAsk });
  const head = cleanAsk.kind === "permission" ? COPY.wantsToRun(m.label, cleanAsk.ask.tool)
    : cleanAsk.kind === "question" ? [COPY.asksYou(m.label), cleanAsk.tabs ? COPY.questions(cleanAsk.tabs.filter((t) => t.label !== "Submit").length) : cleanAsk.title].filter(Boolean).join(" · ")
      : cleanAsk.reason === "auth" ? COPY.signIn(m.label) : COPY.waits(m.label);
  const question = cleanAsk.kind === "question" ? cleanAsk.question : cleanAsk.kind === "terminal" ? cleanAsk.question ?? "" : "";
  /** @type {any[]} */
  const body = [];
  if (cleanAsk.kind === "permission") {
    body.push(v_flex().w_full().min_w(0).px(tokens.space.s3).text_color(c.textCode)
      .children(cleanAsk.ask.command.split("\n").map((line) => div().w_full().min_w(0).child(line || NBSP))));
    if (cleanAsk.ask.why) body.push(div().w_full().mt(tokens.space.s3).px(tokens.space.s3).text_size(KEY_TEXT).text_color(c.needsText).child(cleanAsk.ask.why));
  } else if (cleanAsk.kind === "question") {
    body.push(...cleanAsk.options.map((option, index) => dockOption({ view, ui, m, cleanAsk, option, picks, index })));
  }
  const keys = getDockKeys({ m, cleanAsk }).map((k, i) => askKey({
    ui, id: `${id}-k${i}`, keyText: k.keyText, label: k.label, isPrimary: k.isPrimary, onClick: (cx) => handleAnswer({ view, m, answer: k.answer, cx }),
  }));
  if (cleanAsk.kind === "question" && cleanAsk.isMulti) {
    keys.push(askKey({
      ui, id: `${id}-submit`, keyText: "↵", label: cleanAsk.tabs ? COPY.next : COPY.submit(picks.length), isPrimary: true,
      onClick: (cx) => handleSend({ view, m, cleanAsk, cx }),
    }));
  }
  return v_flex().id(id).w_full().min_w(0).pt(tokens.space.s4).gap(tokens.space.s3)
    .child(h_flex().w_full().min_w(0).items_center().gap(CH).px(tokens.space.s5).font_weight(600).text_size(KEY_TEXT).text_color(c.needsText)
      .child(glyph({ id: `${id}-g`, state: "needs", tokens, motion: ui.motion }))
      .child(div().min_w(0).truncate().child(head)))
    .when(cleanAsk.kind === "question" && cleanAsk.tabs !== null, (x) => x.child(div().w_full().px(tokens.space.s5)
      .child(dockTabs({ ui, id, tabs: /** @type {any} */ (cleanAsk).tabs }))))
    .when(question !== "", (x) => x.child(div().w_full().min_w(0).px(tokens.space.s5).font_family(ui.tokens.font.sans).text_size(DOCK_Q_TEXT).font_weight(600).text_color(c.text).child(question)))
    .when(body.length > 0, (x) => x.child(v_flex().id(`${id}-body`).w_full().min_w(0).max_h(DOCK_BODY_MAX).overflow_y_scroll().px(tokens.space.s3).gap(1).children(body)))
    .child(h_flex().w_full().min_w(0).flex_wrap().items_center().gap(tokens.space.s3).px(tokens.space.s5).pb(tokens.space.s4)
      .children(keys)
      .child(div().flex_1().min_w(0).truncate().text_right().font_family(ui.tokens.font.sans).text_size(tokens.type.xs).text_color(c.textSubtle).child(getDockHint(cleanAsk))));
};

// The transcript's one ochre line where the member stopped (the dock below holds the ask).
/** @param {{ ui: Ui, m: DeskMember }} params */
const waitMarker = ({ ui, m }) => h_flex().w_full().min_w(0).my(ui.tokens.space.s5).items_center().gap(CH).text_color(ui.c.needsText)
  .child(glyph({ id: `cl-wait-${m.id}`, state: "needs", tokens: ui.tokens, motion: ui.motion }))
  .child(div().min_w(0).truncate().child(COPY.waitsBelow(m.label)));

/** @type {CleanAsk[]} */
const CHECK_ASKS = [
  { kind: "permission", cursor: 0, ask: { tool: "Bash", command: "python3 x.py \\\n  --y", options: [{ key: "1", label: "Yes", choice: "once" }, { key: "2", label: "Yes, for this session", choice: "session" }, { key: "3", label: "No", choice: "deny" }], why: "Why.", question: null } },
  {
    kind: "question", title: null, question: "Which?", options: [{ key: "1", label: "A", description: "First" }, { key: "2", label: "B", description: null }],
    hasOther: true, otherKey: "3", isMulti: true, checked: ["1"], cursor: 0, rowCount: 3, tabs: [{ label: "Pick", isDone: false }, { label: "Size", isDone: true }, { label: "Submit", isDone: false }],
  },
  {
    kind: "question", title: "Task doc", question: "Where?", options: [{ key: "1", label: "hc doc", description: "Live" }, { key: "2", label: "JSON file", description: null }],
    hasOther: true, otherKey: "3", isMulti: false, checked: [], cursor: 0, rowCount: 3, tabs: null,
  },
  { kind: "terminal", reason: "auth", question: null },
];

// ── The input (desk.js .b-input under the clean view) ──

// The input holds the draft of the member it shows; a member change keeps each draft (desk.js S.drafts).
/** @param {{ view: any, id: string }} params */
const syncDraft = ({ view, id }) => {
  const box = view.cleanIn;
  if (!box || box.id === id) return;
  // A draft with chips keeps them (the input's content); else its text.
  if (box.id) box.drafts[box.id] = box.input.tokens().length ? box.input.content() : box.input.value();
  box.id = id;
  box.input.set_value(box.drafts[id] ?? "");
  box.lastValue = box.input.value();
  box.isPlusOpen = false;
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

// What ↵ with this text answers while something waits: a deny's reason, your own answer, or a
// multi-select's picks (text: your own answer among them); null sends it as a message.
/** @param {{ view: any, m: DeskMember, cleanAsk: CleanAsk | null, text: string }} params @returns {TypedAnswer | null} */
const getTypedAnswer = ({ view, m, cleanAsk, text }) => {
  switch (cleanAsk?.kind) {
    case "permission":
      return text ? { kind: "denyWithReason", text } : null;
    case "question":
      if (cleanAsk.isMulti) return { kind: "picks", keys: readPicks({ view, m, cleanAsk }), text: text || null };
      return text ? { kind: "other", text } : null;
    case "terminal":
    case undefined:
      return null;
    default:
      throw new Error(`unknown clean ask: ${/** @type {any} */ (cleanAsk).kind}`);
  }
};

// A typed answer's keys and text to the member (model/permission.js getAnswerSteps); false when
// the menu has no such answer.
/** @param {{ view: any, m: DeskMember, cleanAsk: CleanAsk, answer: TypedAnswer, cx: any }} params */
const handleTypedAnswer = ({ view, m, cleanAsk, answer, cx }) => {
  const steps = getAnswerSteps({ cleanAsk, answer });
  if (!steps) return false;
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await sendCleanAnswerSteps({ member: m, steps });
    showToast({ text: outcome.status === "failed" ? COPY.answerFailed(m.label, outcome.reason) : COPY.answered(m.label) });
    await rereadScreen({ view, id: m.id, cx: acx });
  });
  return true;
};

// A digit in the empty field: answers the permission or question, toggles a multi-select's box,
// else is typed (your own answer's key, a reason that starts with a number).
/** @param {{ view: any, m: DeskMember, cleanAsk: CleanAsk, digit: string, cx: any }} params */
const handleAnswerDigit = ({ view, m, cleanAsk, digit, cx }) => {
  if (cleanAsk.kind === "question" && cleanAsk.isMulti && cleanAsk.options.some((o) => o.key === digit)) {
    handleTogglePick({ view, m, cleanAsk, key: digit, cx });
    return;
  }
  // Your own answer's key: the field is where it goes.
  if (cleanAsk.kind === "question" && digit === cleanAsk.otherKey) return;
  const answer = getDigitAnswer({ text: digit, cleanAsk });
  if (answer) {
    handleAnswer({ view, m, answer, cx });
    return;
  }
  view.cleanIn?.input.replace(digit);
  cx.notify();
};

// esc in the empty field: Claude Code's own esc, which cancels what it asked.
/** @param {{ view: any, m: DeskMember, cx: any }} params */
const handleAnswerEscape = ({ view, m, cx }) => {
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await sendCleanAnswerSteps({ member: m, steps: [{ kind: "keys", keys: ["esc"] }] });
    showToast({ text: outcome.status === "failed" ? COPY.answerFailed(m.label, outcome.reason) : COPY.cancelled(m.label) });
    await rereadScreen({ view, id: m.id, cx: acx });
  });
};

// ↵: a lone digit answers what waits (desk.js sendInput); while something waits, the text is the
// answer (getTypedAnswer); anything else goes to the member.
/** @param {{ view: any, m: DeskMember, cleanAsk: CleanAsk | null, cx: any }} params */
const handleSend = ({ view, m, cleanAsk, cx }) => {
  const box = view.cleanIn;
  const typed = box?.input.value().trim() ?? "";
  if (!box) return;
  // ↵ on an empty field submits a multi-select's picks.
  if (!typed) {
    const answer = getTypedAnswer({ view, m, cleanAsk, text: "" });
    if (cleanAsk && answer) handleTypedAnswer({ view, m, cleanAsk, answer, cx });
    return;
  }
  // Each pasted image goes by its file, with the line that asks the agent to open it.
  const text = getImageTask(typed);
  box.input.set_value("");
  box.lastValue = "";
  box.isPlusOpen = false;
  box.drafts[m.id] = "";
  const answer = getDigitAnswer({ text, cleanAsk });
  if (answer) {
    handleAnswer({ view, m, answer, cx });
    cx.notify();
    return;
  }
  const typedAnswer = getTypedAnswer({ view, m, cleanAsk, text });
  if (cleanAsk && typedAnswer && handleTypedAnswer({ view, m, cleanAsk, answer: typedAnswer, cx })) {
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

// ── The / @ # list (round 7 item 14) ──

/**
 * The list over the input: its rows (a # row is a PR, an issue or a bare number, with its state), or
 * a note while # has none to show.
 * @typedef {{ kind?: string, value: string, label: string, title: string, state?: import("../lib/agents/triggers.js").LinkState | null }} CleanPickItem
 * @typedef {{ query: import("../model/cleanInput.js").CleanQuery, items: CleanPickItem[], note: string | null }} CleanPicker
 */

/** @param {any} box */
const readInputQuery = (box) => getCleanQuery({ text: box.input.value(), cursor: box.input.selected_range().end, taken: readTokenRanges(box.input) });

// Where / @ and # look: the agent's folder (skills of its repo, its files, its PRs). / without one
// still lists yours, plugins' and Claude Code's.
/** @param {string} id */
const readListFolder = (id) => readMemberFolder({ id }) ?? "";

// Where # looks: the agent's folder; in demo mode (no live terminals) the demo repo's, as New work's.
const DEMO_LINKS_FOLDER = "demo/gh44-omnia";
/** @param {string} id */
const readLinksFolder = (id) => readListFolder(id) || (isDemo() ? DEMO_LINKS_FOLDER : "");

// The agent's repo, from its # list: a pasted link of it reads #171, another repo's owner/repo#171.
/** @param {string} folder */
const readLinksRepo = (folder) => (folder ? getLinksRepo(readCleanList({ trigger: "#", folder }) ?? []) : null);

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
      return items.length ? { query, items, note: null } : null;
    }
    case "@": {
      const index = folder ? readCleanList({ trigger: "@", folder }) : null;
      if (!index) return null;
      const items = getPathMatches({ index, typed: query.typed, limit: PICK_ROWS })
        .map((x) => ({ value: x.value, label: `@${x.value}`, title: "" }));
      return items.length ? { query, items, note: null } : null;
    }
    case "#": {
      // No repo to list (another machine's agent, no folder known): # stays text, ↵ sends.
      const linksFolder = readLinksFolder(m.id);
      if (!linksFolder) return null;
      const links = readCleanList({ trigger: "#", folder: linksFolder }) ?? [];
      const items = getLinkMatches({ items: links, typed: query.typed, limit: PICK_ROWS })
        .map((x) => ({ kind: x.kind, value: x.value, label: `#${x.number ?? x.value}`, title: x.title, state: x.state ?? null }));
      if (items.length) return { query, items, note: null };
      const status = readCleanLinksStatus(linksFolder);
      const note = status === "error" ? COPY.linksFailed : status === "success" ? (query.typed ? null : COPY.linksNone) : COPY.linksLoading;
      return note ? { query, items: [], note } : null;
    }
    default:
      throw new Error(`unknown clean trigger: ${/** @type {any} */ (query).trigger}`);
  }
};

// A change in the input: a new / @ # word starts at the top of its list, and its list is read;
// typing closes the + menu.
/** @param {{ view: any, cx: any }} params */
const handleInputChange = ({ view, cx }) => {
  const box = view.cleanIn;
  box.isPlusOpen = false;
  if (isLocalAddress(box.id)) attachPastedLink({ field: box, repo: readLinksRepo(readLinksFolder(String(box.id))) });
  const query = readInputQuery(box);
  const key = query ? `${query.trigger}${query.start}` : null;
  if (key !== box.lastQuery) {
    box.lastQuery = key;
    box.pickIndex = 0;
  }
  if (query && box.id && !checking()) {
    const folder = query.trigger === "#" ? readLinksFolder(box.id) : readListFolder(box.id);
    if (query.trigger === "/" || folder) loadCleanList({ trigger: query.trigger, folder, cx });
  }
  cx.notify();
};

// A pick: a skill, PR or issue as a chip over the typed word (as New work's, its own repo's PR as
// #171); a path or a bare #12 as text, as New work's.
/** @param {{ view: any, item: CleanPickItem, query: import("../model/cleanInput.js").CleanQuery, cx: any }} params */
const handlePick = ({ view, item, query, cx }) => {
  const box = view.cleanIn;
  switch (query.trigger) {
    case "/":
      insertPickedToken({ field: box, start: query.start, token: toToken({ kind: "skill", value: item.value }) });
      break;
    case "#":
      if (item.kind === "pr" || item.kind === "issue") insertPickedToken({ field: box, start: query.start, token: toToken({ kind: item.kind, value: item.value }) });
      else insertPickedText({ field: box, start: query.start, text: `#${item.value}` });
      break;
    case "@":
      insertPickedText({ field: box, start: query.start, text: `@${item.value}` });
      break;
    default:
      throw new Error(`unknown clean trigger: ${/** @type {any} */ (query).trigger}`);
  }
  cx.notify();
};

// + › PR or issue: types # at the cursor (after a space where text touches it), so its list opens.
/** @param {{ view: any, cx: any }} params */
const insertLinkTrigger = ({ view, cx }) => {
  const box = view.cleanIn;
  const before = box.input.value().slice(0, box.input.selected_range().start);
  box.input.replace(before && !/\s$/.test(before) ? " #" : "#");
  box.dismissed = null;
  box.input.focus();
  const folder = readLinksFolder(String(box.id));
  if (folder && !checking()) loadCleanList({ trigger: "#", folder, cx });
  cx.notify();
};

// ⌘O, + › Image or file…: the system's file picker; each file a chip. This computer's agents only.
/** @param {{ view: any, cx: any }} params */
const handleAttachFiles = ({ view, cx }) => {
  const box = view.cleanIn;
  box.isPlusOpen = false;
  if (!isLocalAddress(box.id)) return;
  attachPickedFiles({ field: box, root: readListFolder(String(box.id)) || null, cx });
  cx.notify();
};

/** @param {{ view: any, item: PlusItem, cx: any }} params */
const handlePlusPick = ({ view, item, cx }) => {
  view.cleanIn.isPlusOpen = false;
  switch (item) {
    case "files": return handleAttachFiles({ view, cx });
    case "link": return insertLinkTrigger({ view, cx });
    default: {
      /** @type {never} */
      const unknown = item;
      throw new Error(`unknown plus item: ${unknown}`);
    }
  }
};

// The list over the input: the value in mono, a skill's description or a link's title after it (a
// link's state dot at the end), the picked row lit; a note while # has none.
/** @param {{ view: any, ui: Ui, list: CleanPicker }} params */
const pickList = ({ view, ui, list }) => {
  const { tokens, c } = ui;
  const picked = Math.min(view.cleanIn.pickIndex, list.items.length - 1);
  const box = v_flex().id("clean-pick").absolute().bottom_full().left(tokens.space.s5).right(tokens.space.s5).mb(tokens.space.s2)
    .p(tokens.space.s2).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg();
  if (list.items.length === 0) {
    return box.child(div().h(tokens.size.rowH).px(tokens.space.s4).flex().items_center().text_size(tokens.type.sm).text_color(c.textMuted).child(list.note ?? ""));
  }
  return box
    .children(list.items.map((item, index) => {
      const id = `clean-pick-${index}`;
      return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: index === picked || isHovered({ ui, id }), color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s5).px(tokens.space.s4).text_size(tokens.type.sm)
          .child(div().flex_none().font_family(ui.mono).text_color(list.query.trigger === "/" ? c.action : c.text).child(item.label))
          .when(Boolean(item.title), (b) => b.child(div().flex_1().min_w(0).truncate().text_color(c.textMuted).child(item.title)))
          .when(Boolean(item.state), (b) => b.child(div().flex_none().size(LINK_DOT).rounded(LINK_DOT)
            .bg(getLinkDotColor({ ui, state: item.state }) ?? c.textSubtle))))
        .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handlePick({ view, item, query: list.query, cx })), { ui, id });
    }))
    .child(div().w_full().px(tokens.space.s4).pt(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle).child(COPY.pickHint));
};

// The input (round 7 item 14, desk.css .b-input): a framed box across the whole pane, brighter
// while it has the keyboard; the ❯ lavender while focused. / @ and # open their list over it, the +
// at its end the + menu. While something waits it is the answer dock's field, under the ask in one
// ochre frame (round 8).
// A chip in the input: an image opens the viewer on the input's images; the rest as New work's.
/** @param {{ view: any, m: DeskMember, token: any, root: string | null, cx: any }} params */
const handleTokenClick = ({ view, m, token, root, cx }) => {
  if (getTokenKind(token) !== "image") {
    openToken({ token, root, cx });
    return;
  }
  const fileOf = (/** @type {any} */ t) => /: ([^\]]+)\]$/.exec(String(t.text ?? ""))?.[1] ?? null;
  const files = /** @type {import("gpui-base").InlineTokenSpan[]} */ (view.cleanIn?.input.tokens() ?? [])
    .map((x) => x.token).filter((t) => getTokenKind(t) === "image").map(fileOf).filter((f) => f !== null);
  const file = fileOf(token);
  if (!file) return;
  openImageViewer({ files: files.length ? files : [file], at: Math.max(0, files.indexOf(file)), from: COPY.inputImagesFrom(m.label) });
};

/** @param {{ view: any, ui: Ui, m: DeskMember, cleanAsk: CleanAsk | null }} params */
const inputRow = ({ view, ui, m, cleanAsk }) => {
  const { tokens, c } = ui;
  const box = view.cleanIn ?? null;
  const isFocused = Boolean(box?.isFocused);
  const placeholder = getInputPlaceholder({ label: m.label, cleanAsk });
  const isEmpty = !box || box.input.value() === "";
  const isLocal = isLocalAddress(m.id);
  const folder = isLocal ? readListFolder(m.id) : "";
  const linksFolder = isLocal ? readLinksFolder(m.id) : "";
  // The + menu shows instead of the / @ # list; neither on another machine's agent's + (it has none).
  const isPlusOpen = Boolean(box?.isPlusOpen) && isLocal;
  const list = box && !checking() && !isPlusOpen ? readPicker({ view, m }) : null;
  const links = linksFolder ? readCleanList({ trigger: "#", folder: linksFolder }) : null;
  const field = div().relative().flex_1().min_w(0)
    .when(box !== null, (x) => x.child(Textarea.new(box.input).w_full().text_size(TEXT).text_color(c.text)
      .token((/** @type {any} */ ctx) => tokenChip({ ui, ctx, state: links ? readLinkState({ lists: [{ status: "success", value: links }], url: ctx.token.text }) : null }))
      .on_token_click((/** @type {any} */ e, /** @type {any} */ cx) => handleTokenClick({ view, m, token: e.token, root: folder || null, cx }))))
    // An input paints its own placeholder in the text color, so the row draws it (06 change 57).
    .when(isEmpty, (x) => x.child(div().absolute().top(0).left(0).right(0).truncate().text_color(c.textSubtle).child(placeholder)));
  const isDock = cleanAsk !== null;
  let frame = h_flex().id(`clean-input-${m.id}`).w_full().min_w(0).items_start().gap(CH)
    .py(tokens.space.s4).px(tokens.space.s5)
    .when(!isDock, (x) => x.rounded(tokens.radius.md).bg(c.surface).border(1).border_color(isFocused ? c.focusLine : c.border))
    .when(isDock, (x) => x.bg(c.island).border_t_1().border_color(c.border))
    .child(div().flex_none().w(MARK_W).font_weight(600).text_color(isFocused ? c.action : c.textSubtle).child("❯"))
    .child(field)
    .when(box !== null && isLocal, (x) => x.child(plusButton({ view, ui, m, isOpen: isPlusOpen })))
    .tooltip(COPY.inputLabel(m.label));
  if (box) {
    frame = frame.on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      box.input.focus();
      if (box.isPlusOpen) {
        box.isPlusOpen = false;
        cx.notify();
      }
    });
    if (isLocal) frame = frame.on_drop((/** @type {{ paths: string[] }} */ { paths }, /** @type {any} */ cx) => attachPaths({ field: box, paths, root: folder || null, cx }));
    const rows = isPlusOpen ? PLUS_ITEMS.length : list ? list.items.length : 0;
    if (rows > 0) {
      /** @param {number} step @param {any} cx */
      const move = (step, cx) => {
        if (isPlusOpen) box.menuIndex = (Math.min(box.menuIndex, rows - 1) + step + rows) % rows;
        else box.pickIndex = (Math.min(box.pickIndex, rows - 1) + step + rows) % rows;
        cx.notify();
      };
      frame = frame.key_context(PICK_CONTEXT)
        .on_action("clean-pick-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => move(-1, cx))
        .on_action("clean-pick-next", (/** @type {any} */ _e, /** @type {any} */ cx) => move(1, cx))
        .on_action("clean-attach-files", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAttachFiles({ view, cx }))
        .on_action("clean-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
          if (isPlusOpen) {
            handlePlusPick({ view, item: PLUS_ITEMS[Math.min(box.menuIndex, rows - 1)].value, cx });
            return;
          }
          const item = list?.items[Math.min(box.pickIndex, rows - 1)];
          if (item && list) handlePick({ view, item, query: list.query, cx });
        })
        .on_action("clean-pick-dismiss", (/** @type {any} */ _e, /** @type {any} */ cx) => {
          if (isPlusOpen) box.isPlusOpen = false;
          else if (list) box.dismissed = `${list.query.trigger}${list.query.start}`;
          cx.notify();
        });
    } else if (list) {
      // A note (the # list loading, failed or empty): ↵ or esc closes it, as New work's; the next ↵ sends.
      /** @param {any} _e @param {any} cx */
      const dismiss = (_e, cx) => {
        box.dismissed = `${list.query.trigger}${list.query.start}`;
        cx.notify();
      };
      frame = frame.key_context(PICK_CONTEXT).on_action("clean-pick-dismiss", dismiss).on_action("clean-pick", dismiss)
        .on_action("clean-attach-files", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAttachFiles({ view, cx }));
    } else if (cleanAsk && isEmpty) {
      // The dock's empty field: a digit answers, esc cancels, ↵ submits a multi-select's picks.
      frame = frame.key_context(ANSWER_CONTEXT)
        .on_action("clean-send", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSend({ view, m, cleanAsk, cx }))
        .on_action("clean-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
          box.input.replace("\n");
          cx.notify();
        })
        .on_action("clean-answer-esc", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAnswerEscape({ view, m, cx }))
        .on_action("clean-attach-files", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAttachFiles({ view, cx }));
      for (const digit of ANSWER_DIGITS) {
        frame = frame.on_action(`clean-answer-${digit}`, (/** @type {any} */ _e, /** @type {any} */ cx) => handleAnswerDigit({ view, m, cleanAsk, digit, cx }));
      }
    } else {
      frame = frame.key_context(INPUT_CONTEXT)
        .on_action("clean-send", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSend({ view, m, cleanAsk, cx }))
        .on_action("clean-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
          box.input.replace("\n");
          cx.notify();
        })
        .on_action("clean-attach-files", (/** @type {any} */ _e, /** @type {any} */ cx) => handleAttachFiles({ view, cx }));
    }
  }
  return div().relative().flex_none().w_full().px(tokens.space.s5).pt(tokens.space.s3).pb(tokens.space.s4)
    .font_family(ui.mono).text_size(TEXT).line_height(LINE_HEIGHT)
    .when(!isDock, (x) => x.child(frame))
    .when(isDock, (x) => x.child(v_flex().w_full().min_w(0).rounded(tokens.radius.md).bg(c.surface).border(1)
      .border_color(isFocused ? c.needs : c.needsLine).overflow_hidden()
      .child(answerDock({ view, ui, m, cleanAsk: /** @type {CleanAsk} */ (cleanAsk) }))
      .child(frame)))
    .when(list !== null, (x) => x.child(pickList({ view, ui, list: /** @type {CleanPicker} */ (list) })))
    .when(isPlusOpen, (x) => x.child(plusMenu({ view, ui })));
};

// The + at the end of the field (variant A, docs/redesign/spikes/clean-input): a quiet 24px button
// on the last line; it opens the + menu. Its press keeps the field's own mouse down away.
/** @param {{ view: any, ui: Ui, m: DeskMember, isOpen: boolean }} params */
const plusButton = ({ view, ui, m, isOpen }) => div().flex_none().self_end().my(-PLUS_NUDGE).mr(-ui.tokens.space.s3)
  .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
  .child(iconButton({
    id: `clean-plus-${m.id}`, ui, iconName: "plus", size: "sm", isPressed: isOpen, tooltip: `${COPY.add}  ⌘O`,
    onClick: (/** @type {any} */ cx) => {
      const box = view.cleanIn;
      box.isPlusOpen = !box.isPlusOpen;
      box.menuIndex = 0;
      box.input.focus();
      cx.notify();
    },
  }));

// The + menu over the input's right end: Image or file… (⌘O) and PR or issue (#), the picked row lit.
/** @param {{ view: any, ui: Ui }} params */
const plusMenu = ({ view, ui }) => {
  const { tokens, c } = ui;
  const picked = Math.min(view.cleanIn.menuIndex, PLUS_ITEMS.length - 1);
  return v_flex().id("clean-plus-menu").absolute().bottom_full().right(tokens.space.s5).w(PLUS_W).mb(tokens.space.s2)
    .p(tokens.space.s2).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .children(PLUS_ITEMS.map((item, index) => {
      const id = `clean-plus-${item.value}`;
      return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: index === picked || isHovered({ ui, id }), color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm)
          .child(icon({ name: item.icon, size: tokens.size.icon, color: c.textMuted }))
          .child(div().flex_1().text_color(c.text).child(COPY.plus[item.value]))
          .child(div().flex_none().text_size(tokens.type.xs).text_color(c.textSubtle).child(item.hint)))
        .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handlePlusPick({ view, item: item.value, cx })), { ui, id });
    }));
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
  // The right-click menu's Paste into the input (round 8) rides along: it goes in at the caret.
  const paste = typeof ask?.paste === "string" ? ask.paste : "";
  view.asyncCx.timer.after(FOCUS_DELAY_MS, () => {
    box.input.focus();
    if (paste) box.input.replace(paste);
  });
};

// Round 8: a right-click opens the Clean pane's menu at the pointer (model/cleanMenu.js): the
// message under it to copy, Paste into the input, Terminal, and the pane menu a terminal gets.
/** @param {{ m: DeskMember, text: string }} params */
const openCleanMenu = ({ m, text }) => {
  if (checking()) return;
  openRowMenu({ menuKey: getCleanMenuKey({ pane: readMemberPane({ member: m }) ?? "", member: m.id, text }), spot: null });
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
  if (isLive && m.state === "needs" && view.asyncCx && !checking() && !isScreenFresh({ view, member: m })) {
    view.asyncCx.timer.after(0, (cx) => void readScreen({ view, cx, member: m }));
  }
  const entries = withPending({ view, id: m.id, entries: isLive ? read?.entries ?? [] : readDemoSession(m.id) });
  const blocks = getCleanBlocks({ entries, state: m.state, wait: getWaitText({ since: m.since, now: world.now }), showReports: isReportsOn(), labels });
  const cleanAsk = readCleanAsk({ view, m });
  /** @type {any[]} */
  // A right-click on a message offers to copy it; the pointer on it shows its copy button.
  const children = blocks.map((block, i) => {
    const key = `${m.id}:${block.id}`;
    const text = getCleanBlockText(block);
    return div().id(`cl-menu-${block.id}`).w_full().min_w(0)
      .on_hover((/** @type {boolean} */ isOn, /** @type {any} */ cx) => {
        const next = isOn ? key : view.clean.hoverBlock === key ? null : view.clean.hoverBlock;
        if (next === view.clean.hoverBlock) return;
        view.clean.hoverBlock = next;
        cx.notify();
      })
      .on_mouse_down("right", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        cx.stop_propagation();
        openCleanMenu({ m, text });
      })
      .child(blockView({ view, ui, block, isFirst: i === 0, memberId: m.id, copy: copyButton({ view, ui, key, text }) }));
  });
  if (isLive && !read) children.unshift(note({ ui, text: `Reading the transcript of ${m.label}…` }));
  else if (isLive && read?.path === null) children.unshift(note({ ui, text: `No transcript of ${m.label} on this machine. ⌘\\ shows its terminal.` }));
  if (cleanAsk) children.push(waitMarker({ ui, m }));
  // Under `herdr-app check` the lead waits on nothing: every kind of ask is built once so check runs them.
  if (checking()) children.push(...CHECK_ASKS.map((x) => answerDock({ view, ui, m, cleanAsk: x })));
  const handle = checking() ? null : getHandle({ view, id: m.id });
  followBottom({ view, id: m.id, count: blocks.length + (cleanAsk ? 1 : 0), handle });
  let area = v_flex().id(`clean-scroll-${m.id}`).size_full().overflow_y_scroll();
  if (handle) area = area.track_scroll(handle);
  return root.on_mouse_down("right", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    cx.stop_propagation();
    openCleanMenu({ m, text: "" });
  }).child(v_flex().size_full()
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
    // Prompt image files asked for (io/imageView.js loadCleanImage), so each is read once.
    imageWaits: new Set(),
    // The message under the pointer (`<member>:<block id>`), and the one just copied with its copy button.
    hoverBlock: null, copied: null,
  };
  if (checking()) return;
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
    // The / @ # list: the row picked, the word whose list esc closed, the word last seen.
    pickIndex: 0, dismissed: null, lastQuery: null,
    // A prompt field (parts/promptField.js): pasted images' folder and last number, the text before
    // the last change; the + menu and its picked row.
    imageDir: null, lastImageNumber: 0, lastValue: "", isPlusOpen: false, menuIndex: 0,
    // A multi-select's picks in the answer dock, by member, wait and question (getPicksKey).
    picks: {},
  };
  cx.bind_keys(INPUT_KEYS);
  sweepImageFolders();
  input.on("change", (_e, cx) => handleInputChange({ view, cx }));
  // A paste with no text: the clipboard's image, for an agent on this computer.
  input.on("paste_other", (_e, cx) => {
    if (isLocalAddress(view.cleanIn.id)) attachPastedImage({ field: view.cleanIn, cx });
  });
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
