// Peek on hover (slice 2.11; desk.js showPeek, desk.css .peek): a sidebar agent's last lines in a
// panel beside the sidebar (round 8: 560px wide, up to 20 lines, as big as the window lets it), opened by io/peek.js as a window overlay of gh44-desk
// ({ part: "peek", id, text }). The head carries the glyph, the name, "in <lead> · <space>" and the
// wait time; the note the reason tag and the agent's words; then its last lines; then Allow once
// and Deny while a permission waits (io/answer.js, the key its dialog shows) and Open, which puts
// the agent on the stage. The panel pops in (A5). Pointing at it keeps it open; leaving it closes
// it after 180ms unless the pointer is back on an agent row (omnia.desk.peek). It closes itself
// when it may no longer peek: the agent went or is on the desk, a drag or a menu started, a view is
// named, a row renamed, the sidebar collapsed or the setting turned off. Live lines are read again
// every 2s while it shows.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, checking } from "herdr";
import { getPeekInfo, PEEK_HIDE_MS, PEEK_READ_MS, PEEK_BOX } from "../model/peek.js";
import { getPendingAsk, getDemoAsk } from "../model/permission.js";
import { readTaskDoc } from "../model/taskDoc.js";
import { getMember } from "../model/world.js";
import { readWorld, isDemo } from "../io/live.js";
import { readPeek, readPeekText, readPeekLines, closePeek, forgetPeek, setPeekHot, hidePeekUnlessKept, canPeekNow } from "../io/peek.js";
import { readDemoSession } from "../io/ask.js";
import { answerMember } from "../io/answer.js";
import { putOnStage } from "../io/stage.js";
import { readTask } from "../io/task.js";
import { showToast } from "../io/toasts.js";
import { glyph } from "../ui/glyphs.js";
import { button, tag } from "../ui/kit.js";
import { pop, enter, isEntered } from "../ui/motion.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {{ id: string, text: string, overlay: string | null, stages: Record<string, "from" | "to">, isClosing: boolean, hideGen: number, bornAt: number }} PeekUi */

const STAGE_KEY = "panel";
// The store names the new peek right after the overlay opens; until then an empty store is no close.
const BIRTH_MS = 1_000;
// Under `herdr-app check` there is no overlay: the comp's 2 · clean-view, waiting on a permission.
const CHECK_ID = "t43";
// Lines: mono xs at line-height 1.55 (desk.css .peek .p-body); a bare number is a multiple of the size.
const LINE_HEIGHT = 1.55;
const COPY = {
  label: "Peek",
  allow: "Allow once",
  deny: "Deny",
  open: "Open",
  /** @param {string} name */
  openTip: (name) => `Open ${name} on the desk`,
  /** @param {string} key @param {string} label */
  sent: (key, label) => `Sent ${key} to ${label} (hc keys, same terminal).`,
  /** @param {string} label @param {string} reason */
  failed: (label, reason) => `Could not answer ${label}: ${reason}`,
};

/** @param {any} view @returns {PeekUi | null} */
const stateOf = (view) => view.peekUi ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (view.part !== "peek" && !checking()) return;
  const p = props() ?? {};
  /** @type {PeekUi} */
  const peek = {
    id: typeof p.id === "string" ? p.id : CHECK_ID, text: typeof p.text === "string" ? p.text : "",
    overlay: typeof p.overlay === "string" ? p.overlay : null, stages: {}, isClosing: false, hideGen: 0, bornAt: Date.now(),
  };
  view.peekUi = peek;
  if (checking()) return;
  enter({ stages: peek.stages, key: STAGE_KEY, cx, motion: view.motion });
  if (isDemo()) return;
  // Live lines move: read them again every 2s while the peek shows.
  cx.spawn(async (/** @type {any} */ cx) => {
    for (;;) {
      await cx.sleep(PEEK_READ_MS);
      if (peek.isClosing) return;
      const text = await readPeekText(peek.id);
      if (text === peek.text) continue;
      peek.text = text;
      cx.notify();
    }
  });
};

// The overlay went (closePeek, a layout switch): forget it.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const peek = stateOf(view);
  if (!peek) return;
  peek.isClosing = true;
  forgetPeek(peek.overlay);
};

// It may no longer peek (or another peek replaced it): close on the next tick, once.
/** @param {{ view: any, peek: PeekUi }} params */
const closeWhenStale = ({ view, peek }) => {
  if (peek.isClosing || checking()) return;
  const open = readPeek();
  const isGone = open ? open.overlay !== peek.overlay : Date.now() - peek.bornAt > BIRTH_MS;
  if (!isGone && canPeekNow(peek.id)) return;
  peek.isClosing = true;
  view.asyncCx?.timer.after(0, () => {
    if (readPeek()?.overlay === peek.overlay) closePeek();
  });
};

// ── Handlers ──

/** @param {{ view: any, isOn: boolean, cx: any }} params */
const handleHover = ({ view, isOn, cx }) => {
  const peek = stateOf(view);
  if (!peek || checking()) return;
  peek.hideGen += 1;
  setPeekHot(isOn);
  if (isOn) return;
  const gen = peek.hideGen;
  cx.timer.after(PEEK_HIDE_MS, () => {
    if (peek.hideGen !== gen) return;
    hidePeekUnlessKept(peek.id);
  });
};

/** @param {{ m: DeskMember, choice: "once" | "deny", cx: any }} params */
const handleAnswer = ({ m, choice, cx }) => {
  cx.stop_propagation();
  // An open decision the member raised in its team's task doc is recorded with the answer (as tiles do).
  const shown = readTask({ root: getMember({ world: readWorld(), id: m.root }) });
  const docName = shown.status === "ready" ? shown.name : null;
  const decision = shown.status === "ready" ? (readTaskDoc(shown.doc)?.decisions ?? []).find((d) => d.state === "open" && d.from === m.id)?.q ?? null : null;
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await answerMember({ terminal: m.id, choice, docName, decision, cx: acx });
    switch (outcome.status) {
      case "sent":
        showToast({ text: COPY.sent(outcome.key, m.label) });
        return;
      case "failed":
        showToast({ text: COPY.failed(m.label, outcome.reason) });
        return;
      default:
        throw new Error(`unknown answer outcome: ${/** @type {any} */ (outcome).status}`);
    }
  });
};

/** @param {{ m: DeskMember, cx: any }} params */
const handleOpen = ({ m, cx }) => {
  cx.stop_propagation();
  closePeek();
  putOnStage({ id: m.id });
};

// ── Pieces ──

/** @param {{ ui: Ui, m: DeskMember, info: ReturnType<typeof getPeekInfo> }} params */
const head = ({ ui, m, info }) => {
  const { tokens, c } = ui;
  const waitColor = info.waitTone === "blocked" ? c.blockedText : info.waitTone === "needs" ? c.needsText : c.textMuted;
  return h_flex().id("peek-head").flex_none().w_full().h(PEEK_BOX.headH).items_center().gap(tokens.space.s4)
    .pl(tokens.space.s5).pr(tokens.space.s4).bg(c.surface).border_b(1).border_color(c.hairline)
    .child(glyph({ id: "peek-glyph", state: m.state, tokens, motion: ui.motion, isLabelled: true }))
    .child(div().flex_shrink(1).min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(m.label))
    .when(Boolean(info.place), (el) => el.child(div().flex_shrink(1).min_w(0).truncate().text_size(tokens.type.xs).text_color(c.textMuted).child(info.place)))
    .child(div().flex_1().min_w(tokens.space.s3))
    .when(Boolean(info.wait), (el) => el.child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(waitColor).child(info.wait)));
};

/** @param {{ ui: Ui, info: ReturnType<typeof getPeekInfo> }} params */
const note = ({ ui, info }) => {
  const { tokens, c } = ui;
  return h_flex().id("peek-note").flex_none().w_full().min_w(0).h(PEEK_BOX.noteTop + PEEK_BOX.noteH).pt(PEEK_BOX.noteTop).px(tokens.space.s5)
    .items_center().gap(tokens.space.s2).bg(c.island).text_size(tokens.type.sm).text_color(c.text).whitespace_nowrap().overflow_hidden()
    .when(info.reason !== null, (el) => el.child(tag({ ui, label: info.reason?.label ?? "", tone: info.reason?.tone ?? "needs" })))
    .child(div().min_w(0).truncate().child(info.note));
};

// Lines sit at the bottom: when a re-read brings more than the panel was sized for, the oldest go.
/** @param {{ ui: Ui, lines: import("../model/tiles.js").TileLine[] }} params */
const body = ({ ui, lines }) => {
  const { tokens, c } = ui;
  return v_flex().id("peek-body").flex_1().min_h(0).w_full().min_w(0).overflow_hidden().justify_end().px(tokens.space.s5).py(PEEK_BOX.bodyPad).bg(c.island)
    .font_family(ui.mono).text_size(tokens.type.xs).line_height(LINE_HEIGHT)
    .children(lines.map((line, i) => div().id(`peek-l${i}`).flex_none().w_full().truncate()
      .text_color(line.isWorking ? c.working : i === lines.length - 1 ? c.textMuted : c.textSubtle)
      .child(line.text || " ")));
};

/** @param {{ ui: Ui, m: DeskMember, hasAsk: boolean }} params */
const actions = ({ ui, m, hasAsk }) => {
  const { tokens, c } = ui;
  return h_flex().id("peek-act").flex_none().w_full().h(PEEK_BOX.actH).items_center().gap(tokens.space.s3).px(tokens.space.s5)
    .bg(c.island).border_t(1).border_color(c.hairline)
    .when(hasAsk, (el) => el
      .child(button({ id: "peek-once", ui, label: COPY.allow, variant: "primary", size: "slim", onClick: (cx) => handleAnswer({ m, choice: "once", cx }) }))
      .child(button({ id: "peek-deny", ui, label: COPY.deny, variant: "ghost", size: "slim", onClick: (cx) => handleAnswer({ m, choice: "deny", cx }) })))
    .child(div().flex_1())
    .child(button({ id: "peek-open", ui, label: COPY.open, size: "slim", tooltip: COPY.openTip(m.label), onClick: (cx) => handleOpen({ m, cx }) }));
};

// The permission the member waits on: the comp's ask in demo mode, else hc's status with its screen.
/** @param {{ m: DeskMember, text: string }} params */
const readAsk = ({ m, text }) => {
  if (m.state !== "needs") return null;
  if (isDemo()) return getDemoAsk(readDemoSession(m.id));
  return getPendingAsk({ status: m, screen: text || null });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const peek = stateOf(view);
  const world = readWorld();
  const m = getMember({ world, id: peek?.id ?? CHECK_ID });
  if (peek) closeWhenStale({ view, peek });
  if (!m) return div().id("peek").size_full();
  const info = getPeekInfo({ member: m, world });
  const lines = readPeekLines({ id: m.id, text: peek?.text ?? "", isWorking: m.state === "working" });
  const panel = v_flex().id("peek").relative().size_full().bg(c.surface).border(1).border_color(c.border)
    .rounded(tokens.radius.lg).overflow_hidden().text_color(c.text)
    .role("dialog").accessibility_label(COPY.label)
    // A window overlay drags on any press it does not stop.
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_hover((/** @type {boolean} */ isOn, /** @type {any} */ cx) => handleHover({ view, isOn, cx }))
    .child(head({ ui, m, info }))
    .child(note({ ui, info }))
    .child(body({ ui, lines }))
    .child(actions({ ui, m, hasAsk: readAsk({ m, text: peek?.text ?? "" }) !== null }));
  const isIn = !peek || checking() ? true : isEntered({ stages: peek.stages, key: STAGE_KEY });
  return pop(panel, { isIn, motion: ui.motion });
};
