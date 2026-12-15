// Dragging an agent onto a lead, a group header or a custom view's section, or between two rows of
// its group in By space / By lead / By machine (a lead's agent only among its lead's agents); and
// dragging a space group's or a section's header to reorder it (groupDrag.js): the drop targets,
// the ghosts and the edge scroll (drag.js). What a drop does, while hovering and on release, is
// drop.js getDrop's one answer. Mixed into the Agents view (main.js).

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run } from "herdr";
import { listSpaces, listAgents } from "./live.js";
import { moveSection } from "./views.js";
import { getDrop } from "./drop.js";
import { getEdgeDirection, getScrollStep, DRAG_THRESHOLD, EXPAND_MS } from "./drag.js";
import { agentViews, saveAgentViews } from "./viewStore.js";
import { getCrewState } from "./crew.js";
import { icon, zoom, readModel, groupSpaces } from "./common.js";

/** @typedef {import("./common.js").DropSection} DropSection */
/** @typedef {import("./drop.js").DragGroup} DragGroup */
/** @typedef {import("./drop.js").LockLead} LockLead */
/** @typedef {import("./drop.js").DragSource} DragSource */
/** @typedef {import("./drop.js").DropTarget} DropTarget */
/** @typedef {import("./drop.js").DropMove} DropMove */
// The target under a drag (key: the element's), what a drop there does (drop.js getDrop), and the
// row edge a slot's line shows on.
/** @typedef {{ key: string, target: DropTarget, drop: import("./drop.js").AgentDrop, line: { address: string, edge: "top" | "bottom" } | null }} DropAt */

// The drag's ghost width.
const GHOST_WIDTH = 230;
// A lead's row, for one of its siblings: a drag over its top this many px drops before it, the rest
// moves under it (so a lead first in its group still has a slot above it).
const LEAD_TOP_EDGE = 8;

// The accent line on a slot row's top or bottom edge: where the drop lands.
/** @param {any} t @param {"top" | "bottom"} edge */
const slotLine = (t, edge) => div().absolute().left(8).right(8).h(2).rounded(1).bg(t.accent)
  .when(edge === "top", (x) => x.top(-1))
  .when(edge === "bottom", (x) => x.bottom(-1));

// The accent ring over a target a drop moves into, so its hover colour doesn't hide it and nothing shifts.
/** @param {any} t @param {{ top: number, bottom: number, x: number }} inset */
const dropRing = (t, inset) => div().absolute().top(inset.top).bottom(inset.bottom).left(inset.x).right(inset.x).rounded(7)
  .border(1).border_color(t.accent).bg(`${t.accent}1A`);

export class DragDropMethods {
  // ── Drag an agent onto a lead, a header, a section or between rows; a header onto a header ──

  // A row's press: it becomes a drag once the pointer moves past DRAG_THRESHOLD; less stays a click.
  // lead: the lead it stays under while dragged (null: it can go anywhere in its space).
  /** @param {string} address @param {LockLead | null} [lead] */
  dragSource(address, lead = null) {
    return (/** @type {any} */ e) => {
      this.press = { address, lead, x: e.position.x, y: e.position.y };
      this.isJustDragged = false;
    };
  }

  // A header's press: with a group (one that reorders), a drag of it once past DRAG_THRESHOLD.
  /** @param {DragGroup | null} group */
  groupDragSource(group) {
    return (/** @type {any} */ e) => {
      this.isJustDragged = false;
      if (group) this.groupPress = { item: group, x: e.position.x, y: e.position.y };
    };
  }

  // A row's or header's click that ends a drag (released where it started) is no click: true then, once.
  isDragClick() {
    const isDrag = Boolean(this.drag) || Boolean(this.groupDrag) || Boolean(this.isJustDragged);
    this.isJustDragged = false;
    return isDrag;
  }

  // Every pointer move in the window: starts the drag past the threshold, then moves its ghost.
  handleDragMove(e, cx) {
    const press = this.press ?? this.groupPress;
    if (!press || !e.local_position) return;
    const z = zoom();
    if (!this.drag && !this.groupDrag) {
      if (Math.hypot(e.position.x - press.x, e.position.y - press.y) < DRAG_THRESHOLD * z) return;
      if (this.press) this.drag = { address: this.press.address, lead: this.press.lead ?? null, x: 0, y: 0 };
      else this.groupDrag = { item: this.groupPress.item, x: 0, y: 0 };
    }
    const drag = this.drag ?? this.groupDrag;
    drag.x = e.local_position.x / z;
    drag.y = e.local_position.y / z;
    cx.notify();
  }

  // The pointer is over the list but no target: nothing lit. A target stops its moves before here.
  handleDragAway(cx) {
    if (!this.dragged() || !this.dropAt) return;
    this.dropAt = null;
    cx.notify();
  }

  // What is being dragged, or null.
  /** @returns {DragSource | null} */
  dragged() {
    if (this.drag) return { kind: "agent", address: this.drag.address, lead: this.drag.lead ?? null };
    if (this.groupDrag) return { kind: "group", item: this.groupDrag.item };
    return null;
  }

  // What getDrop reads, now: Herdr's terminals and spaces, the custom views, names and spaces.
  // "Now" at a release is the last render's model (this.model) and rank groups (this.rankGroups).
  /** @returns {import("./drop.js").DropState} */
  dropState() {
    const model = this.model ?? readModel({ isCollapsed: false });
    const spaceOf = new Map(listAgents().map((a) => [a.address, a.space]));
    return {
      terminals: model.all, spaces: groupSpaces(), views: agentViews(),
      nameOf: (address) => this.nameOf(model, address),
      spaceOf: (address) => spaceOf.get(address) ?? null,
    };
  }

  // A drop at the pointer moves something: the targets light up and the pointer grabs only then.
  isDropMove() {
    return this.dropAt?.drop.status === "move";
  }

  // The pointer is on a target: what a drop there does. A folded group a drop moves into opens
  // after the drag rests on it.
  /** @param {{ key: string, target: DropTarget, line?: { address: string, edge: "top" | "bottom" } | null, foldId?: string | null, cx: import("gpui-kit").Context }} params */
  hoverDrop({ key, target, line = null, foldId = null, cx }) {
    const source = this.dragged();
    if (!source) return;
    const drop = getDrop({ ...this.dropState(), source, target });
    this.dropAt = { key, target, drop, line };
    // A header's drag never unfolds a section mid-reorder.
    if (source.kind === "agent" && drop.status === "move" && foldId && this.folded.has(foldId)) this.expandAfterRest({ key, foldId, cx });
    cx.notify();
  }

  // A drop target: a lead's whole group or row (lead), or a group's header (header). While a drag
  // over it would move into it, an accent ring shows; anywhere else nothing, and a not-allowed
  // pointer. A folded group opens after a drag that moves into it rests on it for EXPAND_MS.
  /** @param {any} el @param {any} t @param {{ key: string, target: DropTarget, foldId?: string | null, inset?: { top: number, bottom: number, x: number } }} params */
  dropTarget(el, t, { key, target, foldId = null, inset = { top: 0, bottom: 0, x: 0 } }) {
    const isLit = this.dropAt?.key === key && this.isDropMove();
    return el
      .when(Boolean(this.dragged()), (e) => (this.isDropMove() ? e.cursor_grabbing() : e.cursor_not_allowed()))
      .when(isLit, (e) => e.child(dropRing(t, inset)))
      .on_mouse_move((_e, cx) => {
        const source = this.dragged();
        if (!source) return;
        cx.stop_propagation();
        if (this.dropAt?.key === key) return;
        // Its own lead's group or row: the gaps between its agents keep the slot it was on (the
        // lead's own row and header refuse it: leadSelfTarget).
        if (source.kind === "agent" && source.lead && target.kind === "lead" && target.to === source.lead.address && this.dropAt?.target.kind === "rankSlot") return;
        this.hoverDrop({ key, target, foldId, cx });
      });
  }

  // A folded group or lead opens once the drag rests on it for EXPAND_MS.
  /** @param {{ key: string, foldId: string, cx: import("gpui-kit").Context }} params */
  expandAfterRest({ key, foldId, cx }) {
    cx.timer.after(EXPAND_MS, (cx) => {
      if (!this.dragged() || this.dropAt?.key !== key || !this.folded.has(foldId)) return;
      this.toggleFold(foldId, cx);
    });
  }

  // A lead's own row or header, for a dragged agent locked under that lead: refused (a lead's row is
  // no slot among its agents). Any other drag passes the pointer on to the lead's group or row.
  /** @param {any} el @param {string} lead */
  leadSelfTarget(el, lead) {
    return el.on_mouse_move((/** @type {any} */ _e, /** @type {import("gpui-kit").Context} */ cx) => {
      const source = this.dragged();
      if (source?.kind !== "agent" || source.lead?.address !== lead) return;
      cx.stop_propagation();
      const key = `self-${lead}`;
      if (this.dropAt?.key === key) return;
      this.hoverDrop({ key, target: { kind: "lead", to: lead }, cx });
    });
  }

  // A row in a section of a custom view: the drag over its top half drops it before the row, over
  // its bottom half after it; an accent line on that edge shows where.
  /** @param {any} el @param {any} t @param {{ section: DropSection, index: number, address: string }} target */
  slotTarget(el, t, { section, index, address }) {
    const line = this.isDropMove() && this.dropAt?.line?.address === address ? this.dropAt.line.edge : null;
    return el
      .when(Boolean(this.dragged()), (/** @type {any} */ e) => (this.isDropMove() ? e.cursor_grabbing() : e.cursor_not_allowed()))
      .when(Boolean(line), (/** @type {any} */ e) => e.child(slotLine(t, line)))
      .on_mouse_move((/** @type {import("gpui-kit").MouseMoveEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (!this.dragged() || !e.local_position || !e.bounds) return;
        cx.stop_propagation();
        const edge = e.local_position.y < e.bounds.height / 2 ? "top" : "bottom";
        const slot = edge === "top" ? index : index + 1;
        const key = `slot-${section.sectionId}-${slot}-${address}-${edge}`;
        if (this.dropAt?.key === key) return;
        this.hoverDrop({ key, target: { kind: "sectionSlot", section: { ...section, rows: this.sectionRows(section) }, slot }, line: { address, edge }, cx });
      });
  }

  // A row in a group of By space / By lead / By machine (rows: the group's, with their ranks): one
  // of those rows dragged over its top half drops before it, over its bottom half after it. to: the
  // row is a lead's, which takes an agent from elsewhere under it (a ring shows then). A row from
  // elsewhere that no lead takes passes the pointer on, so a lead's group still takes it.
  // space: the row's.
  /** @param {any} el @param {any} t @param {{ rows: import("./ranks.js").RankedRow[], address: string, to?: string | null, space: string | null, inset?: { top: number, bottom: number, x: number } }} target */
  rankSlotTarget(el, t, { rows, address, to = null, space, inset = { top: 0, bottom: 0, x: 0 } }) {
    const at = this.isDropMove() && this.dropAt?.line?.address === address ? this.dropAt : null;
    const move = at?.drop.status === "move" ? at.drop.move : null;
    const line = move?.kind === "rank" ? at?.line?.edge ?? null : null;
    return el
      .when(Boolean(this.dragged()), (/** @type {any} */ e) => (this.isDropMove() ? e.cursor_grabbing() : e.cursor_not_allowed()))
      .when(Boolean(line), (/** @type {any} */ e) => e.child(slotLine(t, line)))
      .when(move?.kind === "lead", (/** @type {any} */ e) => e.child(dropRing(t, inset)))
      .on_mouse_move((/** @type {import("gpui-kit").MouseMoveEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        const source = this.dragged();
        if (!source || !e.local_position || !e.bounds) return;
        const isSibling = source.kind === "agent" && rows.some((r) => r.id === source.address);
        if (source.kind === "agent" && !isSibling && !source.lead && !to) return;
        cx.stop_propagation();
        const edge = e.local_position.y < e.bounds.height / 2 ? "top" : "bottom";
        const index = rows.findIndex((r) => r.id === address);
        const slot = edge === "top" ? index : index + 1;
        const key = isSibling ? `rank-${slot}-${address}-${edge}` : `row-${address}`;
        if (this.dropAt?.key === key) return;
        this.hoverDrop({ key, target: { kind: "rankSlot", rows, slot, to, space }, line: { address, edge }, cx });
      });
  }

  // A lead's row in a group of By space / By lead / By machine (rows: the group's, with their ranks):
  // a sibling dragged over its top edge drops before it; anywhere else the pointer passes on to the
  // lead's group, which takes it under the lead. space: the row's.
  /** @param {any} el @param {any} t @param {{ rows: import("./ranks.js").RankedRow[], address: string, space: string | null }} target */
  leadTopSlotTarget(el, t, { rows, address, space }) {
    const at = this.isDropMove() && this.dropAt?.line?.address === address ? this.dropAt : null;
    const hasLine = at?.drop.status === "move" && at.drop.move.kind === "rank";
    return el
      .when(hasLine, (/** @type {any} */ e) => e.child(slotLine(t, "top")))
      .on_mouse_move((/** @type {import("gpui-kit").MouseMoveEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        const source = this.dragged();
        if (source?.kind !== "agent" || !e.local_position || source.address === address) return;
        if (!rows.some((r) => r.id === source.address) || e.local_position.y >= LEAD_TOP_EDGE) return;
        cx.stop_propagation();
        const slot = rows.findIndex((r) => r.id === address);
        const key = `rank-${slot}-${address}-top`;
        if (this.dropAt?.key === key) return;
        this.hoverDrop({ key, target: { kind: "rankSlot", rows, slot, to: null, space }, line: { address, edge: "top" }, cx });
      });
  }

  // The dragged agent under the pointer: its icon, name and space, and what a drop here does.
  /** @param {any} t @param {{ isCustom: boolean, isRanked: boolean }} params */
  dragGhost(t, { isCustom, isRanked }) {
    const drag = this.drag;
    if (!drag) return null;
    const model = this.model ?? readModel({ isCollapsed: false });
    const a = model.list.find((x) => x.address === drag.address) ?? null;
    const k = model.all.find((x) => x.address === drag.address) ?? null;
    const isLead = model.leads.some((l) => l.address === drag.address);
    const space = a?.space ?? model.leads.find((l) => l.address === drag.address)?.space ?? null;
    const spaceName = listSpaces().find((s) => s.id === space)?.name ?? a?.space_name ?? "";
    return v_flex().absolute().left(drag.x + 14).top(drag.y + 10).w(GHOST_WIDTH).px(10).py(7).gap(5)
      .rounded(7).border(1).border_color(t.border).bg(t.popover).shadow_lg()
      .child(h_flex().gap(8).items_center()
        .child(this.agentIcon(t, { program: a?.program ?? k?.program ?? null, isLead, state: getCrewState(a?.status) }))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(this.nameOf(model, drag.address)))
        .when(Boolean(space), (e) => e.child(this.spaceTag(t, space, spaceName, true))))
      .child(this.ghostHint(t, this.dragGhostText({ isCustom, isRanked, lead: drag.lead ?? null })));
  }

  // A ghost's last line: what a drop here does, or why not (an x); before any target, fallback.
  /** @param {any} t @param {string} fallback */
  ghostHint(t, fallback) {
    const drop = this.dropAt?.drop ?? null;
    const isRefused = drop?.status === "refused";
    return h_flex().gap(5).items_center().text_size(11.5)
      .text_color(!drop ? t.unknown : isRefused ? t.dim : t.accent)
      .when(isRefused, (e) => e.child(svg(icon("x")).size(11).flex_none()))
      .child(div().min_w(0).truncate().child(drop?.text ?? fallback));
  }

  // The ghost's line before any target: what a drop can do in this view.
  /** @param {{ isCustom: boolean, isRanked: boolean, lead: LockLead | null }} params */
  dragGhostText({ isCustom, isRanked, lead }) {
    if (lead) return isRanked ? `Drop between ${lead.name}'s agents to reorder` : `Stays under ${lead.name}`;
    if (isCustom) return "Drop on a section, or between its agents";
    return isRanked ? "Drop between agents to reorder, on a lead to move under it" : "Drop on a lead, or on a group to take it out";
  }

  // The dragged header under the pointer: its name, and what a drop here does.
  /** @param {any} t */
  groupGhost(t) {
    const drag = this.groupDrag;
    if (!drag) return null;
    return v_flex().absolute().left(drag.x + 14).top(drag.y + 10).w(GHOST_WIDTH).px(10).py(7).gap(5)
      .rounded(7).border(1).border_color(t.border).bg(t.popover).shadow_lg()
      .child(div().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(drag.item.title))
      .child(this.ghostHint(t, drag.item.kind === "space" ? "Drop on another space to reorder" : "Drop on another section to reorder"));
  }

  // The target as the list shows it now: a section's rows and a group's rows may have changed
  // since the hover; null when it is gone.
  /** @param {{ at: DropAt, source: DragSource }} params @returns {DropTarget | null} */
  currentTarget({ at, source }) {
    const target = at.target;
    /** @param {DropSection} section */
    const sectionNow = (section) => {
      const now = [...(this.dropSections?.values() ?? [])].find((s) => s.viewId === section.viewId && s.sectionId === section.sectionId);
      return now ? { ...now, rows: this.sectionRows(now) } : null;
    };
    switch (target.kind) {
      case "lead": return target;
      case "header": {
        if (!target.section) return target;
        const section = sectionNow(target.section);
        return section ? { ...target, section } : null;
      }
      case "sectionSlot": {
        const section = sectionNow(target.section);
        const line = at.line;
        if (!section || !line) return null;
        const index = section.rows.findIndex((r) => r.address === line.address);
        return index < 0 ? null : { ...target, section, slot: line.edge === "top" ? index : index + 1 };
      }
      case "rankSlot": {
        const line = at.line;
        if (source.kind !== "agent" || !line || !target.rows.some((r) => r.id === source.address)) return target;
        const rows = (this.rankGroups ?? []).find((g) => g.some((r) => r.id === source.address) && g.some((r) => r.id === line.address));
        if (!rows) return null;
        const index = rows.findIndex((r) => r.id === line.address);
        return { ...target, rows, slot: line.edge === "top" ? index : index + 1 };
      }
      default: {
        /** @type {never} */
        const unknownTarget = target;
        return unknownTarget;
      }
    }
  }

  // A drop's move: a lead's label, a section's label, ranks, one space.move (gh44-spaces' syncOrder
  // re-trees its worktrees), or a section among its siblings in the view.
  /** @param {DropMove} move @param {import("gpui-kit").Context} cx */
  runDrop(move, cx) {
    switch (move.kind) {
      case "lead": cx.spawn(async (cx) => this.moveAgent({ agent: move.agent, to: move.to, cx })); return;
      case "section": cx.spawn(async (cx) => this.moveToSection({ agent: move.agent, viewId: move.viewId, sectionId: move.sectionId, rank: move.rank, cx })); return;
      case "rank": cx.spawn(async (cx) => this.moveToRank({ agent: move.agent, ranks: move.ranks, cx })); return;
      case "space": run("space.move", { id: move.id, index: move.index }); return;
      case "sectionOrder": saveAgentViews((views) => moveSection({ views, viewId: move.viewId, sectionId: move.sectionId, to: move.to })); return;
      default: {
        /** @type {never} */
        const unknownMove = move;
        return unknownMove;
      }
    }
  }

  // The left button's release anywhere: over a target, the drop is worked out again from the list
  // as it is now (Herdr's order and labels can change during the drag), and moves if it still can.
  handleDrop(cx) {
    const source = this.dragged();
    const at = this.dropAt;
    this.press = null;
    this.drag = null;
    this.groupPress = null;
    this.groupDrag = null;
    this.dropAt = null;
    this.scrollDir = 0;
    if (!source) return;
    this.isJustDragged = true;
    cx.notify();
    const target = at ? this.currentTarget({ at, source }) : null;
    if (!target) return;
    const drop = getDrop({ ...this.dropState(), source, target });
    if (drop.status === "move") this.runDrop(drop.move, cx);
  }

  // The list's pointer against its edges while a drag is on: near the top or bottom, it scrolls.
  handleListDragMove(e) {
    if ((!this.drag && !this.groupDrag) || !e.local_position || !e.bounds) { this.scrollDir = 0; return; }
    const z = zoom();
    const x = e.local_position.x / z;
    const isBeside = x >= 0 && x <= e.bounds.width / z;
    this.scrollDir = isBeside ? getEdgeDirection({ y: e.local_position.y / z, height: e.bounds.height / z }) : 0;
  }

  // One edge-scroll step: the next group cut off in that direction comes into view.
  stepDragScroll(cx) {
    if ((!this.drag && !this.groupDrag) || !this.scrollDir || !this.listScroll) return;
    const step = getScrollStep({
      heights: this.groupIds.map((id) => this.groupHeights.get(id) ?? 0),
      offset: this.listScroll.offset().y,
      viewport: this.listScroll.viewport_size().height,
      direction: this.scrollDir,
    });
    if (step === null) return;
    this.listScroll.scroll_to_item(step);
    cx.notify();
  }
}
