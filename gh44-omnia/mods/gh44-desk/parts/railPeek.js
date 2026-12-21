// The rail's peek: the group under the pointer, unfolded beside the rail (io/railPeek.js opens it as
// a window overlay with { part: "railPeek", key, isSwap }). A head with the group's mark, name and
// place; a row per team with what it does now, or a lead with its children; Allow once and Deny on
// a row that waits on a permission; a space's terminals with their ports; then the last lines of
// the row under the pointer, read again every 2s. A click on a row puts its agent on the stage.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, checking } from "herdr";
import { getFirstPeekRow, getPeekRowHeight, PEEK_BOX, PEEK_HIDE_MS, PEEK_LINES, PEEK_READ_MS } from "../model/railPeek.js";
import { readTaskDoc } from "../model/taskDoc.js";
import { getMember } from "../model/world.js";
import { getDemoSidebar } from "../model/demo.js";
import { readInput, readWorld, isDemo } from "../io/live.js";
import {
  readRailGroups, readPeekContent, readPeek, readPeekText, readPeekLines, closePeek, forgetPeek, setPeekHot, closePeekUnlessKept, canPeek,
} from "../io/railPeek.js";
import { answerMember } from "../io/answer.js";
import { readSpacesGit } from "../io/git.js";
import { readPorts } from "../io/ports.js";
import { openNewWork } from "../io/newWork.js";
import { readStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";
import { openShellTab } from "../io/tabs.js";
import { readTask } from "../io/task.js";
import { showToast } from "../io/toasts.js";
import { glyph } from "../ui/glyphs.js";
import { icon } from "../ui/icons.js";
import { button, hoverLayer, iconButton, isHovered, tag, trackHover } from "../ui/kit.js";
import { enter, isEntered, pop } from "../ui/motion.js";
import { railMark, segmentBar } from "./railMarks.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/railPeek.js").PeekRow} PeekRow */
/** @typedef {import("../model/rail.js").RailGroup} RailGroup */
/** @typedef {{ key: string | null, overlay: string | null, focus: string | null, texts: Record<string, string>, ports: Record<string, number[]>, behind: number,
 *   stages: Record<string, "from" | "to">, isClosing: boolean, hideGen: number, bornAt: number }} PeekUi */

const STAGE_KEY = "panel";
// The store names the new peek right after its overlay opens; until then an empty store is no close.
const BIRTH_MS = 1_000;
const ROW = { padX: 8, childInset: 18, segment: 8 };
const COPY = {
  label: "Peek", allow: "Allow once", deny: "Deny", empty: "No agents here.",
  /** @param {RailGroup} group */
  newWork: (group) => (group.isTeam ? `New child of ${group.name}` : `New work in ${group.name}`),
  /** @param {number} n */
  teams: (n) => `${n} ${n === 1 ? "team" : "teams"}`,
};

/** @param {any} view @returns {PeekUi} */
const stateOf = (view) => {
  view.railPeekUi ??= { key: null, overlay: null, focus: null, texts: {}, ports: {}, behind: 0, stages: {}, isClosing: false, hideGen: 0, bornAt: Date.now() };
  return view.railPeekUi;
};

// Under `herdr-app check` there is no overlay: the first group stands in.
/** @param {PeekUi} peek */
const readGroup = (peek) => {
  const groups = readRailGroups();
  return checking() ? groups[0] ?? null : groups.find((g) => g.key === peek.key) ?? null;
};

/** @param {{ peek: PeekUi, rows: PeekRow[] }} params */
const getFocusRow = ({ peek, rows }) => rows.find((r) => r.id === peek.focus) ?? getFirstPeekRow(rows);

// ── Reading ──

/** @param {{ peek: PeekUi, cx: any }} params */
const refreshLines = async ({ peek, cx }) => {
  const group = readGroup(peek);
  const row = group ? getFocusRow({ peek, rows: readPeekContent(group).rows }) : null;
  if (!row) return;
  const text = await readPeekText(row.speaker);
  if (peek.isClosing || peek.texts[row.speaker] === text) return;
  peek.texts[row.speaker] = text;
  cx.notify();
};

// A space's ports and how far its branch is behind: read once, they fill in after the panel shows.
/** @param {{ peek: PeekUi, group: RailGroup, cx: any }} params */
const readPlace = async ({ peek, group, cx }) => {
  const input = readInput();
  const [git, ports] = await Promise.all([
    readSpacesGit({ spaces: input.spaces.filter((/** @type {any} */ s) => s.id === group.space), panes: input.panes ?? [] }),
    readPorts({ terminals: readPeekContent(group).terminals, roots: new Map() }),
  ]);
  peek.behind = git[group.space ?? ""]?.behind ?? 0;
  peek.ports = ports;
  if (!peek.isClosing) cx.notify();
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  const peek = stateOf(view);
  if (checking()) return;
  const p = props() ?? {};
  peek.key = typeof p.key === "string" ? p.key : null;
  peek.overlay = typeof p.overlay === "string" ? p.overlay : null;
  if (p.isSwap === true) peek.stages[STAGE_KEY] = "to";
  else enter({ stages: peek.stages, key: STAGE_KEY, cx, motion: view.motion });
  const group = readGroup(peek);
  if (isDemo()) {
    const demo = getDemoSidebar({ started: readStore("nwDemo") });
    peek.ports = demo.ports;
    peek.behind = demo.git[group?.space ?? ""]?.behind ?? 0;
    return;
  }
  if (group?.space) {
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        await readPlace({ peek, group, cx });
      } catch (error) {
        console.log(`gh44-desk: ports and git of ${group.name} not read: ${error}`);
      }
    });
  }
  cx.spawn(async (/** @type {any} */ cx) => {
    while (!peek.isClosing) {
      await refreshLines({ peek, cx });
      await cx.sleep(PEEK_READ_MS);
    }
  });
};

/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const peek = stateOf(view);
  peek.isClosing = true;
  forgetPeek(peek.overlay);
};

// Its group went, the rail unfolded, a menu opened or another peek took over: close on the next
// tick, since a render writes nothing.
/** @param {{ view: any, peek: PeekUi, group: RailGroup | null }} params */
const closeWhenStale = ({ view, peek, group }) => {
  if (peek.isClosing || checking()) return;
  const open = readPeek();
  const isGone = open ? open.overlay !== peek.overlay : Date.now() - peek.bornAt > BIRTH_MS;
  if (!isGone && group && canPeek()) return;
  peek.isClosing = true;
  view.asyncCx?.timer.after(0, () => {
    if (readPeek()?.overlay === peek.overlay) closePeek();
  });
};

// ── Handlers ──

/** @param {{ peek: PeekUi, isOn: boolean, cx: any }} params */
const handleHover = ({ peek, isOn, cx }) => {
  if (checking()) return;
  peek.hideGen += 1;
  setPeekHot(isOn);
  if (isOn) return;
  const gen = peek.hideGen;
  cx.timer.after(PEEK_HIDE_MS, () => {
    if (peek.hideGen === gen && readPeek()?.overlay === peek.overlay) closePeekUnlessKept();
  });
};

/** @param {{ peek: PeekUi, row: PeekRow, cx: any }} params */
const handleRowEnter = ({ peek, row, cx }) => {
  if (checking() || peek.focus === row.id) return;
  peek.focus = row.id;
  if (!isDemo()) cx.spawn((/** @type {any} */ cx) => refreshLines({ peek, cx }));
};

/** @param {{ id: string }} params */
const handleOpen = ({ id }) => {
  closePeek();
  putOnStage({ id });
};

// An open decision the agent raised in its team's task doc is recorded with the answer, as a pane head does.
/** @param {{ id: string, choice: "once" | "deny", cx: any }} params */
const handleAnswer = ({ id, choice, cx }) => {
  cx.stop_propagation();
  const world = readWorld();
  const m = getMember({ world, id });
  if (!m) return;
  const shown = readTask({ root: getMember({ world, id: m.root }) });
  const docName = shown.status === "ready" ? shown.name : null;
  const decisions = shown.status === "ready" ? readTaskDoc(shown.doc)?.decisions ?? [] : [];
  const decision = decisions.find((d) => d.state === "open" && d.from === m.id)?.q ?? null;
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await answerMember({ terminal: m.id, choice, docName, decision, cx: acx });
    switch (outcome.status) {
      case "sent":
        showToast({ text: `Sent ${outcome.key} to ${m.label} (hc keys, same terminal).` });
        return;
      case "failed":
        showToast({ text: `Could not answer ${m.label}: ${outcome.reason}` });
        return;
      default:
        throw new Error(`unknown answer outcome: ${/** @type {any} */ (outcome).status}`);
    }
  });
};

/** @param {{ group: RailGroup }} params */
const handleNewWork = ({ group }) => {
  closePeek();
  if (group.newWork) openNewWork(group.newWork);
};

/** @param {{ term: string }} params */
const handleTerminal = ({ term }) => {
  closePeek();
  openShellTab({ term });
};

// ── Pieces ──

/** @param {{ ui: Ui, group: RailGroup, behind: number }} params */
const head = ({ ui, group, behind }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const space = world.spaces.find((s) => s.id === (group.space ?? (group.isTeam ? group.teams[0][0].space : null)));
  const place = group.isTeam ? space?.name : space && space.branch !== space.name ? space.branch : null;
  const sub = [place || COPY.teams(group.teams.length), behind > 0 ? `↓${behind}` : ""].filter(Boolean).join(" ");
  return h_flex().id("rp-head").flex_none().w_full().h(PEEK_BOX.headH).items_center().gap(tokens.space.s4).pl(tokens.space.s5).pr(tokens.space.s3)
    .child(railMark({ id: "rp-mark", ui, mark: group.mark }))
    .child(div().flex_shrink(1).min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(group.name))
    .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.xs).text_color(c.textMuted).child(sub))
    .when(group.newWork !== null, (el) => el.child(iconButton({
      id: "rp-new", ui, iconName: "plus", size: "sm", tooltip: COPY.newWork(group), ariaLabel: COPY.newWork(group), onClick: () => handleNewWork({ group }),
    })));
};

/** @param {{ ui: Ui, peek: PeekUi, row: PeekRow, isFocus: boolean }} params */
const teamRow = ({ ui, peek, row, isFocus }) => {
  const { tokens, c } = ui;
  const id = `rp-${row.id}`;
  const inset = ROW.padX + (row.isChild ? ROW.childInset : 0);
  const textLeft = inset + tokens.size.glyph * 2 + tokens.space.s4;
  const radius = tokens.radius.sm;
  const line = h_flex().w_full().h(PEEK_BOX.rowH).items_center().gap(tokens.space.s4).pl(inset).pr(ROW.padX)
    // The icon and its state mark share one cell, so every name starts on one line.
    .child(div().flex_none().w(tokens.size.glyph * 2).child(glyph({
      id: `${id}-glyph`, state: row.state, logo: row.logo, role: row.isLead ? "lead" : "agent", tokens, motion: ui.motion,
    })))
    .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.base).font_weight(row.isCurrent ? 600 : 400).text_color(c.text).child(row.name))
    .when(row.chip !== null, (el) => el.child(div().flex_none().text_size(tokens.type.xs).text_color(c.textMuted).child(row.chip ?? "")))
    .when(row.segments.length > 0, (el) => el.child(segmentBar({ ui, states: row.segments, width: ROW.segment })))
    .child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textMuted).child(row.wait));
  return trackHover(v_flex().id(id).relative().flex_none().w_full().h(getPeekRowHeight(row)).rounded(radius).cursor_pointer()
    .role("button").accessibility_label(row.name)
    .child(hoverLayer({ id: `${id}-on`, ui, isOn: isFocus, color: c.hover, radius }))
    .child(line)
    .when(row.note !== null, (el) => el.child(div().flex_none().h(PEEK_BOX.noteH).line_height(`${PEEK_BOX.noteH}px`).pl(textLeft).pr(ROW.padX).truncate().mt(-tokens.space.s2)
      .text_size(tokens.type.xs).text_color(c.textMuted).child(row.note ?? "")))
    .when(row.isAsking, (el) => el.child(h_flex().flex_none().h(PEEK_BOX.askH).items_center().gap(tokens.space.s2).pl(textLeft)
      .child(button({ id: `${id}-once`, ui, label: COPY.allow, variant: "primary", size: "slim", onClick: (cx) => handleAnswer({ id: row.speaker, choice: "once", cx }) }))
      .child(button({ id: `${id}-deny`, ui, label: COPY.deny, variant: "ghost", size: "slim", onClick: (cx) => handleAnswer({ id: row.speaker, choice: "deny", cx }) }))))
    .on_click(() => handleOpen({ id: row.id })), {
    ui, id, onHover: (isOn, cx) => {
      if (isOn) handleRowEnter({ peek, row, cx });
    },
  });
};

/** @param {{ ui: Ui, terminal: import("../model/sidebar.js").DeskTerminal, ports: number[] }} params */
const terminalRow = ({ ui, terminal, ports }) => {
  const { tokens, c } = ui;
  const id = `rp-term-${terminal.id}`;
  const radius = tokens.radius.sm;
  return trackHover(h_flex().id(id).relative().flex_none().w_full().h(PEEK_BOX.rowH).rounded(radius).cursor_pointer()
    .role("button").accessibility_label(terminal.name)
    .child(hoverLayer({ id: `${id}-on`, ui, isOn: isHovered({ ui, id }), color: c.hover, radius }))
    .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(ROW.padX)
      .child(div().flex_none().w(tokens.size.glyph * 2).child(icon({ name: "terminal", size: tokens.size.icon, color: c.textSubtle })))
      .child(div().flex_1().min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).text_color(c.textMuted).child(terminal.name))
      .children(ports.map((port) => tag({ ui, label: `:${port}`, tone: "lead" }))))
    .on_click(() => handleTerminal({ term: terminal.id })), { ui, id });
};

// Lines sit at the bottom, the newest last.
/** @param {{ ui: Ui, peek: PeekUi, row: PeekRow }} params */
const tail = ({ ui, peek, row }) => {
  const { tokens, c } = ui;
  const speaker = getMember({ world: readWorld(), id: row.speaker });
  const lines = readPeekLines({ id: row.speaker, text: peek.texts[row.speaker] ?? "", isWorking: speaker?.state === "working" });
  return v_flex().id("rp-tail").flex_1().min_h(0).mx(PEEK_BOX.tailGap).mb(PEEK_BOX.tailGap).px(tokens.space.s4).py(PEEK_BOX.tailPad).justify_end()
    .rounded(tokens.radius.md).bg(c.island).overflow_hidden().font_family(ui.mono).text_size(tokens.type.xs)
    .children(lines.map((line, i) => div().id(`rp-l${i}`).flex_none().w_full().h(PEEK_BOX.tailLineH).line_height(`${PEEK_BOX.tailLineH}px`).truncate()
      .text_color(line.isWorking ? c.working : c.textMuted).child(line.text || " ")));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const peek = stateOf(view);
  const group = readGroup(peek);
  closeWhenStale({ view, peek, group });
  if (!group) return div().id("rail-peek").size_full();
  const { rows, terminals } = readPeekContent(group);
  const focus = getFocusRow({ peek, rows });
  const listH = rows.reduce((h, row) => h + getPeekRowHeight(row), 0) + (rows.length === 0 ? PEEK_BOX.rowH : 0) + terminals.length * PEEK_BOX.rowH + PEEK_BOX.rowsPad;
  const panel = v_flex().id("rail-peek").relative().size_full().bg(c.surface).border(PEEK_BOX.border).border_color(c.border).rounded(tokens.radius.lg)
    .overflow_hidden().text_color(c.text).role("dialog").accessibility_label(`${COPY.label}: ${group.name}`)
    // A window overlay drags on any press it does not stop.
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_hover((/** @type {boolean} */ isOn, /** @type {any} */ cx) => handleHover({ peek, isOn, cx }))
    .child(head({ ui, group, behind: peek.behind }))
    .child(v_flex().id("rp-rows").w_full().h(listH).flex_shrink(1).min_h(0).overflow_y_scroll().px(tokens.space.s2).pb(PEEK_BOX.rowsPad)
      .when(rows.length === 0, (el) => el.child(div().flex_none().h(PEEK_BOX.rowH).px(ROW.padX).text_size(tokens.type.sm).text_color(c.textMuted).child(COPY.empty)))
      .children(rows.map((row) => teamRow({ ui, peek, row, isFocus: row.id === focus?.id })))
      .children(terminals.map((terminal) => terminalRow({ ui, terminal, ports: peek.ports[terminal.id] ?? [] }))))
    // The last lines keep their height; rows past the window's height scroll above them.
    .when(focus !== null, (el) => el.child(v_flex().flex_1().w_full()
      .min_h(PEEK_BOX.tailLineH * PEEK_LINES + PEEK_BOX.tailPad * 2 + PEEK_BOX.tailGap).child(tail({ ui, peek, row: /** @type {PeekRow} */ (focus) }))));
  return pop(panel, { isIn: checking() || isEntered({ stages: peek.stages, key: STAGE_KEY }), motion: ui.motion });
};
