// The popups' menus: the view menu, an agent's, a closed agent's and a group's menu, Close all's
// question, the Move to section picker and the rename box. Mixed into the Agents view (main.js).

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState } from "gpui-base";
import { focused, run, setShared, openOverlay, closeOverlay, props } from "herdr";
import { listAgents, listTerminals } from "./live.js";
import { getCustomViewId, getViewChoices, AGENTS_LAYOUT_STORE } from "./groupAgents.js";
import { addSection, getCloseAllPrompt, getPlaceMenuItems, getSectionChoices } from "./views.js";
import { AGENT_NAME_LABEL } from "./names.js";
import { getMenuStep } from "./newAgent.js";
import { MONO_FONT, icon, isLocal, request, readModel, stop } from "./common.js";
import { getMenuAgent } from "./menuAgent.js";
import { MENU_ROW, getMenuBox, VIEW_MENU_ROW, VIEW_MENU_PAD, VIEW_MENU_INSET, SECTION_PICKER_BOX, VIEW_SHEET_BOX } from "./menuBoxes.js";
import { agentViews, saveAgentViews, newViewPartId, currentLayout, isPinnable } from "./viewStore.js";

// Close all's question: a line and its buttons.
const CLOSE_ALL_BOX = getMenuBox({ rows: 2, lines: 0 });
// A subsection's indent in the picker (px).
const PICKER_SECTION_INDENT = 12;
// Copy session id shows its first characters.
const SHORT_SESSION = 8;

// Closes an agent: its pane, or a sub-agent without one, its terminal.
const closeAgent = (a) => (a.pane ? run("pane.close", { pane: a.pane }) : run("terminal.kill", { terminal: a.address }));

export class MenusMethods {
  // ── Popups ──

  // The view menu, as the Omnia panel's menus: a titled list, a check on the current view; the
  // built-in views, then a line, the custom views (each with a pen that opens its Edit view sheet)
  // and "+ New view…"; then Recently closed and Collapse all, which the list runs (request).
  // ⌃1 to ⌃9 pick a view while it is open.
  renderViewMenu(t) {
    const current = currentLayout();
    const choices = getViewChoices(agentViews());
    const { isClosed = false, canFold = false, isAllFolded = false } = typeof props().viewMenu === "object" ? props().viewMenu : {};
    const pick = (id) => { setShared(AGENTS_LAYOUT_STORE, id); closeOverlay(props().overlay); };
    /** @param {Record<string, unknown>} action */
    const send = (action) => { closeOverlay(props().overlay); request(action); };
    const handleNewView = () => send({ kind: "editView", viewId: null });
    const title = (/** @type {string} */ text) => div().px(VIEW_MENU_INSET).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).child(text);
    const shortcutEl = (/** @type {number} */ n) => div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(`⌃${n}`);
    /** @param {{ id: string, label: string, mark: any, shortcut: number | null, onPick: () => void, trail?: any }} params */
    const item = ({ id, label, mark, shortcut, onPick, trail = null }) => h_flex().id(id).h(VIEW_MENU_ROW).px(VIEW_MENU_INSET).gap(8).items_center().rounded(5).text_color(t.foreground)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(onPick)
      .child(h_flex().w(14).flex_none().justify_center().when(Boolean(mark), (el) => el.child(mark)))
      .child(div().flex_1().truncate().child(label))
      .when(Boolean(trail), (el) => el.child(trail))
      .when(shortcut !== null, (el) => el.child(shortcutEl(/** @type {number} */ (shortcut))));
    /** @param {ReturnType<typeof getViewChoices>[number]} c */
    const choiceItem = (c) => item({
      id: `view-${c.id}`, label: c.label, shortcut: c.shortcut, onPick: () => pick(c.id),
      mark: c.id === current ? svg(icon("tick")).size(13).text_color(t.accent) : null,
      trail: c.isCustom ? editButton(c.id) : null,
    });
    // A custom view's pen: its Edit view sheet, without picking the view.
    const editButton = (/** @type {string} */ layoutId) => div().id(`view-edit-${layoutId}`).size(20).flex_none().flex().items_center().justify_center()
      .rounded(4).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.border).text_color(t.foreground)).tooltip("Edit view")
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); send({ kind: "editView", viewId: getCustomViewId(/** @type {any} */ (layoutId)) }); })
      .child(svg(icon("pen")).size(12));
    const line = () => div().mx(VIEW_MENU_INSET - 1).my(4).h(1).bg(t.border);
    return v_flex().id("view-menu").track_focus(this.handle).w_full().p(VIEW_MENU_PAD).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        const n = Number(e.key);
        const choice = choices.find((c) => c.shortcut === n);
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (choice) pick(choice.id);
        cx.stop_propagation();
      })
      .child(title("Group agents"))
      .children(choices.filter((c) => !c.isCustom).map(choiceItem))
      .child(line())
      .children(choices.filter((c) => c.isCustom).map(choiceItem))
      .child(item({ id: "view-new", label: "New view…", shortcut: null, onPick: handleNewView, mark: svg(icon("plus")).size(13).text_color(t.dim) }))
      .child(line())
      .child(item({ id: "view-closed", label: isClosed ? "Back to the agents" : "Recently closed", shortcut: null, mark: svg(icon("clock")).size(13).text_color(isClosed ? t.accent : t.dim),
        onPick: () => send({ kind: "closedView", isOn: !isClosed }) }))
      .when(canFold, (el) => el.child(item({ id: "view-fold-all", label: isAllFolded ? "Expand all" : "Collapse all", shortcut: null,
        mark: svg(icon(isAllFolded ? "unfold-all" : "fold-all")).size(13).text_color(t.dim), onPick: () => send({ kind: "foldAll" }) })));
  }

  // A right-click menu's item: its icon, its label; isApart puts a line above it.
  /** @param {any} t @param {{ id: string, label: string, iconName: string, onPick: (cx: any) => void, isApart?: boolean, trail?: string | null }} item */
  menuItem(t, { id, label, iconName, onPick, isApart = false, trail = null }) {
    return v_flex()
      .when(isApart, (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
      .child(h_flex().id(`menu-${id}`).h(28).px(8).gap(8).rounded(5).items_center()
        .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { closeOverlay(props().overlay); onPick(cx); })
        .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(iconName)).size(13).text_color(t.dim)))
        .child(div().flex_1().truncate().child(label))
        .when(Boolean(trail), (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(trail ?? ""))));
  }

  // The agent menu's New agent… row: a lead on this computer with a space (openAgentMenu sizes the
  // box by it too).
  /** @param {import("./menuAgent.js").MenuAgent | null} a @param {any} [model] */
  isMenuLead(a, model = readModel({ isCollapsed: false })) {
    return Boolean(a) && model.leads.some((/** @type {any} */ l) => l.address === a.address) && isLocal(a.address) && a.space !== null;
  }

  // Right-click on an agent: New agent (a lead: one under it), Rename, Pin (By status only) and Close.
  renderMenu(t) {
    const model = readModel({ isCollapsed: false });
    const a = getMenuAgent({ agents: listAgents(), terminals: listTerminals(), address: props().agentMenu.address });
    if (!a) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That agent is gone.");
    const isLead = this.isMenuLead(a, model);
    return v_flex().id("agent-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .when(isLead, (el) => el.child(this.menuItem(t, { id: "new-child", label: "New agent…", iconName: "plus",
        onPick: () => this.openNewAgent({ space: a.space, lead: a.address }) })))
      .child(this.menuItem(t, { id: "rename", label: "Rename…", iconName: "pen", isApart: isLead, onPick: () => this.openRename(a.address) }))
      .when(getCustomViewId(currentLayout()) !== null, (el) => el.child(this.menuItem(t, { id: "move-to-section", label: "Move to section", iconName: "view",
        onPick: () => this.openSectionPicker({ address: a.address, isCentered: false }) })))
      .when(isPinnable(), (el) => el.child(this.menuItem(t, { id: "pin", label: a.pinned ? "Unpin" : "Pin to the top", iconName: "pin",
        onPick: () => run("terminal.pin", { terminal: a.address, pinned: !a.pinned }) })))
      .child(this.menuItem(t, { id: "close", label: "Close", iconName: "x", isApart: true, onPick: () => closeAgent(a) }));
  }

  // Right-click on a closed row: Reopen (a lead: all, or only the lead), Copy session id, Remove
  // from list. The list copy does the work (request): this popup closes first.
  /** @param {any} t */
  renderClosedMenu(t) {
    const { address, session, count } = props().closedMenu;
    const isTeam = count > 1;
    return v_flex().id("closed-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .child(this.menuItem(t, { id: "reopen", label: isTeam ? `Reopen all ${count}` : "Reopen", iconName: "retry",
        onPick: () => request({ kind: "reopenClosed", address, scope: "all" }) }))
      .when(isTeam, (el) => el.child(this.menuItem(t, { id: "reopen-lead", label: "Reopen only the lead", iconName: "crown",
        onPick: () => request({ kind: "reopenClosed", address, scope: "one" }) })))
      .child(this.menuItem(t, { id: "copy-session", label: "Copy session id", iconName: "copy", isApart: true, trail: session.slice(0, SHORT_SESSION),
        onPick: (cx) => cx.write_to_clipboard(session) }))
      .child(this.menuItem(t, { id: "remove", label: "Remove from list", iconName: "x",
        onPick: () => request({ kind: "hideClosed", session }) }));
  }

  // Right-click on a space's or machine's header: New agent there; a space also New tab and Close
  // space (the Spaces list's space menu's order). On a
  // custom view's header or a section's (place): New agent… that lands there, New section and
  // Close all… (asks first, closeAll).
  /** @param {any} t */
  renderGroupMenu(t) {
    const { space, machine, place = null, agents: toClose = [], newSection = null } = props().groupMenu;
    if (place) {
      const items = getPlaceMenuItems({ sectionId: place.sectionId, agentCount: toClose.length, newSection });
      const firstApart = items.find((item) => item === "deleteSection" || item === "closeAll");
      /** @param {ReturnType<typeof getPlaceMenuItems>[number]} item */
      const itemOf = (item) => {
        const isApart = item === firstApart;
        switch (item) {
          case "newAgent": return this.menuItem(t, { id: "new", label: "New agent…", iconName: "plus", onPick: () => this.openNewAgent({ space: focused()?.space ?? null, place }) });
          case "newSection": return this.menuItem(t, { id: "new-section", label: "New section", iconName: "view",
            onPick: () => this.addSectionFromMenu({ viewId: place.viewId, parentId: newSection?.parentId ?? null }) });
          case "deleteSection": return this.menuItem(t, { id: "delete-section", label: "Delete section…", iconName: "x", isApart,
            onPick: () => openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId: place.viewId, focusSectionId: null, deleteSectionId: place.sectionId } } }) });
          case "closeAll": return this.menuItem(t, { id: "close-all", label: "Close all…", iconName: "x", isApart, trail: String(toClose.length),
            onPick: () => openOverlay({ mod: "gh44-agents", kind: "popup", ...CLOSE_ALL_BOX, props: { closeAll: { agents: toClose } } }) });
          default: {
            /** @type {never} */
            const unknownItem = item;
            return unknownItem;
          }
        }
      };
      return v_flex().id("group-menu").w_full().p(4).bg(t.popover).text_size(12.5).children(items.map(itemOf));
    }
    return v_flex().id("group-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .child(this.menuItem(t, { id: "new", label: "New agent…", iconName: "plus",
        onPick: () => this.openNewAgent(space ? { space, trigger: "spaceMenu" } : { machine }) }))
      .when(Boolean(space), (el) => el.child(this.menuItem(t, { id: "new-tab", label: "New tab", iconName: "plus",
        onPick: () => run("tab.new", { space }) })))
      .when(Boolean(space), (el) => el.child(this.menuItem(t, { id: "close-space", label: "Close space", iconName: "x", isApart: true,
        onPick: () => run("space.close", { id: space }) })));
  }

  // New section from a view's or section's menu: the + button's new section (addSection), then the
  // Edit view sheet with its name field focused.
  /** @param {{ viewId: string, parentId: string | null }} params */
  addSectionFromMenu({ viewId, parentId }) {
    const sectionId = newViewPartId("s");
    saveAgentViews((views) => addSection({ views, viewId, sectionId, parentId }));
    openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId, focusSectionId: sectionId } } });
  }

  // Close all's question: how many agents close, Cancel and Close (↵ closes, Esc cancels). Each
  // closes like an agent menu's Close; one gone meanwhile is skipped.
  /** @param {any} t */
  renderCloseAll(t) {
    const { agents: toClose } = props().closeAll;
    const handleCancel = () => closeOverlay(props().overlay);
    const handleClose = () => {
      const byAddress = new Map(readModel({ isCollapsed: false }).list.map((a) => [a.address, a]));
      for (const address of toClose) {
        const a = byAddress.get(address);
        if (a) void closeAgent(a);
      }
      closeOverlay(props().overlay);
    };
    return v_flex().id("close-all").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        cx.stop_propagation();
        if (e.key === "escape") handleCancel();
        else if (e.key === "enter") handleClose();
      })
      .child(h_flex().h(MENU_ROW).px(8).items_center().text_color(t.foreground).child(div().min_w(0).truncate().child(getCloseAllPrompt({ agentCount: toClose.length }))))
      .child(h_flex().h(MENU_ROW).px(4).gap(6).items_center().justify_end()
        .child(div().id("close-all-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(handleCancel).child("Cancel"))
        .child(div().id("close-all-confirm").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
          .bg(t.blocked).text_color(t.solid_foreground).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(handleClose).child("Close")));
  }

  // ── The Move to section picker ──
  // ↑↓ move the highlight, ↵ picks (the agent goes last there), ⌥↑ / ⌥↓ move the agent within its
  // section, Esc closes. The moves go to the list via request().

  /** @param {import("gpui-kit").Context} cx */
  initSectionPicker(cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    /** @type {number | null} The highlighted choice; null: the current one. */
    this.pickIndex = null;
  }

  /** @param {any} t */
  renderSectionPicker(t) {
    const { address, viewId } = props().sectionPicker;
    const view = agentViews().find((v) => v.id === viewId);
    const model = readModel({ isCollapsed: false });
    if (!view) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That view is gone.");
    const choices = getSectionChoices({ view, labels: model.labelsOf.get(address) });
    const picked = Math.min(this.pickIndex ?? choices.findIndex((c) => c.isCurrent), choices.length - 1);
    /** @param {string | null} sectionId */
    const pick = (sectionId) => { request({ kind: "moveToSection", agent: address, sectionId }); closeOverlay(props().overlay); };
    return v_flex().id("section-picker").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        cx.stop_propagation();
        const isArrow = e.key === "up" || e.key === "down";
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (isArrow && e.modifiers.alt) request({ kind: "nudgeInSection", agent: address, step: e.key === "up" ? -1 : 1 });
        else if (isArrow) { this.pickIndex = getMenuStep({ index: picked, step: e.key === "up" ? -1 : 1, count: choices.length }); cx.notify(); }
        else if (e.key === "enter") pick(choices[picked]?.sectionId ?? null);
      })
      .child(div().px(8).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).truncate().child(`Move ${this.nameOf(model, address)} to`))
      .children(choices.map((c, i) => h_flex().id(`pick-section-${c.sectionId ?? "unsorted"}`).h(SECTION_PICKER_BOX.row).px(8).gap(8).items_center().rounded(5)
        .text_color(t.foreground).cursor_pointer().when(i === picked, (el) => el.bg(t.hover)).hover((st) => st.bg(t.hover))
        .on_click(() => pick(c.sectionId))
        .child(h_flex().w(14).flex_none().justify_center().when(c.isCurrent, (el) => el.child(svg(icon("tick")).size(13).text_color(t.accent))))
        .when(c.depth > 0, (el) => el.child(div().w(c.depth * PICKER_SECTION_INDENT).flex_none()))
        .child(div().size(8).rounded(4).flex_none().when(Boolean(c.color), (el) => el.bg(t[c.color] ?? t.unknown)))
        .child(div().flex_1().min_w(0).truncate().when(c.sectionId === null, (el) => el.text_color(t.dim)).child(c.name))))
      .child(div().px(8).pt(4).pb(2).text_size(10).text_color(t.dim).child("↑↓ move · ↵ pick · ⌥↑↓ reorder · esc close"));
  }

  // The rename box: the machine name box's look, one name field.
  initRename({ address }) {
    const model = readModel({ isCollapsed: false });
    const a = model.list.find((x) => x.address === address);
    this.nameInput = InputState.new({ placeholder: a ? model.autoWords(a) : "Name" });
    this.nameInput.set_value(model.labelsOf.get(address)?.[AGENT_NAME_LABEL] ?? "");
    this.nameInput.on("change", (_e, cx) => cx.notify());
    this.nameInput.on("submit", () => this.handleRename());
    this.nameInput.focus();
  }

  // Empty name: its own title again.
  handleRename() {
    request({ kind: "rename", address: props().renameAgent.address, name: this.nameInput.value() });
    closeOverlay(props().overlay);
  }

  renderRename(t) {
    const { address } = props().renameAgent;
    return v_flex().id("rename-agent").size_full().p(14).gap(12).bg(t.popover).text_size(12.5)
      .child(this.boxHeader(t, { title: "Rename agent" }))
      .child(this.field(t, { label: "Agent name", hint: address, input: this.nameInput }))
      .child(div().flex_1())
      .child(this.boxFooter(t, { hint: "↵ save · esc cancel", label: "Save", onSave: () => this.handleRename() }));
  }
}
