// Dragging an agent onto a lead, a group header or a custom view's section, or between two rows of
// its group in By space / By lead / By machine: the drop targets, the ghost and the edge scroll
// (drag.js). Mixed into the Agents view (main.js).

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces } from "herdr";
import { getAgentDrop } from "./views.js";
import { getRankDrop } from "./ranks.js";
import { getParentOf, getLeadMove } from "./leads.js";
import { getDropHint, getEdgeDirection, getScrollStep, DRAG_THRESHOLD, EXPAND_MS } from "./drag.js";
import { getCrewState } from "./crew.js";
import { icon, zoom, readModel } from "./common.js";

/** @typedef {import("./common.js").DropSection} DropSection */

// The drag's ghost width.
const GHOST_WIDTH = 230;

// The accent line on a slot row's top or bottom edge: where the drop lands.
/** @param {any} t @param {"top" | "bottom"} edge */
const slotLine = (t, edge) => div().absolute().left(8).right(8).h(2).rounded(1).bg(t.accent)
  .when(edge === "top", (x) => x.top(-1))
  .when(edge === "bottom", (x) => x.bottom(-1));

export class DragDropMethods {
  // ── Drag an agent onto a lead (under it) or a group header (out of its lead) ──

  // A row's press: it becomes a drag once the pointer moves past DRAG_THRESHOLD; less stays a click.
  /** @param {string} address */
  dragSource(address) {
    return (/** @type {any} */ e) => {
      this.press = { address, x: e.position.x, y: e.position.y };
      this.isJustDragged = false;
    };
  }

  // A row's click that ends a drag (released on the row it started on) is no click: true then, once.
  isDragClick() {
    const isDrag = Boolean(this.drag) || Boolean(this.isJustDragged);
    this.isJustDragged = false;
    return isDrag;
  }

  // Every pointer move in the window: starts the drag past the threshold, then moves its ghost.
  handleDragMove(e, cx) {
    if (!this.press || !e.local_position) return;
    const z = zoom();
    if (!this.drag) {
      if (Math.hypot(e.position.x - this.press.x, e.position.y - this.press.y) < DRAG_THRESHOLD * z) return;
      this.drag = { address: this.press.address, x: 0, y: 0 };
    }
    this.drag.x = e.local_position.x / z;
    this.drag.y = e.local_position.y / z;
    cx.notify();
  }

  // The pointer is over the list but no target: nothing lit. A target stops its moves before here.
  handleDragAway(cx) {
    if (!this.drag || !this.dropAt) return;
    this.dropAt = null;
    cx.notify();
  }

  // A drop target: a lead's whole group or row (to), or a group header (to: null); in a custom
  // view, a section's header (section: the drop appends to it, or takes it out on Unsorted). While a
  // drag is over it, it shows the move in the accent colour, or a muted ring with a not-allowed pointer.
  // A folded lead opens after the drag rests on it for EXPAND_MS.
  /** @param {any} el @param {any} t @param {{ key: string, to: string | null, section?: DropSection | null, foldId?: string | null, inset?: { top: number, bottom: number, x: number } }} target */
  dropTarget(el, t, { key, to, section = null, foldId = null, inset = { top: 0, bottom: 0, x: 0 } }) {
    const at = this.drag && this.dropAt?.key === key ? this.dropAt : null;
    const isAllowed = Boolean(at?.hint.isAllowed);
    return el
      .when(Boolean(this.drag), (e) => (at && !isAllowed ? e.cursor_not_allowed() : e.cursor_grabbing()))
      // A ring over the target, so its hover colour doesn't hide it and nothing shifts.
      .when(Boolean(at), (e) => e.child(div().absolute().top(inset.top).bottom(inset.bottom).left(inset.x).right(inset.x).rounded(7)
        .border(1).border_color(isAllowed ? t.accent : t.border).bg(isAllowed ? `${t.accent}1A` : `${t.background}66`)))
      .on_mouse_move((_e, cx) => {
        if (!this.drag) return;
        cx.stop_propagation();
        if (this.dropAt?.key === key) return;
        if (section) {
          this.setSectionDropAt({ key, section, slot: null, line: null });
          if (this.dropAt?.hint.isAllowed && foldId && this.folded.has(foldId)) this.expandAfterRest({ key, foldId, cx });
          cx.notify();
          return;
        }
        const model = this.model ?? readModel({ isCollapsed: false });
        const move = getLeadMove({ terminals: model.all, agent: this.drag.address, to });
        const from = move.status === "move" ? move.from : getParentOf(model.all.find((k) => k.address === this.drag?.address) ?? { address: "" });
        const hint = getDropHint({ move, toName: to ? this.nameOf(model, to) : null, fromName: from ? this.nameOf(model, from) : null });
        this.dropAt = { key, to, hint };
        if (hint.isAllowed && foldId && this.folded.has(foldId)) this.expandAfterRest({ key, foldId, cx });
        cx.notify();
      });
  }

  // A folded group or lead opens once the drag rests on it for EXPAND_MS.
  /** @param {{ key: string, foldId: string, cx: import("gpui-kit").Context }} params */
  expandAfterRest({ key, foldId, cx }) {
    cx.timer.after(EXPAND_MS, (cx) => {
      if (!this.drag || this.dropAt?.key !== key || !this.folded.has(foldId)) return;
      this.toggleFold(foldId, cx);
    });
  }

  // The drag over a section: where it would land (slot: before which row; null: its header) and
  // what that does. line: the row edge that shows the slot.
  /** @param {{ key: string, section: DropSection, slot: number | null, line: { address: string, edge: "top" | "bottom" } | null }} params */
  setSectionDropAt({ key, section, slot, line }) {
    if (!this.drag) return;
    const { hint, rank } = getAgentDrop({ rows: section.rows, agent: this.drag.address, slot, sectionName: section.name, isUnsorted: section.isUnsorted });
    this.dropAt = { key, to: null, hint, section: { viewId: section.viewId, sectionId: section.sectionId, rank }, line };
  }

  // A row in a section of a custom view: the drag over its top half drops it before the row, over
  // its bottom half after it; an accent line on that edge shows where.
  /** @param {any} el @param {any} t @param {{ section: DropSection, index: number, address: string }} target */
  slotTarget(el, t, { section, index, address }) {
    const line = this.drag && this.dropAt?.hint.isAllowed && this.dropAt.line?.address === address ? this.dropAt.line.edge : null;
    return el
      .when(Boolean(this.drag), (/** @type {any} */ e) => (this.dropAt?.line?.address === address && !this.dropAt.hint.isAllowed ? e.cursor_not_allowed() : e.cursor_grabbing()))
      .when(Boolean(line), (/** @type {any} */ e) => e.child(slotLine(t, line)))
      .on_mouse_move((/** @type {import("gpui-kit").MouseMoveEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (!this.drag || !e.local_position || !e.bounds) return;
        cx.stop_propagation();
        const edge = e.local_position.y < e.bounds.height / 2 ? "top" : "bottom";
        const slot = edge === "top" ? index : index + 1;
        const key = `slot-${section.sectionId}-${slot}-${address}-${edge}`;
        if (this.dropAt?.key === key) return;
        this.setSectionDropAt({ key, section, slot, line: { address, edge } });
        cx.notify();
      });
  }

  // An agent's row in a group of By space / By lead / By machine (rows: the group's, with their
  // ranks): one of those rows dragged over its top half drops before it, over its bottom half after
  // it. A row from elsewhere passes the pointer on, so a lead's group still takes it under the lead.
  /** @param {any} el @param {any} t @param {{ rows: import("./ranks.js").RankedRow[], address: string }} target */
  rankSlotTarget(el, t, { rows, address }) {
    const isSibling = Boolean(this.drag) && rows.some((r) => r.id === this.drag?.address);
    // Lit by this list's own slots only: their drops carry ranks (null when not allowed).
    const isHere = isSibling && this.dropAt?.ranks !== undefined && this.dropAt?.line?.address === address;
    const line = isHere && this.dropAt?.hint.isAllowed ? this.dropAt.line.edge : null;
    return el
      .when(isSibling, (/** @type {any} */ e) => (isHere && !this.dropAt?.hint.isAllowed ? e.cursor_not_allowed() : e.cursor_grabbing()))
      .when(Boolean(line), (/** @type {any} */ e) => e.child(slotLine(t, line)))
      .on_mouse_move((/** @type {import("gpui-kit").MouseMoveEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        const drag = this.drag;
        if (!drag || !rows.some((r) => r.id === drag.address) || !e.local_position || !e.bounds) return;
        cx.stop_propagation();
        const edge = e.local_position.y < e.bounds.height / 2 ? "top" : "bottom";
        const index = rows.findIndex((r) => r.id === address);
        const slot = edge === "top" ? index : index + 1;
        const key = `rank-${slot}-${address}-${edge}`;
        if (this.dropAt?.key === key) return;
        const drop = getRankDrop({ rows, id: drag.address, slot });
        const isAllowed = drop.status === "move";
        this.dropAt = { key, to: null, hint: { isAllowed, text: isAllowed ? "Move here" : "Already here" }, ranks: isAllowed ? drop.ranks : null, line: { address, edge } };
        cx.notify();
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
    const spaceName = spaces().find((s) => s.id === space)?.name ?? a?.space_name ?? "";
    const hint = this.dropAt?.hint ?? null;
    return v_flex().absolute().left(drag.x + 14).top(drag.y + 10).w(GHOST_WIDTH).px(10).py(7).gap(5)
      .rounded(7).border(1).border_color(t.border).bg(t.popover).shadow_lg()
      .child(h_flex().gap(8).items_center()
        .child(this.agentIcon(t, { program: a?.program ?? k?.program ?? null, isLead, state: getCrewState(a?.status) }))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(this.nameOf(model, drag.address)))
        .when(Boolean(space), (e) => e.child(this.spaceTag(t, space, spaceName, true))))
      .child(h_flex().gap(5).items_center().text_size(11.5)
        .text_color(!hint ? t.unknown : hint.isAllowed ? t.accent : t.dim)
        .when(Boolean(hint && !hint.isAllowed), (e) => e.child(svg(icon("x")).size(11).flex_none()))
        .child(div().min_w(0).truncate().child(hint?.text ?? (isCustom ? "Drop on a section, or between its agents" : isRanked ? "Drop between agents to reorder, on a lead to move under it" : "Drop on a lead, or on a group to take it out"))));
  }

  // The left button's release anywhere: over an allowed target, the dragged agent moves there.
  handleDrop(cx) {
    const drag = this.drag;
    const at = this.dropAt;
    this.press = null;
    this.drag = null;
    this.dropAt = null;
    this.scrollDir = 0;
    if (!drag) return;
    this.isJustDragged = true;
    cx.notify();
    if (!at?.hint.isAllowed) return;
    const section = at.section;
    const ranks = at.ranks;
    if (section) cx.spawn(async (cx) => this.moveToSection({ agent: drag.address, ...section, cx }));
    else if (ranks) cx.spawn(async (cx) => this.moveToRank({ agent: drag.address, ranks, cx }));
    else cx.spawn(async (cx) => this.moveAgent({ agent: drag.address, to: at.to, cx }));
  }

  // The list's pointer against its edges while a drag is on: near the top or bottom, it scrolls.
  handleListDragMove(e) {
    if (!this.drag || !e.local_position || !e.bounds) { this.scrollDir = 0; return; }
    const z = zoom();
    const x = e.local_position.x / z;
    const isBeside = x >= 0 && x <= e.bounds.width / z;
    this.scrollDir = isBeside ? getEdgeDirection({ y: e.local_position.y / z, height: e.bounds.height / z }) : 0;
  }

  // One edge-scroll step: the next group cut off in that direction comes into view.
  stepDragScroll(cx) {
    if (!this.drag || !this.scrollDir || !this.listScroll) return;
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
