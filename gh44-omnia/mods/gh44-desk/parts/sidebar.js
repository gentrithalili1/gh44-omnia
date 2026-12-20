// The sidebar (272px, chrome): search, New work, then the Sections tree of round 3
// (r3-sectioned-view.png; desk.js treeSections): Spaces, Agents · By space or By status (⌥1, ⌥2;
// slice 2.2), Terminals · By space; or, with the head's switch on Merged (slice 2.3, desk.js
// treeMerged), one tree of spaces, each with its teams then its terminals. Rows finished or
// replied since last opened carry the not-seen dot (io/seen.js).
// model/sidebar.js builds the rows; this part draws them at desk.css sizes and handles clicks.
// Ports, worktrees, ↓behind and Recently closed come from io/ports.js, io/git.js and io/closed.js,
// polled from init; demo mode takes them from the comp's world. Search (2.7), the view menu (2.8),
// row menus (2.5) and New work (6.1) arrive later: their controls are drawn, not yet wired.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, shared, checking } from "herdr";
import { icon } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { fadeIn } from "../ui/motion.js";
import { field, kbd, row, iconButton, hoverLayer, trackHover, isHovered, chevron, spaceTile, badge, tag, dot } from "../ui/kit.js";
import { getSpaceColors } from "../model/tokens.js";
import { getSidebarTree, getDeskTerminals, getSpaceTarget, isMerged } from "../model/sidebar.js";
import { getActiveTab } from "../model/tabs.js";
import { getDemoSidebar } from "../model/demo.js";
import { readWorld, readInput, isDemo } from "../io/live.js";
import { readStore, writeStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";
import { showTab } from "../io/tabs.js";
import { showToast } from "../io/toasts.js";
import { readPorts, PORTS_EVERY_MS } from "../io/ports.js";
import { readSpacesGit, GIT_EVERY_MS } from "../io/git.js";
import { readClosed, reopenClosed, CLOSED_EVERY_MS } from "../io/closed.js";
import { readUnseen, syncSeen } from "../io/seen.js";
import { isUnseenDotsOn } from "../io/settings.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/sidebar.js").SidebarRow} SidebarRow */
/** @typedef {{ ports: Record<string, number[]>, git: Record<string, import("../model/sidebar.js").SpaceGit>, closed: import("../model/sidebar.js").ClosedRow[],
 *   closedModel: any, roots: Map<string, number>, records: Map<string, any>, moreHot: string | null }} SideData */
/** @typedef {{ ui: Ui, view: any, data: SideData, fold: Record<string, boolean> }} Ctx */

// desk.css: rows start their glyph 20px in (children 40px), the tree line runs at 26px with an
// 8px tick at 14px, a group's body is indented 18px, the twisty sits 2px in and 6px down, ⋯ sits
// 2px in from the right and 2px down; a group head's state steps 22px left for it.
const ROW_PAD = { y: 4, lead: 20, child: 40 };
const TREE_LINE = { x: 26, tickY: 14, tickW: 8 };
const TWISTY = { x: 2, y: 6, size: 16 };
const MORE = { right: 2, top: 2, stepLeft: 22 };
const PORT_CHIP = { px: 5, py: 1 };
// The empty hint's line height: sm text at 1.5 (desk.css .tree-empty).
const EMPTY_LINE_H = 18;
const MACHINE_KEY = "omnia.machine.names";
const NEW_COMMAND = "gh44-desk.new";
const COPY = {
  viewTip: "View  ⌥1 – ⌥9",
  moreTip: "Actions  ⇧F10",
  termMoreTip: "Actions",
  /** @param {number} n */
  behindTip: (n) => `${n} commits behind its base`,
  /** @param {string} name */
  foldTeam: (name) => `Fold ${name}'s team`,
  /** @param {string} name */
  foldWorktrees: (name) => `Fold the worktrees of ${name}`,
  /** @param {string} name */
  reopening: (name) => `Reopening ${name} with claude --resume in its space.`,
  /** @param {string} name @param {string} reason */
  reopenFailed: (name, reason) => `Could not reopen ${name}: ${reason}`,
};

/** @returns {SideData} */
const emptyData = () => ({ ports: {}, git: {}, closed: [], closedModel: null, roots: new Map(), records: new Map(), moreHot: null });

/** @param {any} view @returns {SideData} */
const dataOf = (view) => {
  view.side ??= emptyData();
  return view.side;
};

// One loop per source: read, keep, redraw on a change, sleep. Demo mode reads nothing (its data is
// the comp's), and check runs no loop.
/** @param {{ view: any, cx: any, every: number, read: (data: SideData) => Promise<Partial<SideData>> }} params */
const poll = ({ view, cx, every, read }) => {
  cx.spawn(async (cx) => {
    for (;;) {
      if (!isDemo()) {
        try {
          const data = dataOf(view);
          const next = await read(data);
          const isSame = Object.entries(next).every(([k, v]) => JSON.stringify(data[/** @type {keyof SideData} */ (k)]) === JSON.stringify(v));
          if (!isSame) {
            Object.assign(data, next);
            cx.notify();
          }
        } catch (error) {
          // hc busy, lsof or git missing, a terminal gone: show what we had, look again next round.
          console.log(`gh44-desk: sidebar poll: ${error}`);
        }
      }
      await cx.sleep(every);
    }
  });
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  dataOf(view);
  if (checking()) return;
  poll({ view, cx, every: PORTS_EVERY_MS, read: async (d) => ({ ports: await readPorts({ terminals: getDeskTerminals(readInput()), roots: d.roots }) }) });
  poll({ view, cx, every: GIT_EVERY_MS, read: async () => {
    const input = readInput();
    return { git: await readSpacesGit({ spaces: input.spaces, panes: input.panes ?? [] }) };
  } });
  poll({ view, cx, every: CLOSED_EVERY_MS, read: async (d) => {
    const { model, rows } = await readClosed({ records: d.records });
    return { closedModel: model, closed: rows };
  } });
};

/** @param {{ fold: Record<string, boolean>, key: string }} params */
const toggleFold = ({ fold, key }) => writeStore({ name: "fold", value: { ...fold, [key]: !fold[key] } });

// The twisty that folds a lead's team or a space's worktrees, over the row's left edge (desk.css .disc).
/** @param {{ ctx: Ctx, id: string, foldKey: string, isOpen: boolean, tooltip: string }} params */
const twisty = ({ ctx, id, foldKey, isOpen, tooltip }) => {
  const { ui, fold } = ctx;
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).absolute().left(TWISTY.x).top(TWISTY.y).size(TWISTY.size).rounded(ui.tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: ui.c.selected, radius: ui.tokens.radius.sm }))
    .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
      .child(chevron({ id: `${id}-chev`, ui, isOpen, color: isHover ? ui.c.text : ui.c.textSubtle })))
    .tooltip(tooltip)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      toggleFold({ fold, key: foldKey });
    }), { ui, id });
};

// ⋯ on a row or group head (A4): fades in while the row is pointed at. Its menu arrives in 2.5.
/** @param {{ ctx: Ctx, id: string, isShown: boolean, tooltip: string }} params */
const moreButton = ({ ctx, id, isShown, tooltip }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  const isHot = data.moreHot === id;
  const radius = tokens.radius.sm;
  return fadeIn(div().id(id).absolute().right(MORE.right).top(MORE.top).size(tokens.size.ctlHSm).rounded(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHot, color: c.selected, radius }))
    .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
      .child(icon({ name: "more", size: tokens.size.icon, color: isHot ? c.text : c.textSubtle })))
    .tooltip(tooltip)
    .on_hover((isOn, cx) => {
      const next = isOn ? id : data.moreHot === id ? null : data.moreHot;
      if (next === data.moreHot) return;
      data.moreHot = next;
      cx.notify();
    })
    .on_click((_e, cx) => cx.stop_propagation()), { isIn: isShown || isHot, motion: ui.motion });
};

// The tree line of a child row: the vertical through it (to its middle when last) and its tick.
/** @param {{ ui: Ui, isLast: boolean }} params */
const treeLines = ({ ui, isLast }) => [
  div().absolute().left(TREE_LINE.x).top(0).w(1).bg(ui.c.treeLine).when(isLast, (el) => el.h(TREE_LINE.tickY)).when(!isLast, (el) => el.bottom(0)),
  div().absolute().left(TREE_LINE.x).top(TREE_LINE.tickY).w(TREE_LINE.tickW).h(1).bg(ui.c.treeLine),
];

// The row box every item shares (desk.css .row): state layers under a 14px lead cell, the name and
// a right tail; an optional second line; the twisty, tree lines and ⋯ over it.
/**
 * @param {{ ctx: Ctx, id: string, depth: number, isChild?: boolean, isLastChild?: boolean, lead: any, name: any, tail?: any[], sub?: any,
 *   isCurrent?: boolean, twistyEl?: any, menuTip?: string | null, tooltip?: string | null, onClick?: ((cx: any) => void) | null }} params
 */
const itemRow = ({ ctx, id, depth, isChild = false, isLastChild = false, lead, name, tail = [], sub = null, isCurrent = false, twistyEl = null, menuTip = null, tooltip = null, onClick = null }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  const radius = tokens.radius.sm;
  const moreId = `${id}-more`;
  const isHot = isHovered({ ui, id }) || data.moreHot === moreId;
  const hasMore = menuTip !== null;
  const box = div().id(id).relative().w_full().min_h(tokens.size.rowH).flex_none().rounded(radius)
    .when(onClick !== null, (el) => el.cursor_pointer().on_click((_e, cx) => onClick?.(cx)))
    .child(hoverLayer({ id: `${id}-cur`, ui, isOn: isCurrent, color: c.selected, radius }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHot && !isCurrent, color: c.hover, radius }))
    .child(v_flex().relative().w_full().min_h(tokens.size.rowH).justify_center().py(ROW_PAD.y).pl(isChild ? ROW_PAD.child : ROW_PAD.lead).pr(tokens.space.s3)
      .child(h_flex().w_full().min_w(0).items_center().gap(tokens.space.s4)
        .child(div().flex_none().size(tokens.size.glyph).flex().items_center().justify_center().child(lead))
        .child(h_flex().flex_1().min_w(0).items_center().child(name))
        .when(tail.length > 0, (el) => el.child(h_flex().flex_none().items_center().gap(tokens.space.s3).opacity(hasMore && isHot ? 0 : 1).children(tail))))
      .when(sub !== null, (el) => el.child(sub)));
  const tracked = trackHover(tooltip ? box.tooltip(tooltip) : box, { ui, id });
  return div().id(`${id}-rw`).relative().w_full().flex_none().ml(depth * tokens.size.indent).pr(depth * tokens.size.indent)
    .when(isChild, (el) => el.children(treeLines({ ui, isLast: isLastChild })))
    .child(tracked)
    .when(twistyEl !== null, (el) => el.child(twistyEl))
    .when(hasMore, (el) => el.child(moreButton({ ctx, id: moreId, isShown: isHot, tooltip: menuTip ?? "" })));
};

// A group header (desk.css .grp-h): chevron, a lead (tile, icon), the name, extras, the count, a tail
// on the right. Pointing at one with ⋯ steps the tail left (round 3).
/**
 * @param {{ ctx: Ctx, id: string, foldKey: string, isOpen: boolean, lead?: any, name: string, after?: any, count?: number | null, tail?: any,
 *   tone?: "text" | "muted" | "needs" | "blocked", textSize?: number, menuKey?: string | null, tooltip?: string | null, mt?: number }} params
 */
const groupHead = ({ ctx, id, foldKey, isOpen, lead = null, name, after = null, count = null, tail = null, tone = "text", textSize, menuKey = null, tooltip = null, mt = 0 }) => {
  const { ui, data, fold } = ctx;
  const { tokens, c } = ui;
  const moreId = `${id}-more`;
  const isHot = isHovered({ ui, id }) || data.moreHot === moreId;
  const color = { text: c.text, muted: c.textMuted, needs: c.needsText, blocked: c.blockedText }[tone];
  const head = row({
    id, ui, indent: tokens.space.s2, gap: tokens.space.s3, tooltip,
    onClick: () => toggleFold({ fold, key: foldKey }),
    children: [
      chevron({ id: `${id}-chev`, ui, isOpen }),
      ...(lead ? [lead] : []),
      div().min_w(0).truncate().text_size(textSize ?? tokens.type.base).text_color(color).child(name),
      ...(after ? [after] : []),
      ...(count !== null ? [badge({ ui, n: count })] : []),
      div().flex_1(),
      h_flex().flex_none().items_center().gap(tokens.space.s3).mr(menuKey && isHot ? MORE.stepLeft : 0).children(tail ? [tail] : []),
    ],
  });
  return div().id(`${id}-gh`).relative().w_full().flex_none().mt(mt)
    .child(head)
    .when(menuKey !== null, (el) => el.child(moreButton({ ctx, id: moreId, isShown: isHot, tooltip: COPY.termMoreTip })));
};

/** @param {{ ui: Ui, state: string | null, id: string }} params */
const urgentGlyph = ({ ui, state, id }) => (state ? glyph({ id, state, tokens: ui.tokens, motion: ui.motion, isLabelled: true }) : null);

/** @param {{ ui: Ui, hue: string | null }} params */
const tileOf = ({ ui, hue }) => {
  if (!hue) return icon({ name: "server", size: ui.tokens.size.icon, color: ui.c.textSubtle });
  const colors = getSpaceColors({ hue, appearance: ui.tokens.appearance });
  return spaceTile({ ui, color: colors.color, subtle: colors.subtle });
};

/** @param {{ ui: Ui, text: string, color: string }} params */
const mono = ({ ui, text, color }) => div().flex_none().font_family(ui.mono).text_size(ui.tokens.type.xs).text_color(color).whitespace_nowrap().child(text);

// A space row click or a worktree row click (desk.js openSpace).
/** @param {{ space: string }} params */
const openSpace = ({ space }) => {
  const world = readWorld();
  const target = getSpaceTarget({ world, tabs: readStore("tabs"), space });
  switch (target.kind) {
    case "tab":
      showTab({ id: target.id });
      return;
    case "agent":
      putOnStage({ id: target.id });
      return;
    case "new":
      writeStore({ name: "nw", value: { ...readStore("nw"), space: target.space } });
      try {
        run(NEW_COMMAND);
      } catch (error) {
        console.log(`gh44-desk: New work in ${target.space}: ${error}`);
      }
      return;
    default:
      throw new Error(`unknown space target ${JSON.stringify(target)}`);
  }
};

// A closed row: the toast at once; live, the reopen runs and its row leaves when the session is live again.
/** @param {{ ctx: Ctx, id: string, name: string, cx: any }} params */
const reopen = ({ ctx, id, name, cx }) => {
  showToast({ text: COPY.reopening(name) });
  if (isDemo() || !ctx.data.closedModel) return;
  const model = ctx.data.closedModel;
  cx.spawn(async (cx) => {
    const outcome = await reopenClosed({ model, address: id });
    switch (outcome.status) {
      case "done":
      case "gone":
        break;
      case "failed":
        showToast({ text: COPY.reopenFailed(outcome.name, outcome.reason) });
        break;
      default:
        throw new Error(`unknown reopen outcome ${JSON.stringify(outcome)}`);
    }
    cx.notify();
  });
};

/** @param {{ ctx: Ctx, r: SidebarRow }} params */
const drawRow = ({ ctx, r }) => {
  const { ui } = ctx;
  const { tokens, c } = ui;
  switch (r.kind) {
    case "section":
      return null; // sections are drawn as wrappers (drawTree)
    case "machine":
      return groupHead({
        ctx, id: r.key, foldKey: r.foldKey, isOpen: r.isOpen, name: r.name, tone: "muted", textSize: tokens.type.sm,
        lead: icon({ name: r.icon, size: tokens.size.icon, color: c.textSubtle }),
        after: r.sub ? mono({ ui, text: r.sub, color: c.textSubtle }) : null,
        tail: r.isOnline ? dot({ color: c.done, size: tokens.size.dotBadge }).id(`${r.key}-online`).tooltip("Connected") : null,
      });
    case "space":
      return itemRow({
        ctx, id: r.key, depth: r.depth, isCurrent: r.isCurrent, tooltip: r.tooltip, menuTip: COPY.termMoreTip,
        lead: tileOf({ ui, hue: r.hue }),
        name: h_flex().min_w(0).items_center().gap(tokens.space.s3)
          .child(div().min_w(0).truncate().text_size(tokens.type.base).text_color(c.text).child(r.name))
          .child(badge({ ui, n: r.count })),
        tail: [
          ...(r.behind > 0 ? [mono({ ui, text: `↓${r.behind}`, color: c.textSubtle }).id(`${r.key}-behind`).tooltip(COPY.behindTip(r.behind))] : []),
          ...(r.urgent ? [urgentGlyph({ ui, state: r.urgent, id: `${r.key}-urgent` })] : []),
        ],
        twistyEl: r.hasTwisty && r.foldKey ? twisty({ ctx, id: `${r.key}-disc`, foldKey: r.foldKey, isOpen: r.isOpen, tooltip: COPY.foldWorktrees(r.name) }) : null,
        onClick: () => openSpace({ space: r.space }),
      });
    case "worktree":
      return itemRow({
        ctx, id: r.key, depth: r.depth, isChild: true, isLastChild: r.isLastChild, tooltip: r.tooltip,
        lead: icon({ name: "branch", size: tokens.size.icon, color: c.textSubtle }),
        name: div().min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).text_color(r.isCurrent ? c.text : c.textMuted).child(r.branch),
        onClick: () => openSpace({ space: r.space }),
      });
    case "group":
      return groupHead({
        ctx, id: r.key, foldKey: r.foldKey, isOpen: r.isOpen, name: r.name, count: r.count, tooltip: r.tooltip, menuKey: r.menuKey,
        lead: tileOf({ ui, hue: r.hue }),
        tail: urgentGlyph({ ui, state: r.urgent, id: `${r.key}-urgent` }),
      });
    case "stateGroup":
      // desk.css .state-h: muted, Needs you and Blocked in their state's text color.
      return groupHead({
        ctx, id: r.key, foldKey: r.foldKey, isOpen: r.isOpen, name: r.name, count: r.count, tone: r.tone ?? "muted", menuKey: r.menuKey,
        mt: r.isClosed ? tokens.space.s3 : 0,
      });
    case "agent": {
      const isBright = r.isCurrent || r.isOnDesk;
      const name = h_flex().min_w(0).items_center()
        .child(div().min_w(0).truncate().text_size(tokens.type.base).font_weight(r.isLead ? 600 : 400)
          .text_color(isBright || isHovered({ ui, id: r.key }) ? c.text : c.textMuted).child(r.label))
        .when(r.isUnseen && isUnseenDotsOn(), (el) => el.child(div().flex_none().ml(tokens.space.s3).size(tokens.size.dotBadge).rounded(tokens.size.dotBadge / 2).bg(c.action)));
      const sub = r.sub
        ? h_flex().w_full().min_w(0).mt(tokens.space.s1).pl(tokens.size.glyph + tokens.space.s4).items_center().gap(tokens.space.s3)
          .when(Boolean(r.sub.reason), (el) => el.child(tag({ ui, label: r.sub?.reason ?? "", tone: "needs" })))
          .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.xs).text_color(r.isCurrent ? c.onActive : c.textSubtle).child(r.sub.msg))
        : null;
      return itemRow({
        ctx, id: r.key, depth: r.depth, isChild: r.isChild, isLastChild: r.isLastChild, isCurrent: r.isCurrent, tooltip: r.tooltip, menuTip: COPY.moreTip,
        lead: glyph({ id: `${r.key}-glyph`, state: r.state, tokens, motion: ui.motion, role: r.isLead ? "lead" : "agent" }),
        name, sub,
        tail: [
          ...(r.since ? [mono({ ui, text: r.since, color: r.sinceTone === "blocked" ? c.blockedText : c.needsText })] : []),
          ...(r.chip ? [tag({ ui, label: r.chip })] : []),
        ],
        twistyEl: r.hasTwisty && r.foldKey ? twisty({ ctx, id: `${r.key}-disc`, foldKey: r.foldKey, isOpen: r.isOpen, tooltip: COPY.foldTeam(r.label) }) : null,
        onClick: () => putOnStage({ id: r.id }),
      });
    }
    case "terminal":
      return itemRow({
        ctx, id: r.key, depth: r.depth, isCurrent: r.isCurrent, tooltip: r.cmd || null, menuTip: COPY.termMoreTip,
        lead: icon({ name: "terminal", size: tokens.size.icon, color: c.textSubtle }),
        name: div().min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).text_color(r.isCurrent || isHovered({ ui, id: r.key }) ? c.text : c.textMuted).child(r.name),
        tail: r.ports.map((port) => div().flex_none().px(PORT_CHIP.px).py(PORT_CHIP.py).rounded(tokens.radius.sm).bg(c.surface)
          .font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textMuted).child(`:${port}`)),
        // Opening a shell tab arrives with slice 3.6.
        onClick: null,
      });
    case "closed": {
      const isHot = isHovered({ ui, id: r.key });
      const color = isHot ? c.text : c.textSubtle;
      return div().id(`${r.key}-rw`).w_full().flex_none().ml(r.depth * tokens.size.indent).pr(r.depth * tokens.size.indent)
        .child(row({
          id: r.key, ui, indent: ROW_PAD.lead, gap: tokens.space.s4, tooltip: r.tooltip,
          onClick: (cx) => reopen({ ctx, id: r.id, name: r.name, cx }),
          children: [
            icon({ name: "restore", size: tokens.size.icon, color }),
            div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(color).child(r.name),
            mono({ ui, text: r.ago, color }),
          ],
        }));
    }
    case "empty":
      return div().w_full().ml(r.depth * tokens.size.indent).pl(ROW_PAD.lead).pr(tokens.space.s4).py(tokens.space.s4).text_size(tokens.type.sm).line_height(EMPTY_LINE_H)
        .text_color(c.textSubtle).child(r.text.replaceAll("`", ""));
    default:
      throw new Error(`unknown sidebar row ${JSON.stringify(r)}`);
  }
};

// A section head (desk.css .sec-h): chevron, the title, "· By space", the view menu on Agents.
/** @param {{ ctx: Ctx, r: import("../model/sidebar.js").SectionRow }} params */
const sectionHead = ({ ctx, r }) => {
  const { ui, fold } = ctx;
  const { tokens, c } = ui;
  return h_flex().w_full().items_center().gap(tokens.space.s2)
    .child(div().flex_1().min_w(0).child(row({
      id: r.key, ui, indent: tokens.space.s2, gap: tokens.space.s3,
      onClick: () => toggleFold({ fold, key: r.foldKey }),
      children: [
        chevron({ id: `${r.key}-chev`, ui, isOpen: r.isOpen }),
        div().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(r.title),
        ...(r.sub ? [div().min_w(0).truncate().text_size(tokens.type.base).text_color(c.textSubtle).child(`· ${r.sub}`)] : []),
      ],
    })))
    .when(r.hasViewMenu, (el) => el.child(iconButton({ id: "view-menu", ui, iconName: "lines", size: "sm", tooltip: COPY.viewTip })));
};

// A run of rows: a group's rows end with 2px before the next group (desk.css .grp margin-bottom).
/** @param {{ ctx: Ctx, body: SidebarRow[] }} params */
const drawRows = ({ ctx, body }) => body.map((r, i) => {
  const drawn = drawRow({ ctx, r });
  const isGroupEnd = i > 0 && (r.kind === "group" || r.kind === "machine");
  return isGroupEnd ? div().w_full().pt(ctx.ui.tokens.space.s1).child(drawn) : drawn;
});

// Rows into sections: each section a block with its head, its body under it, a hairline between.
// Merged has no section rows: its groups stand in the tree as they are.
/** @param {{ ctx: Ctx, rows: SidebarRow[] }} params */
const drawTree = ({ ctx, rows }) => {
  const { tokens, c } = ctx.ui;
  if (rows[0]?.kind !== "section") return drawRows({ ctx, body: rows });
  /** @type {{ head: import("../model/sidebar.js").SectionRow, body: SidebarRow[] }[]} */
  const sections = [];
  for (const r of rows) {
    if (r.kind === "section") sections.push({ head: r, body: [] });
    else sections.at(-1)?.body.push(r);
  }
  return sections.map(({ head, body }) => v_flex().id(`${head.key}-sec`).w_full().py(tokens.space.s3)
    .when(!head.isFirst, (el) => el.border_t(1).border_color(c.hairline))
    .child(sectionHead({ ctx, r: head }))
    .when(body.length > 0, (el) => el.child(v_flex().w_full().pt(tokens.space.s1).children(drawRows({ ctx, body })))));
};

// The sidebar's extras: polled ones live, the comp's in demo mode.
/** @param {SideData} data */
const readExtras = (data) => (isDemo() ? getDemoSidebar() : { ports: data.ports, git: data.git, closed: data.closed });

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const gutter = tokens.size.gutter;
  const data = dataOf(view);
  const input = readInput();
  const world = readWorld();
  const fold = /** @type {Record<string, boolean>} */ (readStore("fold"));
  const extras = readExtras(data);
  syncSeen({ view });
  const side = String(readStore("side"));
  const rows = getSidebarTree({
    side, world, terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git, fold,
    tab: getActiveTab({ tabs: readStore("tabs"), active: readStore("active") }), unseen: readUnseen(),
    machineNames: isDemo() ? null : shared(MACHINE_KEY), lens: String(readStore("lens")),
  });
  /** @type {Ctx} */
  const ctx = { ui, view, data, fold };
  return v_flex().id("sidebar").size_full().bg(c.chrome).overflow_hidden()
    .child(v_flex().flex_none().px(gutter).pt(tokens.space.s2).gap(tokens.space.s2)
      .child(field({ id: "side-search", ui, children: [
        icon({ name: "search", size: tokens.size.icon, color: c.textSubtle }),
        div().flex_1().min_w(0).text_color(c.textSubtle).child("Search"),
        kbd({ ui, text: "⌘K" }),
        iconButton({ id: "side-filter", ui, iconName: "filter", size: "sm", tooltip: "Filter  is:needs  space:theme  lead:\"…\"  on:mini" }),
      ] }))
      .child(row({ id: "side-new", ui, height: tokens.size.ctlH, indent: tokens.space.s4, gap: tokens.space.s4, children: [
        icon({ name: "plus", size: tokens.size.icon, color: c.action }),
        div().flex_1().text_size(tokens.type.sm).font_weight(500).text_color(c.text).child("New work"),
        kbd({ ui, text: "⌘⇧N" }),
      ] })))
    // desk.css: Merged has no section heads, so its tree starts 12px down (.side:not(.sections) .tree).
    .child(v_flex().id("tree").flex_1().min_h(0).overflow_y_scroll().px(tokens.space.s4).pt(isMerged(side) ? tokens.space.s5 : tokens.space.s2).pb(tokens.space.s6)
      .children(drawTree({ ctx, rows })));
};
