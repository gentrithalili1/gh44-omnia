// The sidebar (272px, chrome): search, New work, then the agents. Slice 1.2 draws Agents · By space
// (desk.js sectionAgents, agentRow, teamBlock, groupHead): one group per space with its tile,
// count and urgent state; teams as a lead row with its numbered children on tree lines; a wait time
// and, for needs you, a second line with the reason tag and the agent's words. A click puts the
// agent on the stage. Slice 2.1 adds Spaces, Terminals and Recently closed; 2.x the rest.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { icon } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { field, kbd, row, iconButton, hoverLayer, trackHover, isHovered, chevron, spaceTile, badge, tag } from "../ui/kit.js";
import { getSpaceColors } from "../model/tokens.js";
import { getChildren } from "../model/team.js";
import { getSpaceRoots, getLooseRoots, getCountsLine } from "../model/world.js";
import { getUrgentState } from "../model/urgent.js";
import { isAttention, getWaitText, STATE_WORDS } from "../model/states.js";
import { getActiveTab } from "../model/tabs.js";
import { readWorld } from "../io/live.js";
import { readStore, writeStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */
/** @typedef {{ ui: Ui, world: DeskWorld, fold: Record<string, boolean>, current: string | null, deskRoot: string | null }} TreeContext */

// desk.css: rows start their glyph 20px in (children 40px), the tree line runs at 26px with an
// 8px tick, a group's body is indented 18px, the twisty sits 2px in and 6px down.
const ROW_PAD = { top: 4, lead: 20, child: 40 };
const TREE_LINE = { x: 26, top: 28, bottom: 14, tickY: 14, tickW: 8 };
const TWISTY = { x: 2, y: 6, size: 16 };
const LOOSE_GROUP = "elsewhere";

const FOLD_AGENTS = "sec:agents";
/** @param {string} space */
const spaceFoldKey = (space) => `as:${space}`;
/** @param {string} id */
const leadFoldKey = (id) => `ld:${id}`;

/** @param {{ fold: Record<string, boolean>, key: string }} params */
const toggleFold = ({ fold, key }) => writeStore({ name: "fold", value: { ...fold, [key]: !fold[key] } });

// The row's tooltip (desk.js agentRow title): label · state · reason: words.
/** @param {DeskMember} m */
const rowTitle = (m) => {
  const words = [m.label, STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (m.state)] ?? m.state];
  const reason = m.reason && isAttention(m.state) ? `${m.reason}: ` : "";
  if (m.msg || reason) words.push(`${reason}${m.msg ?? ""}`);
  return words.join(" · ");
};

/** @param {{ ui: Ui, m: DeskMember, now: number }} params */
const sinceText = ({ ui, m, now }) => div().flex_none().font_family(ui.mono).text_size(ui.tokens.type.xs)
  .text_color(m.state === "needs" ? ui.c.needsText : ui.c.blockedText).child(getWaitText({ since: m.since, now }));

// The twisty that folds a lead's team, over the row's left edge (desk.css .disc).
/** @param {{ ctx: TreeContext, m: DeskMember }} params */
const twisty = ({ ctx, m }) => {
  const { ui, fold } = ctx;
  const id = `disc-${m.id}`;
  const isOpen = !fold[leadFoldKey(m.id)];
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).absolute().left(TWISTY.x).top(TWISTY.y).size(TWISTY.size).rounded(ui.tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: ui.c.selected, radius: ui.tokens.radius.sm }))
    .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
      .child(chevron({ id: `${id}-chev`, ui, isOpen, color: isHover ? ui.c.text : ui.c.textSubtle })))
    .tooltip(`Fold ${m.name}'s team`)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      toggleFold({ fold, key: leadFoldKey(m.id) });
    }), { ui, id });
};

// One agent row (desk.js agentRow): glyph, `n · name`, the wait time where something waits, and
// for needs you a second line with the reason tag and the agent's words.
/** @param {{ ctx: TreeContext, m: DeskMember, isChild?: boolean, hasTwisty?: boolean }} params */
const agentRow = ({ ctx, m, isChild = false, hasTwisty = false }) => {
  const { ui, world } = ctx;
  const { tokens, c } = ui;
  const id = `row-${m.id}`;
  const isCurrent = ctx.current === m.id;
  const isOnDesk = ctx.deskRoot === m.root;
  const isHover = isHovered({ ui, id });
  const radius = tokens.radius.sm;
  const nameColor = isCurrent || isHover || isOnDesk ? c.text : c.textMuted;
  const hasChildren = getChildren({ members: world.members, id: m.id }).length > 0;
  const head = h_flex().w_full().min_w(0).items_center().gap(tokens.space.s4)
    .child(glyph({ id: `${id}-glyph`, state: m.state, tokens, motion: ui.motion }))
    .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.base).font_weight(hasChildren ? 600 : 400).text_color(nameColor).child(m.label))
    .when(isAttention(m.state) && m.since !== null, (el) => el.child(sinceText({ ui, m, now: world.now })));
  const sub = m.state === "needs"
    ? h_flex().w_full().min_w(0).mt(tokens.space.s1).pl(tokens.size.glyph + tokens.space.s4).items_center().gap(tokens.space.s3)
      .when(Boolean(m.reason), (el) => el.child(tag({ ui, label: m.reason ?? "", tone: "needs" })))
      .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.xs).text_color(c.textSubtle).child(m.msg ?? ""))
    : null;
  const el = div().id(id).relative().w_full().min_h(tokens.size.rowH).flex_none().rounded(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-cur`, ui, isOn: isCurrent, color: c.selected, radius }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover && !isCurrent, color: c.hover, radius }))
    .child(v_flex().relative().w_full().min_h(tokens.size.rowH).justify_center().py(ROW_PAD.top).pl(isChild ? ROW_PAD.child : ROW_PAD.lead).pr(tokens.space.s3).child(head)
      .when(sub !== null, (b) => b.child(sub)))
    .when(hasTwisty, (b) => b.child(twisty({ ctx, m })))
    .tooltip(rowTitle(m))
    .on_click((_e, cx) => {
      putOnStage({ id: m.id });
      cx.notify();
    });
  return trackHover(el, { ui, id });
};

// A lead and its numbered children on tree lines (desk.js teamBlock); a lone agent is one row.
/** @param {{ ctx: TreeContext, root: DeskMember }} params */
const teamBlock = ({ ctx, root }) => {
  const { ui, world, fold } = ctx;
  const kids = /** @type {DeskMember[]} */ (getChildren({ members: world.members, id: root.id }));
  if (kids.length === 0) return agentRow({ ctx, m: root });
  const isOpen = !fold[leadFoldKey(root.id)];
  const line = ui.c.treeLine;
  return v_flex().id(`team-${root.id}`).relative().w_full()
    .child(agentRow({ ctx, m: root, hasTwisty: true }))
    .when(isOpen, (el) => el
      .child(div().absolute().left(TREE_LINE.x).top(TREE_LINE.top).bottom(TREE_LINE.bottom).w(1).bg(line))
      .children(kids.map((k) => div().relative().w_full()
        .child(agentRow({ ctx, m: k, isChild: true }))
        .child(div().absolute().left(TREE_LINE.x).top(TREE_LINE.tickY).w(TREE_LINE.tickW).h(1).bg(line)))));
};

// A group header (desk.js groupHead): chevron, the space's tile, its name and count, the urgent state.
/** @param {{ ctx: TreeContext, key: string, name: string, count: number, lead: any, urgent: string | null, tooltip: string }} params */
const groupHead = ({ ctx, key, name, count, lead, urgent, tooltip }) => {
  const { ui, fold } = ctx;
  const { tokens, c } = ui;
  const id = `grp-${key}`;
  return row({
    id, ui, indent: tokens.space.s2, gap: tokens.space.s3, tooltip,
    onClick: (cx) => {
      toggleFold({ fold, key });
      cx.notify();
    },
    children: [
      chevron({ id: `${id}-chev`, ui, isOpen: !fold[key] }),
      lead,
      div().min_w(0).truncate().text_size(tokens.type.base).text_color(c.text).child(name),
      badge({ ui, n: count }),
      div().flex_1(),
      urgent ? glyph({ id: `${id}-urgent`, state: urgent, tokens, motion: ui.motion, isLabelled: true }) : div(),
    ],
  });
};

/** @param {{ ctx: TreeContext, key: string, head: any, body: any[] }} params */
const group = ({ ctx, key, head, body }) => v_flex().id(`group-${key}`).w_full().mb(ctx.ui.tokens.space.s1)
  .child(head)
  .when(!ctx.fold[key], (el) => el.child(v_flex().w_full().pl(ctx.ui.tokens.size.indent).children(body)));

// Agents · By space (desk.js sectionAgents, the "spaces" lens).
/** @param {{ ctx: TreeContext }} params */
const bySpace = ({ ctx }) => {
  const { ui, world } = ctx;
  const groups = world.spaces.map((sp) => {
    const roots = getSpaceRoots({ world, space: sp.id });
    if (roots.length === 0) return null;
    const all = world.members.filter((m) => m.space === sp.id);
    const key = spaceFoldKey(sp.id);
    const colors = getSpaceColors({ hue: sp.hue, appearance: ui.tokens.appearance });
    const head = groupHead({
      ctx, key, name: sp.name, count: all.length,
      lead: spaceTile({ ui, color: colors.color, subtle: colors.subtle }),
      urgent: getUrgentState({ members: all, isOpen: !ctx.fold[key] }),
      tooltip: [`${sp.name}${sp.machine === "local" ? "" : ` on ${sp.machine}`}`, getCountsLine({ members: all })].filter(Boolean).join(" · "),
    });
    return group({ ctx, key, head, body: roots.map((root) => teamBlock({ ctx, root })) });
  }).filter((g) => g !== null);
  const loose = getLooseRoots({ world });
  if (loose.length > 0) {
    const all = world.members.filter((m) => m.space === null);
    const key = spaceFoldKey(LOOSE_GROUP);
    groups.push(group({
      ctx, key, body: loose.map((root) => teamBlock({ ctx, root })),
      head: groupHead({ ctx, key, name: "Other spaces", count: all.length, lead: icon({ name: "server", size: ui.tokens.size.icon, color: ui.c.textSubtle }),
        urgent: getUrgentState({ members: all, isOpen: !ctx.fold[key] }), tooltip: "Agents whose space this window does not show" }),
    }));
  }
  if (groups.length === 0) {
    return [div().pl(ROW_PAD.lead).pr(ui.tokens.space.s4).py(ui.tokens.space.s4).text_size(ui.tokens.type.sm).text_color(ui.c.textSubtle).child("No agents yet.")];
  }
  return groups;
};

// The Agents section head (desk.js secHead): chevron, "Agents", "· By space", the view button.
/** @param {{ ctx: TreeContext }} params */
const agentsHead = ({ ctx }) => {
  const { ui, fold } = ctx;
  const { tokens, c } = ui;
  return h_flex().w_full().items_center().gap(tokens.space.s2)
    .child(div().flex_1().min_w(0).child(row({
      id: "sec-agents", ui, indent: tokens.space.s2, gap: tokens.space.s3,
      onClick: (cx) => {
        toggleFold({ fold, key: FOLD_AGENTS });
        cx.notify();
      },
      children: [
        chevron({ id: "sec-agents-chev", ui, isOpen: !fold[FOLD_AGENTS] }),
        div().text_size(tokens.type.base).font_weight(600).text_color(c.text).child("Agents"),
        div().min_w(0).truncate().text_size(tokens.type.base).text_color(c.textSubtle).child("· By space"),
      ],
    })))
    .child(iconButton({ id: "view-menu", ui, iconName: "lines", size: "sm", tooltip: "View  ⌥1 – ⌥9" }));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const gutter = tokens.size.gutter;
  const world = readWorld();
  const fold = /** @type {Record<string, boolean>} */ (readStore("fold"));
  const tab = getActiveTab({ tabs: readStore("tabs"), active: readStore("active") });
  const isTeam = tab?.kind === "team";
  /** @type {TreeContext} */
  const ctx = { ui, world, fold, current: isTeam ? tab?.focus ?? null : null, deskRoot: isTeam ? tab?.root ?? null : null };
  return v_flex().id("sidebar").size_full().bg(c.chrome).overflow_hidden()
    .child(v_flex().flex_none().px(gutter).pt(tokens.space.s2).gap(tokens.space.s2)
      .child(field({ id: "side-search", ui, children: [
        icon({ name: "search", size: tokens.size.icon, color: c.textSubtle }),
        div().flex_1().min_w(0).text_color(c.textSubtle).child("Search"),
        kbd({ ui, text: "⌘K" }),
      ] }))
      .child(row({ id: "side-new", ui, height: tokens.size.ctlH, indent: tokens.space.s4, gap: tokens.space.s4, children: [
        icon({ name: "plus", size: tokens.size.icon, color: c.action }),
        div().flex_1().text_size(tokens.type.sm).font_weight(500).text_color(c.text).child("New work"),
        kbd({ ui, text: "⌘⇧N" }),
      ] })))
    .child(v_flex().id("tree").flex_1().min_h(0).overflow_y_scroll().px(tokens.space.s4).pt(tokens.space.s2).pb(tokens.space.s6)
      .child(v_flex().w_full().py(tokens.space.s3)
        .child(agentsHead({ ctx }))
        .when(!fold[FOLD_AGENTS], (el) => el.child(v_flex().w_full().pt(tokens.space.s1).children(bySpace({ ctx }))))));
};
