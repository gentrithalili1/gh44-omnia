// The team tiles under or beside the stage (desk.js tile, desk.css .tile and its 900px block): one
// island per other member of the shown team with its glyph, name and wait, the note line (the Lead
// mark, or the reason tag and the note) and its last lines, the working line in sky. A tile that
// waits on you has the needs or blocked line. A click puts that member on the stage. With the
// right island open the tiles run in a 112px strip under the stage, 8px below it; closed, in a
// 272px column beside it, 8px from it (Q28). The conductor sizes the block (model/deskLayout.js).
// With the lead on the stage the tiles are linked (slice 3.4): the block is 12px bigger and the
// 20px band between the stage and the tiles carries tree lines from the middle of the stage's side
// to the middle of each child's tile (round 5, model/tiles.js getGuideSlots). Hovering an owner in
// the right island (omnia.desk.hl) rings its tile in lavender and lights its tick (desk.css
// .tile.hl, A11). The tiles change orientation at once when the right island opens or closes.
// A tile that waits on a permission carries Allow once and Deny (slice 3.5, desk.js .t-act): the
// key its dialog shows goes to its terminal (io/answer.js), and an open decision it raised in the
// team's task doc is recorded as answered by you.
// props().empty draws the empty desk ("No tabs open", slice 1.3) in its own block.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, checking, settings } from "herdr";
import { tag, trackHover, isHovered, ringLayer, button } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { fadeIn } from "../ui/motion.js";
import { emptyState } from "./stub.js";
import { getTileMembers, getTileNote, getTileLineLimit, getTailLines, getSessionLines, getGuideSlots, GUIDE_BAND, GUIDE_BUS } from "../model/tiles.js";
import { getTileOrientation, getCanvasShape } from "../model/deskLayout.js";
import { getActiveTab, getStageMember as getTabStageMember } from "../model/tabs.js";
import { getWaitText, isAttention } from "../model/states.js";
import { getPendingAsk, getDemoAsk } from "../model/permission.js";
import { readTaskDoc } from "../model/taskDoc.js";
import { getMember } from "../model/world.js";
import { readWorld, isDemo } from "../io/live.js";
import { isRightOpen } from "../model/right.js";
import { readStore } from "../io/shared.js";
import { readTabs } from "../io/tabs.js";
import { focusMember } from "../io/nav.js";
import { readTails, TAIL_READ_MS } from "../io/tails.js";
import { readDemoSession } from "../io/ask.js";
import { answerMember } from "../io/answer.js";
import { readTask } from "../io/task.js";
import { showToast } from "../io/toasts.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */

// With a diff on the stage the whole team goes to the tiles, the author included (slice 5.4,
// desk.js renderCanvas `rest`): no member is left out, so the stage member is "" (no one).
/** @param {import("../model/tabs.js").TabState} state */
const getStageMember = (state) => (getActiveTab(state)?.diff ? "" : getTabStageMember(state));

// The empty desk sits 14vh down (desk.css .empty-wrap), 14% of the comp's 900px window.
const EMPTY_TOP = 126;
// The note line starts under the name: the glyph's 14px plus the header's gap, plus 2 (desk.css 22px).
const NOTE_INDENT = 22;
// Tile lines: mono xs at line-height 1.55 (desk.css .t-lines); a bare number is a multiple of the size.
const LINE_HEIGHT = 1.55;
// A line that fits within this share of its height still counts as whole (rounding of the box).
const FIT_SLACK = 0.02;

// The shown team's tiles, in tree order without the stage member, and whether guide lines tie them
// to the stage (the conductor's rule, model/deskLayout.js getCanvasShape). Under `herdr-app check`
// (no tab) the first team with children stands in, linked, so check runs every tile builder.
/** @param {{ world: DeskWorld }} params @returns {{ root: string, members: DeskMember[], isLinked: boolean } | null} */
const readTileTeam = ({ world }) => {
  const state = readTabs({ world });
  const tab = getActiveTab(state);
  if (tab?.kind === "team" && tab.root) {
    const team = world.members.filter((m) => m.root === tab.root);
    const { isLinked } = getCanvasShape({ tab, team, isRightOpen: isRightOpen(readStore("right")) });
    return { root: tab.root, members: getTileMembers({ members: world.members, root: tab.root, focus: getStageMember(state) ?? tab.root }), isLinked };
  }
  if (!checking()) return null;
  const lead = world.members.find((m) => world.members.some((x) => x.lead === m.id));
  return lead ? { root: lead.id, members: getTileMembers({ members: world.members, root: lead.id, focus: lead.id }), isLinked: true } : null;
};

// The band between the stage and the linked cards (model/tiles.js getGuideSlots): its slots repeat
// the cards (equal cards, 8px gaps), each card slot two equal halves around its 1px tick, so the
// ticks meet each card's middle at any size. The stub from the stage sits at the band's middle.
// The lit card's tick (hl) fades in over its tree-line one in lavender.
/** @param {{ ui: Ui, count: number, orientation: "strip" | "column", hlIndex: number }} params */
const guideBand = ({ ui, count, orientation, hlIndex }) => {
  const { tokens, c } = ui;
  const isStrip = orientation === "strip";
  // A line across the band (stage → cards): `from` to `to` px deep, 1px thick.
  /** @param {{ id: string, from: number, to: number, color: string }} params */
  const across = ({ id, from, to, color }) => {
    const el = div().id(id).flex_none().bg(color);
    return isStrip ? el.w(1).h(to - from).mt(from) : el.h(1).w(to - from).ml(from);
  };
  // The trunk through a slot part: 1px at GUIDE_BUS deep, the part's whole length.
  /** @param {{ id: string, isOn: boolean }} params */
  const trunk = ({ id, isOn }) => {
    const el = div().id(id).relative().flex_1().min_w(0).min_h(0);
    if (!isOn) return el;
    const line = div().id(`${id}-l`).absolute().bg(c.treeLine);
    return el.child(isStrip ? line.top(GUIDE_BUS).h(1).left(0).right(0) : line.left(GUIDE_BUS).w(1).top(0).bottom(0));
  };
  /** @param {import("../model/tiles.js").GuideSlot} slot */
  const slotEl = (slot) => {
    if (slot.kind === "gap") {
      const gap = trunk({ id: `guide-gap-${slot.index}`, isOn: true }).flex_none();
      return isStrip ? gap.w(tokens.size.gap).h_full() : gap.h(tokens.size.gap).w_full();
    }
    const id = `guide-tile-${slot.index}`;
    const tick = div().id(`${id}-tick`).relative().flex_none()
      .child(across({ id: `${id}-t`, from: GUIDE_BUS, to: GUIDE_BAND, color: c.treeLine }))
      .child(fadeIn(div().id(`${id}-hl`).absolute().top(0).left(0).size_full().flex().when(isStrip, (el) => el.flex_col())
        .child(across({ id: `${id}-th`, from: GUIDE_BUS, to: GUIDE_BAND, color: c.focus })), { isIn: slot.index === hlIndex, motion: ui.motion }));
    const sized = isStrip ? tick.w(1).h_full().flex_col() : tick.h(1).w_full().flex();
    return div().id(id).flex().when(!isStrip, (el) => el.flex_col()).flex_1().flex_basis(0).min_w(0).min_h(0)
      .child(trunk({ id: `${id}-a`, isOn: slot.isTrunkBefore }))
      .child(sized)
      .child(trunk({ id: `${id}-b`, isOn: slot.isTrunkAfter }));
  };
  // The stub from the middle of the stage's side to the trunk, over the slots.
  const stub = div().id("guide-stub").absolute().top(0).left(0).size_full().flex().justify_center()
    .when(isStrip, (el) => el.flex_row())
    .when(!isStrip, (el) => el.flex_col())
    .child(div().id("guide-stub-in").flex().flex_none().when(isStrip, (el) => el.flex_col().w(1).h_full()).when(!isStrip, (el) => el.h(1).w_full())
      .child(across({ id: "guide-stub-l", from: 0, to: GUIDE_BUS + 1, color: c.treeLine })));
  const slots = getGuideSlots({ count }).map(slotEl);
  return (isStrip
    ? div().id("guides").relative().flex().flex_row().flex_none().w_full().h(GUIDE_BAND)
    : div().id("guides").relative().flex().flex_col().flex_none().h_full().w(GUIDE_BAND))
    .children(slots).child(stub);
};

// A member's last lines: the comp's session in demo mode, else its screen as last read.
/** @param {{ view: any, m: DeskMember, n: number }} params */
const readLines = ({ view, m, n }) => {
  if (isDemo()) return getSessionLines({ entries: readDemoSession(m.id), n });
  return getTailLines({ text: view.tails?.[m.id] ?? "", n, isWorking: m.state === "working" });
};

/** @param {{ ui: Ui, m: DeskMember, world: DeskWorld }} params */
const noteLine = ({ ui, m, world }) => {
  const { tokens, c } = ui;
  const note = getTileNote({ member: m, members: world.members });
  return h_flex().flex_none().min_w(0).mt(tokens.space.s2).pl(NOTE_INDENT).items_center().gap(tokens.space.s2)
    .text_size(tokens.type.xs).text_color(isAttention(m.state) ? c.text : c.textMuted).whitespace_nowrap().overflow_hidden()
    .when(note.isLead, (el) => el.child(tag({ ui, label: "Lead", tone: "lead" })))
    .when(note.reason !== null, (el) => el.child(tag({ ui, label: note.reason?.label ?? "", tone: note.reason?.tone ?? "needs" })))
    .child(div().min_w(0).truncate().child(note.text));
};

// Whole lines only (round 5 polish): the box reports its height, and only the last lines that fit
// show, so no line is cut in half at the top as the card's height changes.
/** @param {{ view: any, ui: Ui, id: string, lines: import("../model/tiles.js").TileLine[], orientation: "strip" | "column" }} params */
const linesBlock = ({ view, ui, id, lines, orientation }) => {
  const { tokens, c } = ui;
  const fit = view.lineFit?.[id];
  const shown = typeof fit === "number" ? lines.slice(Math.max(0, lines.length - fit)) : lines;
  // Bottom-aligned (desk.css justify-content: flex-end): the lines hang from the box's bottom edge.
  return div().id(`${id}-lines`).relative().flex_1().min_h(0).overflow_hidden().mt(orientation === "strip" ? tokens.space.s2 : tokens.space.s4)
    .on_size_change(({ height }, cx) => {
      const zoom = Number(settings()?.zoom ?? 1) || 1;
      const next = Math.max(0, Math.floor(height / zoom / (tokens.type.xs * LINE_HEIGHT) + FIT_SLACK));
      if (view.lineFit?.[id] === next) return;
      view.lineFit = { ...(view.lineFit ?? {}), [id]: next };
      cx.notify();
    })
    .child(v_flex().absolute().left(0).right(0).bottom(0)
      .font_family(ui.mono).text_size(tokens.type.xs).line_height(LINE_HEIGHT)
      .children(shown.map((line, i) => div().flex_none().w_full().truncate()
        .text_color(line.isWorking ? c.working : i === shown.length - 1 ? c.textMuted : c.textSubtle)
        .child(line.text || " "))));
};

// The permission a member waits on: the comp's ask in demo mode, else hc's status with the screen
// the tiles last read (model/permission.js, the same ask Overview, Peek and clean mode answer).
/** @param {{ view: any, m: DeskMember }} params */
const readAsk = ({ view, m }) => {
  if (m.state !== "needs") return null;
  if (isDemo()) return getDemoAsk(readDemoSession(m.id));
  return getPendingAsk({ status: m, screen: view.tails?.[m.id] ?? null });
};

/** @typedef {{ docName: string | null, decisions: import("../model/taskDoc.js").TaskDecision[] }} TileTask */

// Allow once or Deny, then the comp's toast (desk.js answer()). An open decision the member raised
// in the task doc is recorded with the answer (as Overview's Needs you does).
/** @param {{ m: DeskMember, choice: "once" | "deny", task: TileTask, cx: any }} params */
const handleAnswer = ({ m, choice, task, cx }) => {
  cx.stop_propagation();
  const decision = task.decisions.find((d) => d.state === "open" && d.from === m.id)?.q ?? null;
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await answerMember({ terminal: m.id, choice, docName: task.docName, decision, cx: acx });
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

// desk.css .tile .t-act: small buttons 6px under the lines. A click between them is not a tile
// click (desk.js: [data-tile] ignores clicks inside .t-act).
/** @param {{ ui: Ui, m: DeskMember, task: TileTask }} params */
const answerRow = ({ ui, m, task }) => h_flex().id(`tile-${m.id}-act`).flex_none().mt(ui.tokens.space.s3).gap(ui.tokens.space.s2)
  .on_click((_e, cx) => cx.stop_propagation())
  .child(button({ id: `tile-${m.id}-once`, ui, label: "Allow once", variant: "primary", size: "sm", onClick: (cx) => handleAnswer({ m, choice: "once", task, cx }) }))
  .child(button({ id: `tile-${m.id}-deny`, ui, label: "Deny", variant: "ghost", size: "sm", onClick: (cx) => handleAnswer({ m, choice: "deny", task, cx }) }));

/** @param {{ view: any, ui: Ui, m: DeskMember, world: DeskWorld, orientation: "strip" | "column", isHl: boolean, task: TileTask }} params */
const tile = ({ view, ui, m, world, orientation, isHl, task }) => {
  const { tokens, c } = ui;
  const id = `tile-${m.id}`;
  const isHover = isHovered({ ui, id });
  const radius = tokens.size.islandRadius;
  const stateLine = m.state === "needs" ? c.needsLine : m.state === "blocked" ? c.blockedLine : null;
  const n = getTileLineLimit({ orientation, state: m.state });
  const line = (/** @type {string} */ key, /** @type {string} */ color, /** @type {boolean} */ isOn) => fadeIn(
    div().id(`${id}-${key}`).absolute().top(0).left(0).size_full().rounded(radius).border(1).border_color(color),
    { isIn: isOn, motion: ui.motion },
  );
  return trackHover(div().id(id).relative().flex_1().flex_basis(0).min_w(0).min_h(0)
    .when(orientation === "strip", (el) => el.h_full())
    .when(orientation === "column", (el) => el.w_full())
    .rounded(radius).bg(c.island).overflow_hidden().cursor_pointer()
    .child(line("line", c.islandBorder, true))
    .child(line("hover", c.border, isHover && stateLine === null))
    .when(stateLine !== null, (el) => el.child(line("state", stateLine ?? "", true)))
    .child(v_flex().relative().size_full().min_w(0)
      .py(orientation === "strip" ? tokens.space.s3 : tokens.space.s4)
      .px(orientation === "strip" ? tokens.space.s6 : tokens.space.s5)
      .child(h_flex().flex_none().min_w(0).items_center().gap(tokens.space.s3)
        .child(glyph({ id: `${id}-glyph`, state: m.state, tokens, motion: ui.motion, isLabelled: true }))
        .child(div().flex_shrink(1).min_w(0).truncate().text_size(tokens.type.sm).font_weight(600).text_color(c.text).child(m.label))
        .child(div().flex_1().min_w(tokens.space.s3))
        .child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(getWaitText({ since: m.since, now: world.now }))))
      .child(noteLine({ ui, m, world }))
      .when(n > 0, (el) => el.child(linesBlock({ view, ui, id, lines: readLines({ view, m, n }), orientation })))
      .when(readAsk({ view, m }) !== null, (el) => el.child(answerRow({ ui, m, task }))))
    // A hovered owner in the right island (desk.css .tile.hl: the lavender line plus a 1px ring).
    .child(ringLayer({ id: `${id}-hl`, ui, isOn: isHl, radius }))
    .tooltip(`Show ${m.label} on the stage`)
    .on_click((_e, cx) => {
      focusMember({ id: m.id });
      cx.notify();
    }), { ui, id });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  if (props()?.empty) {
    return v_flex().id("tiles-empty").size_full().bg(c.chrome).items_center().pt(EMPTY_TOP)
      .child(emptyState({ ui, title: "No tabs open", text: "Pick an agent or a terminal in the sidebar, or start new work with ⌘⇧N. A tab holds one team: its lead, its children, their terminals." }));
  }
  const world = readWorld();
  const team = readTileTeam({ world });
  view.tileMembers = team?.members ?? [];
  // A member new on a tile is read at once, not at the next 2s round.
  if (view.asyncCx && !checking() && !isDemo() && view.tileMembers.some((m) => !(m.id in (view.tailStates ?? {})))) {
    view.asyncCx.timer.after(0, (cx) => void readTails({ view, cx, members: view.tileMembers }));
  }
  const orientation = getTileOrientation({ isRightOpen: isRightOpen(readStore("right")) });
  const members = team?.members ?? [];
  const hl = readStore("hl");
  const shown = team ? readTask({ root: getMember({ world, id: team.root }) }) : { status: "none" };
  /** @type {TileTask} */
  const task = shown.status === "ready"
    ? { docName: shown.name, decisions: readTaskDoc(shown.doc)?.decisions ?? [] }
    : { docName: null, decisions: [] };
  const tiles = members.map((m) => tile({ view, ui, m, world, orientation, isHl: m.id === hl, task }));
  // Linked: the guide band takes the place of the 8px gap (8 + 12px, model/deskLayout.js).
  const band = team?.isLinked && members.length > 0
    ? guideBand({ ui, count: members.length, orientation, hlIndex: members.findIndex((m) => m.id === hl) })
    : null;
  if (orientation === "strip") {
    return v_flex().id("tiles").size_full().bg(c.chrome).when(band === null, (el) => el.pt(tokens.size.gap))
      .when(band !== null, (el) => el.child(band))
      .child(div().id("tiles-strip").flex().flex_row().flex_1().min_h(0).w_full().gap(tokens.size.gap).children(tiles));
  }
  return h_flex().id("tiles").size_full().bg(c.chrome).when(band === null, (el) => el.pl(tokens.size.gap))
    .when(band !== null, (el) => el.child(band))
    .child(div().id("tiles-column").flex().flex_col().flex_1().min_w(0).h_full().gap(tokens.size.gap).children(tiles));
};

// Live tiles read their members' screens now and every 2s (io/tails.js).
/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  view.tails = {};
  view.tailStates = {};
  view.tileMembers = [];
  if (checking() || props()?.empty) return;
  cx.spawn(async (cx) => {
    for (;;) {
      await readTails({ view, cx, members: view.tileMembers });
      await cx.sleep(TAIL_READ_MS);
    }
  });
};
