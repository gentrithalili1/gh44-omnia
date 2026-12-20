// The team tiles under or beside the stage (desk.js tile, desk.css .tile and its 900px block): one
// island per other member of the shown team with its glyph, name and wait, the note line (the Lead
// mark, or the reason tag and the note) and its last lines, the working line in sky. A tile that
// waits on you has the needs or blocked line. A click puts that member on the stage. With the
// right island open the tiles run in a 112px strip under the stage, 8px below it; closed, in a
// 272px column beside it, 8px from it (Q28). The conductor sizes the block (model/deskLayout.js).
// props().empty draws the empty desk ("No tabs open", slice 1.3) in its own block.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, checking } from "herdr";
import { tag, trackHover, isHovered } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { fadeIn } from "../ui/motion.js";
import { emptyState } from "./stub.js";
import { getTileMembers, getTileNote, getTileLineLimit, getTailLines, getSessionLines } from "../model/tiles.js";
import { getTileOrientation } from "../model/deskLayout.js";
import { getActiveTab, getStageMember } from "../model/tabs.js";
import { isRightOpen } from "../model/right.js";
import { getWaitText, isAttention } from "../model/states.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { readTabs } from "../io/tabs.js";
import { putOnStage } from "../io/stage.js";
import { readTails, TAIL_READ_MS } from "../io/tails.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */

// The empty desk sits 14vh down (desk.css .empty-wrap), 14% of the comp's 900px window.
const EMPTY_TOP = 126;
// The note line starts under the name: the glyph's 14px plus the header's gap, plus 2 (desk.css 22px).
const NOTE_INDENT = 22;
// Tile lines: mono xs at line-height 1.55 (desk.css .t-lines); a bare number is a multiple of the size.
const LINE_HEIGHT = 1.55;

// The shown team's tiles, in tree order without the stage member. Under `herdr-app check` (no tab)
// the first team with children stands in, so check runs every tile builder.
/** @param {{ world: DeskWorld }} params @returns {{ root: string, members: DeskMember[] } | null} */
const readTileTeam = ({ world }) => {
  const state = readTabs({ world });
  const tab = getActiveTab(state);
  if (tab?.kind === "team" && tab.root) {
    return { root: tab.root, members: getTileMembers({ members: world.members, root: tab.root, focus: getStageMember(state) ?? tab.root }) };
  }
  if (!checking()) return null;
  const lead = world.members.find((m) => world.members.some((x) => x.lead === m.id));
  return lead ? { root: lead.id, members: getTileMembers({ members: world.members, root: lead.id, focus: lead.id }) } : null;
};

// A member's last lines: the comp's session in demo mode, else its screen as last read.
/** @param {{ view: any, m: DeskMember, n: number }} params */
const readLines = ({ view, m, n }) => {
  if (isDemo()) return getSessionLines({ entries: /** @type {any} */ (DEMO_SHARED.sessions)[m.id], n });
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

/** @param {{ ui: Ui, lines: import("../model/tiles.js").TileLine[], orientation: "strip" | "column" }} params */
const linesBlock = ({ ui, lines, orientation }) => {
  const { tokens, c } = ui;
  // Bottom-aligned and clipped at the top (desk.css justify-content: flex-end): the lines hang from
  // the box's bottom edge, so the ones that do not fit go under the note, clipped, not over it.
  return div().relative().flex_1().min_h(0).overflow_hidden().mt(orientation === "strip" ? tokens.space.s2 : tokens.space.s4)
    .child(v_flex().absolute().left(0).right(0).bottom(0)
      .font_family(ui.mono).text_size(tokens.type.xs).line_height(LINE_HEIGHT)
      .children(lines.map((line, i) => div().flex_none().w_full().truncate()
        .text_color(line.isWorking ? c.working : i === lines.length - 1 ? c.textMuted : c.textSubtle)
        .child(line.text || " "))));
};

/** @param {{ view: any, ui: Ui, m: DeskMember, world: DeskWorld, orientation: "strip" | "column" }} params */
const tile = ({ view, ui, m, world, orientation }) => {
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
      .when(n > 0, (el) => el.child(linesBlock({ ui, lines: readLines({ view, m, n }), orientation }))))
    .tooltip(`Show ${m.label} on the stage`)
    .on_click((_e, cx) => {
      putOnStage({ id: m.id });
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
  const tiles = (team?.members ?? []).map((m) => tile({ view, ui, m, world, orientation }));
  if (orientation === "strip") {
    return v_flex().id("tiles").size_full().bg(c.chrome).pt(tokens.size.gap)
      .child(div().id("tiles-strip").flex().flex_row().flex_1().min_h(0).w_full().gap(tokens.size.gap).children(tiles));
  }
  return h_flex().id("tiles").size_full().bg(c.chrome).pl(tokens.size.gap)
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
