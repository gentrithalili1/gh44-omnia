// The Edit view sheet (props().viewSheet): a custom view's name and its sections, which can be
// added, renamed, recoloured, dragged, nested and deleted. Mixed into the Agents view (main.js).

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { listTerminals } from "./live.js";
import {
  renameView, getDeleteViewPrompt, addSection, updateSection, moveSection, deleteSection, getClearSectionLabels, getSectionTreeDrop, getSectionOutline, getSectionSubtreeIds,
  indentSection, nestSection, canAddSubsection, getDeleteSectionPrompt, getSectionColorStep, SECTION_COLORS,
} from "./views.js";
import { DRAG_THRESHOLD } from "./drag.js";
import { getTabStep } from "./newAgent.js";
import { NO_RING, icon, stop, zoom, DRAGGED_OPACITY, toLabeledTerminals, request } from "./common.js";
import { agentViews, saveAgentViews, newViewPartId, removeView } from "./viewStore.js";

// The Edit view sheet: Tab and ⇧Tab walk its fields and buttons, ⌥↑ and ⌥↓ move the focused section
// among its siblings, ⌘] and ⌘[ nest it under the one above or take it out a level; bound in its
// inputs too, so they win over the input's own (and the list's ⌘[ ⌘]).
const VIEW_SHEET_CONTEXT = "ViewSheet";
// The gap between the sheet's section rows (px), for where a dragged section lands.
const SECTION_ROW_GAP = 4;
// A subsection's indent in the sheet (px); a grip dragged sideways this far moves it a level.
const SHEET_SECTION_INDENT = 18;
// A section row's buttons in the sheet's Tab order.
/** @typedef {{ color: import("gpui-kit").FocusHandle, addChild: import("gpui-kit").FocusHandle, remove: import("gpui-kit").FocusHandle }} SectionStops */
const VIEW_SHEET_KEYS = [
  { keystroke: "tab", action: "sheet-next" },
  { keystroke: "shift-tab", action: "sheet-prev" },
  { keystroke: "alt-up", action: "sheet-up" },
  { keystroke: "alt-down", action: "sheet-down" },
  { keystroke: "cmd-]", action: "sheet-indent" },
  { keystroke: "cmd-[", action: "sheet-outdent" },
].flatMap((k) => [{ ...k, context: VIEW_SHEET_CONTEXT }, { ...k, context: `${VIEW_SHEET_CONTEXT} > Input` }]);

export class ViewSheetMethods {
  // ── The Edit view sheet ──
  // Every edit goes straight to shared(AGENT_VIEWS_STORE), so the list follows as you type; Done
  // or Esc closes. Label work (a deleted section's or view's agents) goes to the list via request().

  // deleteSectionId: opened from a section's Delete section…: the footer asks about it at once.
  /** @param {{ viewId: string, focusSectionId: string | null, deleteSectionId?: string | null }} params @param {import("gpui-kit").Context} cx */
  initViewSheet({ viewId, focusSectionId, deleteSectionId = null }, cx) {
    cx.bind_keys(VIEW_SHEET_KEYS);
    const view = agentViews().find((v) => v.id === viewId);
    /** The field with the keyboard: "view" (its name), a section's id, or null. @type {string | null} */
    this.sheetFocus = null;
    /** The section whose colors show. @type {string | null} */
    this.colorOpen = null;
    this.viewNameInput = this.sheetInput({ field: "view", placeholder: "View name", value: view?.name ?? "",
      onChange: (name) => saveAgentViews((views) => renameView({ views, viewId, name })) });
    /** @type {Map<string, import("gpui-base").InputState>} */
    this.sectionInputs = new Map((view?.sections ?? []).map((s) => [s.id, this.sectionInput({ sectionId: s.id, name: s.name })]));
    // Each section's color, add subsection and delete buttons, for Tab.
    /** @type {Map<string, SectionStops>} */
    this.sectionStops = new Map((view?.sections ?? []).map((s) => [s.id, this.newSectionStops(cx)]));
    this.sheetStops = { add: cx.focus_handle(), deleteView: cx.focus_handle(), done: cx.focus_handle(), cancelDelete: cx.focus_handle(), confirmDelete: cx.focus_handle() };
    // Delete view asks first: the footer turns into its question, Cancel focused.
    this.isConfirmingDelete = false;
    // So does deleting a section with subsections: the section that asks.
    /** @type {string | null} */
    this.deletingSectionId = null;
    // A grip's press, a drag once past DRAG_THRESHOLD: the section, where the pointer started (window
    // px) and how far it moved (px at zoom 1). Each row's height, for where it lands.
    /** @type {{ sectionId: string, startX: number, startY: number, dx: number, dy: number, isMoving: boolean } | null} */
    this.sectionDrag = null;
    /** @type {Map<string, number>} */
    this.sectionHeights = new Map();
    const focusInput = focusSectionId ? this.sectionInputs.get(focusSectionId) : null;
    if (focusInput) focusInput.focus();
    else this.viewNameInput.focus();
    if (deleteSectionId && view?.sections.some((s) => s.id === deleteSectionId)) {
      this.deletingSectionId = deleteSectionId;
      this.sheetStops.cancelDelete.focus();
    }
  }

  /** @param {import("gpui-kit").Context} cx @returns {SectionStops} */
  newSectionStops(cx) {
    return { color: cx.focus_handle(), addChild: cx.focus_handle(), remove: cx.focus_handle() };
  }

  /** @param {{ field: string, placeholder: string, value: string, onChange: (value: string) => void }} params */
  sheetInput({ field, placeholder, value, onChange }) {
    const input = InputState.new({ placeholder, value });
    input.on("change", (_e, cx) => { onChange(input.value()); cx.notify(); });
    input.on("focus", (_e, cx) => { this.sheetFocus = field; cx.notify(); });
    input.on("blur", (_e, cx) => { if (this.sheetFocus === field) this.sheetFocus = null; cx.notify(); });
    return input;
  }

  /** @param {{ sectionId: string, name: string }} params */
  sectionInput({ sectionId, name }) {
    const { viewId } = props().viewSheet;
    return this.sheetInput({ field: sectionId, placeholder: "Section name", value: name,
      onChange: (value) => saveAgentViews((views) => updateSection({ views, viewId, sectionId, change: { name: value } })) });
  }

  // A new section, last at the top level or (parentId) last in that section.
  /** @param {import("gpui-kit").Context} cx @param {string | null} [parentId] */
  handleAddSection(cx, parentId = null) {
    const { viewId } = props().viewSheet;
    const sectionId = newViewPartId("s");
    saveAgentViews((views) => addSection({ views, viewId, sectionId, parentId }));
    if (!this.sheetSections().some((s) => s.id === sectionId)) return;
    const input = this.sectionInput({ sectionId, name: "" });
    this.sectionInputs.set(sectionId, input);
    this.sectionStops.set(sectionId, this.newSectionStops(cx));
    input.focus();
  }

  // The sheet's view's sections, as saved now.
  sheetSections() {
    const { viewId } = props().viewSheet;
    return agentViews().find((v) => v.id === viewId)?.sections ?? [];
  }

  // A section without subsections goes at once; one with them asks first (the footer's question).
  /** @param {string} sectionId */
  handleDeleteSection(sectionId) {
    if (getSectionSubtreeIds({ sections: this.sheetSections(), sectionId }).length === 1) {
      this.deleteSectionNow(sectionId);
      return;
    }
    this.isConfirmingDelete = false;
    this.deletingSectionId = sectionId;
    this.sheetStops.cancelDelete.focus();
  }

  // The section and its subsections go; their agents go to Unsorted: the list takes their section and rank labels off.
  /** @param {string} sectionId */
  deleteSectionNow(sectionId) {
    const { viewId } = props().viewSheet;
    const sectionIds = getSectionSubtreeIds({ sections: this.sheetSections(), sectionId });
    const wasFocused = this.sectionStops.get(sectionId)?.remove.is_focused() || this.deletingSectionId === sectionId;
    saveAgentViews((views) => deleteSection({ views, viewId, sectionId }));
    request({ kind: "clearSectionLabels", viewId, sectionIds });
    for (const id of sectionIds) {
      this.sectionInputs.get(id)?.release();
      this.sectionInputs.delete(id);
      this.sectionStops.delete(id);
    }
    this.deletingSectionId = null;
    if (wasFocused) this.sheetStops.add.focus();
  }

  // The section with the keyboard: its name, its color, add subsection or delete button.
  focusedSectionId() {
    if (this.sheetFocus && this.sectionInputs.has(this.sheetFocus)) return this.sheetFocus;
    return [...this.sectionStops].find(([, h]) => h.color.is_focused() || h.addChild.is_focused() || h.remove.is_focused())?.[0] ?? null;
  }

  // Delete view's first press: ask, with Cancel focused so ↵ never deletes by accident.
  handleDeleteView() {
    this.isConfirmingDelete = true;
    this.sheetStops.cancelDelete.focus();
  }

  handleCancelDelete() {
    const sectionId = this.deletingSectionId;
    this.isConfirmingDelete = false;
    this.deletingSectionId = null;
    const stops = sectionId ? this.sectionStops.get(sectionId) : null;
    (stops ? stops.remove : this.sheetStops.deleteView).focus();
  }

  // How many subsections and live agents a section's delete takes with it, for its question.
  /** @param {string} sectionId */
  sectionDeleteCounts(sectionId) {
    const { viewId } = props().viewSheet;
    const sectionIds = getSectionSubtreeIds({ sections: this.sheetSections(), sectionId });
    const live = listTerminals().filter((k) => (k.state ?? "live") === "live");
    return { subsectionCount: sectionIds.length - 1, agentCount: getClearSectionLabels({ terminals: toLabeledTerminals(live), viewId, sectionIds }).length };
  }

  // The view, its agents' labels, and the list falls back to By status.
  handleConfirmDelete() {
    removeView(props().viewSheet.viewId);
    closeOverlay(props().overlay);
  }

  // How many live agents the view places, for the delete question.
  /** @param {string} viewId */
  viewAgentCount(viewId) {
    const live = listTerminals().filter((k) => (k.state ?? "live") === "live");
    return getClearSectionLabels({ terminals: toLabeledTerminals(live), viewId, sectionIds: null }).length;
  }

  // ⌥↑ / ⌥↓: the focused section one place up or down among its siblings.
  /** @param {number} step */
  handleMoveSection(step) {
    const { viewId } = props().viewSheet;
    const sections = this.sheetSections();
    const section = sections.find((s) => s.id === this.focusedSectionId());
    if (!section) return;
    const index = sections.filter((s) => s.parentId === section.parentId).indexOf(section);
    saveAgentViews((views) => moveSection({ views, viewId, sectionId: section.id, to: index + step }));
  }

  // ⌘] / ⌘[: the focused section into the sibling above it, or out a level.
  /** @param {-1 | 1} step */
  handleIndentSection(step) {
    const { viewId } = props().viewSheet;
    const sectionId = this.focusedSectionId();
    if (!sectionId) return;
    saveAgentViews((views) => indentSection({ views, viewId, sectionId, step }));
    // At the deepest level its add subsection button goes: the keyboard moves to its delete.
    const stops = this.sectionStops.get(sectionId);
    if (stops?.addChild.is_focused() && !canAddSubsection({ sections: this.sheetSections(), sectionId })) stops.remove.focus();
  }

  // The sheet's Tab order: the view name, each section's color, name, add subsection and delete
  // (as the outline shows them), Add section, Done, Delete view (last, so ↵ right after Add
  // section never lands on it).
  /** @param {{ sections: import("./views.js").AgentSection[], isBack: boolean }} params */
  moveSheetFocus({ sections, isBack }) {
    /** @param {import("gpui-kit").FocusHandle} h */
    const of = (h) => ({ focus: () => h.focus(), isFocused: () => h.is_focused() });
    /** @param {string} field @param {import("gpui-base").InputState} input */
    const ofInput = (field, input) => ({ focus: () => input.focus(), isFocused: () => this.sheetFocus === field });
    if (this.isConfirmingDelete || this.deletingSectionId) {
      const confirm = [of(this.sheetStops.cancelDelete), of(this.sheetStops.confirmDelete)];
      const next = getTabStep({ index: confirm.findIndex((x) => x.isFocused()), isBack, count: confirm.length });
      confirm[next]?.focus();
      return;
    }
    const stops = [
      ofInput("view", this.viewNameInput),
      ...getSectionOutline(sections).flatMap(({ section: s }) => {
        const input = this.sectionInputs.get(s.id);
        const stops = this.sectionStops.get(s.id);
        const canAdd = canAddSubsection({ sections, sectionId: s.id });
        return [...(stops ? [of(stops.color)] : []), ...(input ? [ofInput(s.id, input)] : []),
          ...(stops && canAdd ? [of(stops.addChild)] : []), ...(stops ? [of(stops.remove)] : [])];
      }),
      of(this.sheetStops.add), of(this.sheetStops.done), of(this.sheetStops.deleteView),
    ];
    const next = getTabStep({ index: stops.findIndex((x) => x.isFocused()), isBack, count: stops.length });
    stops[next]?.focus();
  }

  // A button in the sheet's Tab order: ↵ or Space presses it.
  /** @param {any} t @param {{ id: string, handle: import("gpui-kit").FocusHandle, onPress: (cx: import("gpui-kit").Context) => void }} params */
  sheetButton(t, { id, handle, onPress }) {
    return this.sheetStop(div().id(id).h(24).px(9).flex().items_center().gap(6).rounded(6).text_size(12).cursor_pointer(), t, { handle, onPress })
      .on_click((_e, cx) => { onPress(cx); cx.notify(); });
  }

  // An element in the sheet's Tab order: a ring while focused; ↵ or Space presses it.
  /**
   * @template T
   * @param {T} el @param {any} t @param {{ handle: import("gpui-kit").FocusHandle, onPress: (cx: import("gpui-kit").Context) => void }} params
   * @returns {T}
   */
  sheetStop(el, t, { handle, onPress }) {
    return /** @type {any} */ (el).track_focus(handle).border(1).border_color(handle.is_focused() ? t.accent : NO_RING)
      .on_key_down((/** @type {import("gpui-kit").KeyEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (e.key !== "enter" && e.key !== "space") return;
        cx.stop_propagation();
        onPress(cx);
        cx.notify();
      });
  }

  // Where the dragged section would land (its outline slot, depth and new parent), or null when no
  // drag moves it or there's no room there.
  /** @param {import("./views.js").SectionLine[]} outline */
  sectionDrop(outline) {
    const drag = this.sectionDrag;
    const from = drag ? outline.findIndex((l) => l.section.id === drag.sectionId) : -1;
    if (!drag?.isMoving || from < 0) return null;
    const heights = outline.map((l) => this.sectionHeights.get(l.section.id) ?? 0);
    return getSectionTreeDrop({ outline, heights, gap: SECTION_ROW_GAP, from, dy: drag.dy, dx: drag.dx, indent: SHEET_SECTION_INDENT });
  }

  // A grip drag's pointer moves: a drag once past DRAG_THRESHOLD; the button up elsewhere ends it.
  /** @param {any} e @param {import("gpui-kit").Context} cx */
  handleSectionDragMove(e, cx) {
    const drag = this.sectionDrag;
    if (!drag) return;
    if (e.pressed_button !== "left") { this.sectionDrag = null; cx.notify(); return; }
    const z = zoom();
    drag.dx = (e.position.x - drag.startX) / z;
    drag.dy = (e.position.y - drag.startY) / z;
    if (!drag.isMoving && Math.abs(drag.dy) < DRAG_THRESHOLD && Math.abs(drag.dx) < DRAG_THRESHOLD) return;
    drag.isMoving = true;
    cx.notify();
  }

  // The grip let go: the section (with its subsections) moves where its drop line showed.
  /** @param {{ outline: import("./views.js").SectionLine[], cx: import("gpui-kit").Context }} params */
  handleSectionDrop({ outline, cx }) {
    if (!this.sectionDrag) return;
    const drop = this.sectionDrop(outline);
    const { sectionId } = this.sectionDrag;
    this.sectionDrag = null;
    const { viewId } = props().viewSheet;
    if (drop?.isMoved) saveAgentViews((views) => nestSection({ views, viewId, sectionId, parentId: drop.parentId, to: drop.to }));
    cx.notify();
  }

  // A section's row, indented by its depth: its grip (drag it to move the section with its
  // subsections; sideways to nest it), its color (a click or ↵ shows the colors to pick; ← / →
  // step through them), its name, add subsection (while there's room for one), delete. drop: the
  // drag's landing, for the drop line above or below it at its depth. dragged: the rows that move.
  /**
   * @param {any} t
   * @param {{ line: import("./views.js").SectionLine, index: number, count: number, drop: { slot: number, depth: number, isMoved: boolean } | null, dragged: Set<string>, sections: import("./views.js").AgentSection[] }} params
   */
  sectionRow(t, { line: { section, depth }, index, count, drop, dragged, sections }) {
    const input = this.sectionInputs.get(section.id);
    const isFocused = this.sheetFocus === section.id;
    const isColorOpen = this.colorOpen === section.id;
    const isGrabbed = this.sectionDrag?.isMoving && this.sectionDrag.sectionId === section.id;
    const isDragged = dragged.has(section.id);
    const isMoved = Boolean(drop?.isMoved);
    const canAdd = canAddSubsection({ sections, sectionId: section.id });
    const { viewId } = props().viewSheet;
    const stops = this.sectionStops.get(section.id);
    /** @param {string} color */
    const recolor = (color) => saveAgentViews((views) => updateSection({ views, viewId, sectionId: section.id, change: { color } }));
    const toggleColors = () => { this.colorOpen = isColorOpen ? null : section.id; };
    /** @param {any} el */
    const colorStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.color, onPress: toggleColors })
      .on_key_down((/** @type {import("gpui-kit").KeyEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (e.key !== "left" && e.key !== "right") return;
        cx.stop_propagation();
        recolor(getSectionColorStep({ color: section.color, step: e.key === "left" ? -1 : 1 }));
        cx.notify();
      }) : el);
    /** @param {any} el */
    const removeStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.remove, onPress: () => this.handleDeleteSection(section.id) }) : el);
    /** @param {any} el */
    const addChildStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.addChild, onPress: (cx) => this.handleAddSection(cx, section.id) }) : el);
    // The drop line starts at the depth the section would land at (the row's box isn't indented, its row is).
    const lineLeft = (drop?.depth ?? depth) * SHEET_SECTION_INDENT;
    const line = (/** @type {"top" | "bottom"} */ edge) => div().absolute().left(lineLeft).right(0).h(2).rounded(1).bg(t.accent)
      .when(edge === "top", (el) => el.top(-SECTION_ROW_GAP / 2 - 1))
      .when(edge === "bottom", (el) => el.bottom(-SECTION_ROW_GAP / 2 - 1));
    const row = h_flex().id(`sheet-section-${section.id}`).h(28).gap(6).items_center()
      .child(div().id(`sheet-grip-${section.id}`).w(12).h_full().flex_none().flex().items_center().justify_center()
        .text_size(12).text_color(isGrabbed ? t.accent : t.unknown).cursor_grab().tooltip("Drag to move · sideways to nest")
        .on_mouse_down("left", (e, cx) => {
          this.sectionDrag = { sectionId: section.id, startX: e.position.x, startY: e.position.y, dx: 0, dy: 0, isMoving: false };
          cx.stop_propagation();
        })
        .child("⠿"))
      .child(colorStop(div().id(`sheet-color-${section.id}`).size(18).flex_none().flex().items_center().justify_center().rounded(5)
        .cursor_pointer().hover((st) => st.bg(t.hover)).tooltip("Color · ← → to change")
        .on_click((_e, cx) => { toggleColors(); cx.notify(); })
        .child(div().size(10).rounded(5).bg(t[section.color] ?? t.unknown))))
      .child(h_flex().flex_1().min_w(0).h(26).px(8).items_center().rounded(6).border(1).border_color(isFocused ? t.accent : t.border).bg(t.background)
        .on_mouse_down("left", stop)
        .when(Boolean(input), (el) => el.child(Input.new(input).flex_1().text_size(12.5).text_color(t.foreground))))
      .when(canAdd, (el) => el.child(addChildStop(div().id(`sheet-add-child-${section.id}`).role("button").accessibility_label("Add subsection").tooltip("Add subsection")
        .size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.handleAddSection(cx, section.id); cx.notify(); })
        .child(svg(icon("plus")).size(13)))))
      // Room for the missing add subsection button, so the delete buttons line up.
      .when(!canAdd, (el) => el.child(div().size(22).flex_none()))
      .child(removeStop(div().id(`sheet-delete-${section.id}`).role("button").accessibility_label("Delete section").tooltip("Delete section")
        .size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.handleDeleteSection(section.id); cx.notify(); })
        .child(svg(icon("x")).size(13))));
    const colors = () => h_flex().pl(18 + depth * SHEET_SECTION_INDENT).gap(6).items_center()
      .children(SECTION_COLORS.map((color) => div().id(`sheet-pick-${section.id}-${color}`).size(18).flex().items_center().justify_center().rounded(5)
        .border(1).border_color(color === section.color ? t.accent : NO_RING).cursor_pointer().hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => {
          recolor(color);
          this.colorOpen = null;
          cx.notify();
        })
        .child(div().size(10).rounded(5).bg(t[color]))));
    return v_flex().id(`sheet-row-${section.id}`).relative().gap(4)
      .on_size_change((size) => { this.sectionHeights.set(section.id, size.height / zoom()); })
      .when(isDragged, (el) => el.opacity(DRAGGED_OPACITY))
      .child(row.pl(depth * SHEET_SECTION_INDENT))
      .when(isColorOpen, (el) => el.child(colors()))
      .when(isMoved && drop.slot === index, (el) => el.child(line("top")))
      .when(isMoved && drop.slot === count && index === count - 1, (el) => el.child(line("bottom")));
  }

  /** @param {any} t */
  renderViewSheet(t) {
    const { viewId } = props().viewSheet;
    const view = agentViews().find((v) => v.id === viewId);
    if (!view) return div();
    /** @param {boolean} isBack @param {import("gpui-kit").Context} cx */
    const handleTab = (isBack, cx) => { this.moveSheetFocus({ sections: view.sections, isBack }); cx.notify(); };
    /** @param {number} step @param {import("gpui-kit").Context} cx */
    const handleMove = (step, cx) => { this.handleMoveSection(step); cx.notify(); };
    /** @param {-1 | 1} step @param {import("gpui-kit").Context} cx */
    const handleIndent = (step, cx) => { this.handleIndentSection(step); cx.notify(); };
    const outline = getSectionOutline(view.sections);
    const drop = this.sectionDrop(outline);
    const drag = this.sectionDrag;
    const dragged = new Set(drag?.isMoving ? getSectionSubtreeIds({ sections: view.sections, sectionId: drag.sectionId }) : []);
    return v_flex().id("view-sheet").w_full().p(16).gap(12).bg(t.popover).text_size(12.5)
      .key_context(VIEW_SHEET_CONTEXT)
      .on_window_mouse_move((e, cx) => this.handleSectionDragMove(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.handleSectionDrop({ outline, cx }))
      // Esc during a drag drops it where it started, during the delete question cancels it; otherwise it closes the sheet.
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.sectionDrag) this.sectionDrag = null;
        else if (this.isConfirmingDelete || this.deletingSectionId) this.handleCancelDelete();
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .when(Boolean(this.sectionDrag?.isMoving), (el) => el.cursor_grabbing())
      .on_action("sheet-next", (_e, cx) => handleTab(false, cx))
      .on_action("sheet-prev", (_e, cx) => handleTab(true, cx))
      .on_action("sheet-up", (_e, cx) => handleMove(-1, cx))
      .on_action("sheet-down", (_e, cx) => handleMove(1, cx))
      .on_action("sheet-indent", (_e, cx) => handleIndent(1, cx))
      .on_action("sheet-outdent", (_e, cx) => handleIndent(-1, cx))
      .child(this.boxHeader(t, { title: "Edit view", mark: svg(icon("pen")).size(14).flex_none().text_color(t.dim) }))
      .child(this.field(t, { label: "View name", hint: "", input: this.viewNameInput, isFocused: this.sheetFocus === "view" }))
      .child(v_flex().gap(4)
        .child(h_flex().justify_between().text_size(10.5).text_color(t.dim).child("Sections").child("⌥↑↓ move · ⌘] ⌘[ nest"))
        .children(outline.map((line, index) => this.sectionRow(t, { line, index, count: outline.length, drop, dragged, sections: view.sections })))
        .child(this.sheetButton(t, { id: "sheet-add", handle: this.sheetStops.add, onPress: (cx) => this.handleAddSection(cx) })
          .self_start().text_color(t.dim).hover((st) => st.text_color(t.foreground))
          .child(svg(icon("plus")).size(13)).child("Add section")))
      .child(this.deletingSectionId ? this.deleteSectionQuestion(t, this.deletingSectionId)
        : this.isConfirmingDelete ? this.deleteViewQuestion(t, viewId) : h_flex().mt(2).gap(6).items_center()
        .child(this.sheetButton(t, { id: "sheet-delete-view", handle: this.sheetStops.deleteView, onPress: () => this.handleDeleteView() })
          .text_color(t.blocked).hover((st) => st.opacity(0.8)).child("Delete view"))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child("tab next field · esc close"))
        .child(this.sheetButton(t, { id: "sheet-done", handle: this.sheetStops.done, onPress: () => closeOverlay(props().overlay) })
          .font_medium().bg(t.solid).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Done")));
  }

  // The sheet's footer while deleting a section with subsections asks: the question, Cancel and Delete.
  /** @param {any} t @param {string} sectionId */
  deleteSectionQuestion(t, sectionId) {
    // Its subsections went another way meanwhile: no more to ask.
    if (!this.sheetSections().some((s) => s.id === sectionId)) this.deletingSectionId = null;
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(getDeleteSectionPrompt(this.sectionDeleteCounts(sectionId))))
      .child(this.sheetButton(t, { id: "sheet-cancel-delete", handle: this.sheetStops.cancelDelete, onPress: () => this.handleCancelDelete() })
        .text_color(t.dim).hover((st) => st.text_color(t.foreground)).child("Cancel"))
      .child(this.sheetButton(t, { id: "sheet-confirm-delete", handle: this.sheetStops.confirmDelete, onPress: () => this.deleteSectionNow(sectionId) })
        .font_medium().bg(t.blocked).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Delete"));
  }

  // The sheet's footer while Delete view asks: the question, Cancel and Delete.
  /** @param {any} t @param {string} viewId */
  deleteViewQuestion(t, viewId) {
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(getDeleteViewPrompt({ agentCount: this.viewAgentCount(viewId) })))
      .child(this.sheetButton(t, { id: "sheet-cancel-delete", handle: this.sheetStops.cancelDelete, onPress: () => this.handleCancelDelete() })
        .text_color(t.dim).hover((st) => st.text_color(t.foreground)).child("Cancel"))
      .child(this.sheetButton(t, { id: "sheet-confirm-delete", handle: this.sheetStops.confirmDelete, onPress: () => this.handleConfirmDelete() })
        .font_medium().bg(t.blocked).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Delete"));
  }
}
