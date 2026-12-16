// Omnia panel: GitHub PRs of the current repo and Linear issues, with filters
// and a split button that starts a gh44 skill in a new Claude tab.
// The same mod opened as a popup (props().menu) draws the dropdown menus.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, ScrollHandle, HoverCard } from "gpui-base";
import { theme, settings, run, spaces, shared, setShared, props, checking, nextCommand, notify } from "herdr";
import { filterPullRequests, filterIssues, getPullRequestGroup, PULL_REQUEST_GROUPS } from "./filters.js";
import { PAGE_SIZE } from "./github.js";
import { loadGithubLogin, findAgentFor, runInAgent } from "./data.js";
import {
  NOTHING_MATCHES, CLEAR_FILTERS, icon, palette, stop, holderLook, splitButtonLook, selectedRowLook, isNeutralTone, MONO_FONT, GUTTER, HOLDER_WIDTH, ACTION_COLUMN_WIDTH, SPLIT_BUTTON_HEIGHT, SPINNER_ICON, SPINNER_PERIOD_MS,
  DISABLED_OPACITY, themeColors,
} from "./ui.js";
import { findSpaceOnBranch, focusAgent } from "./actions.js";
import { SettingsView, SETTINGS_DIALOG, openSettingsDialog } from "./settings-view.js";
import { getFittingCount, getChipWidth, getMetaTextWidth, doTabsFit, CHIP_MAX_WIDTH } from "./label-fit.js";
import { getRowAction, getPullRequestFacts, getFactParts, getPullRequestLinks } from "./row-action.js";
import { RowDetailsDialog, ROW_DETAILS_DIALOG } from "./row-details.js";
import { CaseEditorDialog, CASE_EDITOR_DIALOG, openCaseEditor } from "./case-editor.js";
import { Gh44Dialog, GH44_DIALOG } from "./gh44-dialog.js";
import { OmniaIconsDialog, OMNIA_ICONS_DIALOG } from "./omnia-icons-dialog.js";
import { familyIcon, isOmniaIconsShown } from "./crewIcon.js";
import { AVATAR_SIZE, personChip } from "./avatars.js";
import { OncallTextDialog, ONCALL_TEXT_DIALOG } from "./oncall/text-dialog.js";
import { OncallTriageDialog, ONCALL_TRIAGE_DIALOG } from "./oncall/triage-dialog.js";
import { resumeOncall, loadReport } from "./oncall/client.js";
import { OncallView, ReportView } from "./oncall/view.js";
import { ContextView } from "./context/view.js";
import { ReviewView, ReviewDialog, REVIEW_DIALOG, getNewColor } from "./review/index.js";
import { toAgentCommand } from "./context/state.js";
import { findActiveSet, getFilterChips } from "./saved-filters.js";
import { FilterSavePopup } from "./filter-save-popup.js";
import { button } from "./controls.js";
import {
  getGithubSituation, getLinearSituation,
  getKeySkills, getIssueStage, shortSkill, hasNoDefaults, getShownTab, getTabOrder, getNumberKeyTab, isTabShown, moveTab,
  withStartCollapsed, NUDGE_ENTRY,
  getCaseMatchRefs,
} from "./settings.js";
import {
  PanelDataMethods, STORE, cache, cacheSet, countPicked, currentFolder, currentTab, defaultsFor, getFilters, getPanelSettings, getRole, getRowSkills, getSavedSets, inflight,
  isCollapsed, loadFocusedRepo, patchFilters, patchSettings, readPanelSettings, repoUsers, saveSkills, session, setFrame, tabOfStore, toRowAgent, toggleCollapsed,
} from "./panel-data.js";
import { CommandMethods, pending, preparing, runSetupStep } from "./commands.js";
import { MenuViewMethods, PICK_KEYS, SAVED_FIELD, openMenu, openSelect, pressMenuButton } from "./menu-view.js";
import { CleanupMethods } from "./cleanup.js";
import { GithubViewMethods, PR_GROUP_GLYPH } from "./github-view.js";
import { LinearViewMethods, STAGE_STATUS } from "./linear-view.js";
import { mixMethods } from "./mixins.js";
import { moveLegacyStores } from "./legacy-stores.js";

// A strip button's main part: a row's main action, dimmed and not clickable when isDisabled.
/** @typedef {ReturnType<Hub["primaryFor"]> & { isDisabled?: boolean }} StripPrimary */
// A strip's bulk selection (the On-call list): its holder shows a checkbox while isBoxShown, and
// onClick gets a click first; it returns true when the click changed the selection.
/**
 * @typedef {{ isSelected: boolean, isBoxShown: boolean,
 *   onClick: (params: { modifiers: import("gpui-kit").Modifiers, isOnBox: boolean }) => boolean,
 *   onHover: (params: { isHovered: boolean, cx: import("gpui-kit").Context }) => void }} StripSelect
 */

const TICK_MS = 1000;
// The scope picker in the search box: a long saved set name truncates instead of squeezing the search.
const SCOPE_PICKER_MAX_WIDTH = 150;
const SKELETON_ROWS = 4;
const SKELETON_PULSE_MS = 1200;
// A skeleton strip's title and meta bars, as a share of the strip's text column, and its button's width.
const SKELETON_TITLE_PERCENT = 70;
const SKELETON_META_PERCENT = 40;
const SKELETON_BUTTON_WIDTH = 84;

const STRIP_MIN_HEIGHT = 46;
const IDLE_RING_SIZE = 8;
const HOLDER_GLYPH_SIZE = 13;
// The checkbox that takes the holder glyph's slot while rows are picked.
const HOLDER_BOX_SIZE = 15;
const TAB_BAR_HEIGHT = 42;
// The refresh and settings buttons in the tab bar.
const BAR_BUTTON_SIZE = 28;
// The search box: the scope picker, the search and Filters share its height.
const SEARCH_HEIGHT = 28;
// A filter chip under the search box, and a meta chip on a strip.
const CHIP_HEIGHT = 20;
// A row's corner radius.
const STRIP_RADIUS = 6;
// Every block's left edge: rows, group headers, notes, the search block, the first tab's underline.
const EDGE = GUTTER - 4;
// A tab's own side padding; the tab bar starts that much before EDGE, so the underline lines up.
const TAB_PADDING = 4;
// The tab bar's width outside the tab list: side padding, refresh and settings and the gaps.
// A window-px size in the px a script writes (on_size_change reports window px).
/** @param {number} px */
const toLogicalPx = (px) => Math.floor(px / (Number(settings().zoom) || 1));
const TAB_BAR_CHROME = (EDGE - TAB_PADDING) + EDGE + 2 * BAR_BUTTON_SIZE + 2 * 2;
// A strip's labels that don't fit on its meta line show in a card on hover.
const HOVER_CARD_WIDTH = 300;
// A label chip's color dot and the gap after it; an avatar chip's gap after the picture.
const LABEL_DOT_WIDTH = 11;
const AVATAR_CHIP_GAP = 4;
// The extra space between the plain meta text and the first label chip.
const LABELS_GAP = 4;
const HOVER_CARD_DELAY_MS = 200;

// The groups set to start collapsed are collapsed once per app run.
let hasAppliedStartCollapsed = false;
// The hub.* keys move to omnia.* once per app run.
let hasMovedLegacyStores = false;

// On-call was on when Herdr last closed: its service is started again once per app run.
let hasResumedOncall = false;

// Why an Overview row's skill was not sent to its agent, for its toast.
/** @param {"badSkill" | "badRef"} reason */
const getRefusalText = (reason) => {
  switch (reason) {
    case "badSkill": return "Its skill name is not one a slash command takes.";
    case "badRef": return "Its link is not a GitHub PR or a ticket ID.";
    default: {
      /** @type {never} */
      const unknownReason = reason;
      return unknownReason;
    }
  }
};

// Why nothing reached the agent, for its toast.
/** @param {{ reason: import("./context/state.js").SendFailureReason, message: string }} params */
const getSendFailureText = ({ reason, message }) => {
  switch (reason) {
    case "blocked": return "The agent is waiting for you; answer it first.";
    case "notFound": return "Its terminal is gone.";
    case "failed": return message;
    default: {
      /** @type {never} */
      const unknownReason = reason;
      return unknownReason;
    }
  }
};

/** @param {string} store */
const savedSetGroups = (store) => {
  const sets = getSavedSets(store);
  return sets.length ? [{ title: "Saved", field: SAVED_FIELD, isMulti: false, options: sets.map((set) => ({ value: set.id, label: set.name })) }] : [];
};

/** @typedef {import("./panel-data.js").PullRequestItem} PullRequestItem */
/** @typedef {import("./panel-data.js").IssueItem} IssueItem */
// The panel with the methods copied onto Hub from the files at the bottom of this one.
/** @typedef {Hub & PanelDataMethods & CommandMethods & MenuViewMethods & CleanupMethods & GithubViewMethods & LinearViewMethods} Panel */

export default class Hub extends View {
  init(_props, cx) {
    // Before any copy reads a store, the first one moves the hub.* keys older versions saved.
    // Not in herdr-app check, which runs init for real while the running panel still reads them.
    if (!hasMovedLegacyStores && !checking()) {
      hasMovedLegacyStores = true;
      moveLegacyStores({ read: shared, write: setShared });
    }
    if (props()?.dialog === SETTINGS_DIALOG) {
      this.isSettingsDialog = true;
      // The panel's focused repo: its skills load here, and reloadRepoSkills keeps them.
      session.repo = { id: props().repo?.id ?? null, folder: props().repo?.folder ?? null, name: null, skills: null };
      this.settingsView = this.makeSettingsView({ isPanel: false });
      this.settingsView.open({ cx, section: props().section, scrollTo: props().scrollTo });
      // The dialog takes the keyboard, so Esc reaches its root.
      this.dialogHandle = cx.focus_handle();
      this.dialogHandle.focus();
      return;
    }
    if (props()?.dialog === GH44_DIALOG) {
      this.gh44Dialog = new Gh44Dialog({ cx, getSettings: readPanelSettings, patchSettings });
      return;
    }
    if (props()?.dialog === OMNIA_ICONS_DIALOG) {
      this.omniaIconsDialog = new OmniaIconsDialog();
      return;
    }
    if (props()?.dialog === REVIEW_DIALOG) {
      this.reviewDialog = new ReviewDialog({ cx });
      return;
    }
    if (props()?.dialog === ONCALL_TEXT_DIALOG) {
      this.oncallTextDialog = new OncallTextDialog({ cx, field: props().field });
      return;
    }
    if (props()?.dialog === ONCALL_TRIAGE_DIALOG) {
      this.oncallTriageDialog = new OncallTriageDialog({ cx, openSelect });
      return;
    }
    if (props()?.dialog === CASE_EDITOR_DIALOG) {
      this.caseEditorDialog = new CaseEditorDialog({
        cx, editor: props().editor, getSettings: readPanelSettings, getRowSkills, getSession: () => session, saveSkills, getRole, openSelect,
      });
      return;
    }
    if (props()?.dialog === ROW_DETAILS_DIALOG) {
      /** @type {import("./row-details.js").RowDetailsProps} */
      const details = props().details;
      this.rowDetailsDialog = new RowDetailsDialog({
        cx, details,
        onRunMain: () => { pending.rowRun = { tab: details.listTab ?? details.tab, rowId: details.rowId }; run("gh44-omnia.row-run"); },
        onEditCase: () => { pending.caseEdit = { tab: details.tab, situation: details.situation }; run("gh44-omnia.edit-case"); },
        loadReport,
      });
      return;
    }
    if (props()?.saveFilters) {
      this.filterSavePopup = new FilterSavePopup({ request: props().saveFilters });
      return;
    }
    if (props()?.report) {
      this.reportView = new ReportView(props().report);
      if (!checking()) this.reportView.load(cx, loadReport);
      return;
    }
    if (props()?.menu) {
      this.isMenu = true;
      this.expanded = null;
      this.menuSearch = InputState.new({ placeholder: "Search" });
      this.menuSearch.on("change", (_e, cx) => {
        this.handleMenuSearchChange();
        cx.notify();
      });
      this.menuItems = [];
      const isKeyboardMenu = Boolean(props().menu.skills || props().menu.isFilterList);
      this.resetMenuStep();
      this.menuListOffset = 0;
      this.menuHandle = cx.focus_handle();
      cx.bind_keys(PICK_KEYS);
      this.menuScroll = ScrollHandle.new();
      this.optionScroll = ScrollHandle.new();
      // Without a search box to type in, the menu itself takes the keyboard for ↑/↓/↵.
      if (isKeyboardMenu) this.menuHandle.focus();
      else this.menuSearch.focus();
      // What was picked when the menu opened goes first; the order stays put while clicking.
      const menu = props().menu;
      this.pinned = new Set((menu.groups ?? []).flatMap((def) => [].concat(getFilters(menu.store)[def.field]).map((v) => `${def.field}:${v}`)));
      return;
    }
    // A header tab pressed (and, once moved onto another tab, dragged) and where it would land.
    /** @type {{ tab: import("./settings.js").PanelTab, to: number | null, isMoved: boolean } | null} */
    this.tabDrag = null;
    this.selected = { github: null, linear: null, oncall: null, context: null, review: null };
    // Each strip's free width on its meta line for labels, measured after layout.
    /** @type {Map<string, number>} */
    this.metaWidths = new Map();
    // The header tab list's width, measured after layout: tabs that don't fit show only their icon.
    /** @type {number | null} */
    this.tabListWidth = null;
    // The shown tab each list last followed, and a row to scroll to once it is laid out.
    this.followedTab = { github: undefined, linear: undefined };
    this.scrollToRow = { github: null, linear: null };
    // Overview's rows (context/view.js) are its PRs, ticket, Slack threads and docs.
    this.visible = { github: [], linear: [], oncall: [], context: [], review: [] };
    this.isSearchFocused = false;
    this.isShowingReviewed = false;
    this.folder = undefined;
    this.githubKey = null;
    this.linearKey = null;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.committedSearch = "";
    this.searchChangedAt = 0;
    // The PR search runs on GitHub: after a pause in typing, or at once on Enter or leaving the box.
    this.githubSearch = this.createSearch({
      placeholder: "Search titles or #number",
      onChange: () => { this.searchChangedAt = Date.now(); },
      onCommit: (cx) => { this.searchChangedAt = 0; this.tick(cx); },
    });
    this.lastGithub = null;
    // The Linear list shown last, kept while a new filter loads.
    this.lastLinear = null;
    this.linearSearch = this.createSearch({ placeholder: "Search ID or title" });
    this.oncallView = new OncallView({ hub: this });
    this.contextView = new ContextView({ hub: this });
    this.reviewView = new ReviewView({ hub: this });
    this.settingsView = this.makeSettingsView({ isPanel: true });
    if (checking()) return;
    if (!hasAppliedStartCollapsed) {
      hasAppliedStartCollapsed = true;
      setShared(STORE.collapsed, withStartCollapsed({ collapsed: shared(STORE.collapsed), startCollapsed: getPanelSettings().startCollapsed }));
    }
    this.settingsView.loadSkillList(cx);
    // Answers setup.sh left before the panel started.
    cx.spawn(async (/** @type {import("gpui-kit").Context} */ cx) => { await runSetupStep("apply"); cx.notify(); });
    this.settingsView.omniaUpdate.start(cx);
    if (!session.login) cx.spawn(async (cx) => { session.login = await loadGithubLogin(); cx.notify(); });
    if (session.meta.status !== "success" && getPanelSettings().shouldShowLinear) this.loadMeta(cx);
    // pane.go and Herdr hand the panel the keyboard with "focus".
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // One failed command must not end the loop: later commands still run.
        try {
          await this.handleCommand(command, cx);
        } catch (error) {
          notify({ title: `Omnia command "${command}" failed`, body: String(error), level: "error" });
        }
      }
    });
    if (!hasResumedOncall) {
      hasResumedOncall = true;
      cx.spawn(async () => {
        const r = await resumeOncall();
        if (r.status === "error") notify({ title: "Could not restart On-call", body: r.message, level: "warning" });
      });
    }
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    this.tick(cx);
  }

  // A row's details closed with Esc (not by one of its actions), or the case editor closed: the
  // list takes the keyboard back.
  async close() {
    if (this.caseEditorDialog) await this.caseEditorDialog.close();
    if (this.rowDetailsDialog && !this.rowDetailsDialog.hasActed) run("gh44-omnia.focus");
  }

  // One handler per event: the input may keep only one.
  createSearch({ placeholder, onChange = () => {}, onCommit = () => {} }) {
    const state = InputState.new({ placeholder });
    state.on("change", (_e, cx) => { onChange(); cx.notify(); });
    state.on("submit", (_e, cx) => { onCommit(cx); cx.notify(); });
    state.on("focus", (_e, cx) => { this.isSearchFocused = true; cx.notify(); });
    state.on("blur", (_e, cx) => { this.isSearchFocused = false; onCommit(cx); cx.notify(); });
    return state;
  }

  handleRefresh(cx) {
    for (const key of [this.githubKey, this.linearKey]) {
      const entry = cache.get(key);
      if (entry) cacheSet(key, { ...entry, at: 0 });
    }
    if (getPanelSettings().shouldShowLinear) this.loadMeta(cx);
    if (currentTab() === "context") this.contextView.refresh();
    if (currentTab() === "oncall") this.oncallView.refresh();
    if (currentTab() === "review") this.reviewView.refresh();
    this.tick(cx);
  }

  handleKey(e, cx) {
    // The Linear key field lives in the hidden settings view: typing there is not a panel key.
    if (this.settingsView.isTyping()) return;
    // The Review tab's comment box: Esc cancels it, every other key is typing.
    if (this.reviewView.isTyping()) {
      if (e.key === "escape") { this.reviewView.handleEscape(); cx.stop_propagation(); cx.notify(); }
      return;
    }
    if (this.isSearchFocused) {
      if (e.key === "escape" || e.key === "enter") { this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      return;
    }
    // The On-call list's selection keys (Esc, cmd+A) go first: cmd+A carries a modifier.
    if (currentTab() === "oncall" && this.oncallView.handleKey(e)) {
      cx.stop_propagation();
      cx.notify();
      return;
    }
    if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
    const tab = currentTab();
    const rows = this.visible[tab];
    const at = rows.findIndex((r) => r.id === this.selected[tab]);
    const row = rows[at];
    const move = (step) => {
      if (rows.length === 0) return;
      const from = at === -1 ? (step > 0 ? -1 : rows.length) : at;
      const next = rows[Math.max(0, Math.min(rows.length - 1, from + step))];
      this.selected[tab] = next.id;
      this.scroll.scroll_to_item(next.index);
    };
    switch (e.key) {
      case "j": case "down": move(1); break;
      case "k": case "up": move(-1); break;
      case "enter": row?.primary(cx); break;
      case "space": row?.openDetails(); break;
      case "o": if (row?.url) cx.open_url(row.url); break;
      case "/": this.searchFor(tab)?.focus(); break;
      case "1": case "2": case "3": case "4": case "5": {
        const keyTab = getNumberKeyTab({ key: e.key, settings: getPanelSettings() });
        if (keyTab) setShared(STORE.tab, keyTab);
        break;
      }
      default: {
        // Keys start only the row's suggested skills (the menu shows them with their key); others do nothing.
        // An Overview row's keys are its case's (a PR's GitHub ones, a ticket's Linear ones).
        const keyTab = row?.caseTab ?? (tab === "context" || tab === "review" ? null : tab);
        const skill = row && keyTab ? getKeySkills({ skills: getRowSkills(), tab: keyTab, actions: row.actions })[e.key] : undefined;
        if (!skill) return;
        row.start({ skill, cx });
      }
    }
    cx.stop_propagation();
    cx.notify();
  }

  // ---------- shared pieces ----------

  // [Review: me + teams ▾ | search...] like GitHub's search box with its scope picker, and under
  // it (a General setting) the filters in use as chips. The picker also lists the saved sets.
  searchRow({ store, scopeDef, state, defs }) {
    const t = theme();
    const filters = getFilters(store);
    const value = filters[scopeDef.field];
    const scopeLabel = scopeDef.options.find((o) => o.value === value)?.label ?? "";
    const activeSet = findActiveSet({ sets: getSavedSets(store), filters, defaults: defaultsFor(store) });
    const search = h_flex().h(SEARCH_HEIGHT).items_center().rounded(6).border(1).border_color(this.isSearchFocused ? t.accent : t.input).bg(t.background).overflow_hidden()
      .child(h_flex().id(`scope-${scopeDef.field}`).h_full().max_w(SCOPE_PICKER_MAX_WIDTH).px(8).gap(4).items_center().flex_none().cursor_pointer()
        // On t.raised, hover goes a step stronger: t.hover sits below t.raised.
        .text_size(12).text_color(t.foreground).bg(t.raised).hover((s) => s.bg(t.border))
        .on_mouse_down("left", pressMenuButton)
        .on_click(() => openMenu({ store, groups: [scopeDef, ...savedSetGroups(store)], align: "left" }))
        .tooltip(activeSet ? `★ ${activeSet.name}` : scopeLabel)
        .child(div().min_w(0).truncate().child(activeSet ? `★ ${activeSet.name}` : scopeLabel))
        .child(svg(icon("chevron")).size(12).flex_none().text_color(t.muted)))
      .child(div().w(1).h_full().bg(t.border))
      .child(h_flex().flex_1().min_w(0).px(8).gap(6).items_center()
        .child(svg(icon("search")).size(13).text_color(t.dim))
        .child(Input.new(state).flex_1().text_size(12).text_color(t.foreground))
        .child(this.clearButton({ id: `clear-${scopeDef.field}`, state, onClear: (cx) => { this.searchChangedAt = 0; this.tick(cx); } })))
      .child(div().w(1).h_full().bg(t.border))
      .child(this.filtersButton({ store, defs, scopeLabel }));
    const chips = getFilterChips({ defs, filters, defaults: defaultsFor(store) });
    if (!getPanelSettings().shouldShowFilterChips || chips.length === 0) return search;
    return v_flex().gap(6).child(search).child(this.filterChipRow({ store, chips, defs }));
  }

  // [Team: FE ✕][CI: failing ✕]: scrolls sideways when it overflows. A chip opens its filter's
  // options; ✕ resets it. Filters holds every filter and Clear filters.
  /** @param {{ store: string, chips: import("./saved-filters.js").FilterChip[], defs: any[] }} params */
  filterChipRow({ store, chips, defs }) {
    const t = theme();
    const chip = (/** @type {import("./saved-filters.js").FilterChip} */ c) => {
      const def = defs.find((d) => d.field === c.field);
      // On t.raised, hover goes a step stronger: t.hover sits below t.raised.
      return h_flex().id(`chip-${c.field}`).h(CHIP_HEIGHT).flex_none().items_center().rounded(4).bg(t.raised).text_size(11).overflow_hidden()
        .child(h_flex().id(`chip-${c.field}-open`).h_full().pl(6).pr(4).gap(4).items_center().cursor_pointer().hover((s) => s.bg(t.border))
          .on_mouse_down("left", pressMenuButton)
          .on_click(() => { if (def) openMenu({ store, groups: [def], align: "left" }); })
          .child(div().text_color(t.muted).child(`${c.title}:`))
          .child(div().text_color(t.foreground).child(c.text)))
        .child(div().id(`chip-${c.field}-remove`).h_full().px(4).flex().items_center().cursor_pointer()
          .text_color(t.dim).hover((s) => s.bg(t.border).text_color(t.foreground)).tooltip(`Clear ${c.title}`)
          .on_click(() => patchFilters({ store, patch: { [c.field]: defaultsFor(store)[c.field] } }))
          .child(svg(icon("x")).size(11)));
    };
    return h_flex().id(`chips-row-${tabOfStore(store)}`).h(CHIP_HEIGHT).flex_none().gap(4).items_center().overflow_x_scrollbar()
      .children(chips.map(chip));
  }

  // An X at the end of a search box with text: empties it and keeps the keyboard in it.
  clearButton({ id, state, onClear }) {
    const t = theme();
    if (!state.value()) return div();
    return div().id(id).size(18).flex_none().flex().items_center().justify_center().rounded(4).cursor_pointer()
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Clear")
      .on_click((_e, cx) => {
        state.set_value("");
        state.focus();
        onClear(cx);
        cx.notify();
      })
      .child(svg(icon("x")).size(12));
  }

  // [≡ Filters ②]: every filter in one popover, with search, Clear and Save.
  filtersButton({ store, defs, scopeLabel }) {
    const t = theme();
    const count = defs.reduce((sum, def) => sum + countPicked({ store, def }), 0);
    const isOn = count > 0;
    return h_flex().id(`filters-${store}`).h_full().px(8).gap(4).items_center().flex_none().cursor_pointer().text_size(12)
      .text_color(isOn ? t.foreground : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", pressMenuButton)
      .on_click(() => openMenu({ store, groups: defs, isFilterList: true, align: "right", saveContext: { scopeLabel, defs } }))
      .child(svg(icon("filter")).size(13))
      .child("Filters")
      .when(isOn, (el) => el.child(div().font_family(MONO_FONT).text_size(11).text_color(t.dim).child(String(count))));
  }

  // A plain meta item (a ref): muted text; with a url it opens that page on click and underlines on
  // hover (onOpen, when given, opens it instead).
  metaText({ id, label, tip = null, isMono = false, url = null, onOpen = null }) {
    const t = theme();
    return div().id(`meta-${id}`).flex_none().max_w(CHIP_MAX_WIDTH).truncate().text_size(11).text_color(t.muted)
      .when(isMono, (el) => el.font_family(MONO_FONT))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .when(Boolean(url), (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground).underline())
        .on_mouse_down("left", stop).on_click((_e, cx) => {
          cx.stop_propagation();
          if (onOpen) onOpen(cx);
          else cx.open_url(url);
        }))
      .child(label);
  }

  // A detail on a row: icon and text in its tone, on a raised surface. With a url it opens that page
  // (onOpen, when given, opens it instead: an Overview link opens in its app).
  // `content` builds custom inner content; a function, since one chip can be drawn in two places.
  /**
   * @param {{ id: string, label?: string | null, content?: (() => import("gpui-kit").Element) | null, tone?: keyof ReturnType<typeof palette>,
   *   iconName?: string | null, tip?: string | null, isMono?: boolean, url?: string | null, onOpen?: ((cx: import("gpui-kit").Context) => void) | null }} params
   */
  chip({ id, label = null, content = null, tone = "quiet", iconName = null, tip = null, isMono = false, url = null, onOpen = null }) {
    const t = theme();
    const color = palette(t)[tone];
    return h_flex().id(`chip-${id}`).flex_none().max_w(CHIP_MAX_WIDTH).h(CHIP_HEIGHT).px(6).gap(4).items_center().rounded(4).bg(t.raised)
      .text_size(11).text_color(color)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      // Hover fills it one step stronger: t.hover sits below t.raised and would empty the chip.
      .when(Boolean(url), (el) => el.cursor_pointer().hover((s) => s.bg(t.border).text_color(t.foreground))
        .on_mouse_down("left", stop).on_click((_e, cx) => {
          cx.stop_propagation();
          if (onOpen) onOpen(cx);
          else cx.open_url(url);
        }))
      .when(Boolean(iconName), (el) => el.child(svg(icon(iconName)).size(11).flex_none().text_color(color)))
      .child(content ? content() : div().truncate().when(isMono, (el) => el.font_family(MONO_FONT)).child(label));
  }

  // One label: its chip, with a dot in the repo's or team's color.
  /** @param {{ id: string, name: string, color?: string }} params */
  labelChip({ id, name, color }) {
    const content = () => h_flex().min_w(0).gap(4).items_center()
      .child(div().flex_none().size(7).rounded(4).bg(color ?? theme().dim))
      .child(div().truncate().child(name));
    return { id, content, tone: "neutral" };
  }

  // "Ana Arrastia (ana)" from the repo's people, else the login.
  /** @param {string} login */
  personName(login) {
    const name = (repoUsers.get(this.repoId) ?? []).find((/** @type {{ login: string, name: string }} */ u) => u.login === login)?.name;
    return name ? `${name} (${login})` : login;
  }

  // A strip's one meta line, left to right in importance order: the author, the refs and the facts
  // as plain text joined by "·", then the labels as chips. As many as fit show; the rest show as
  // "+N", and hovering it shows them.
  /** @param {{ id: string, refs: { text: string, url: string | null, tip: string, onOpen?: (cx: import("gpui-kit").Context) => void }[], facts: string[], labels?: string[], labelColors?: Record<string, string>, author?: { login: string, tip: string } | null }} params */
  metaLine({ id, refs, facts, labels = [], labelColors = {}, author = null }) {
    const t = theme();
    const colors = palette(t);
    /** @param {import("./row-action.js").FactPart} part */
    const toColor = (part) => (part.tone ? colors[part.tone] ?? t.dim : t.muted);
    /** @typedef {{ key: string, text: string, extra?: number, render: () => any }} MetaText */
    /** @type {MetaText[]} */
    const texts = [
      ...(author ? [{
        key: "author", text: author.login, extra: AVATAR_SIZE + AVATAR_CHIP_GAP,
        render: () => personChip({ id: `${id}-author`, login: author.login, tip: author.tip }),
      }] : []),
      ...refs.map((r) => ({
        key: `ref-${r.text}`, text: r.text,
        render: () => this.metaText({ id: `${id}-ref-${r.text}`, label: r.text, isMono: true, tip: r.tip, url: r.url, onOpen: r.onOpen ?? null }),
      })),
      ...facts.map((fact) => ({
        key: `fact-${fact}`, text: fact,
        render: () => h_flex().flex_none().gap(4).text_size(11)
          .children(getFactParts(fact).map((part) => div().whitespace_nowrap().text_color(toColor(part)).child(part.text))),
      })),
    ];
    const separator = () => div().flex_none().text_size(11).text_color(t.dim).child("·");
    /** @typedef {{ key: string, width: number, render: (isFirst: boolean) => any }} MetaChip */
    /** @type {MetaChip[]} */
    const chips = [
      ...texts.map((item, i) => ({
        key: item.key, width: getMetaTextWidth({ text: item.text, extra: item.extra ?? 0, hasSeparator: i > 0 }),
        render: (/** @type {boolean} */ isFirst) => (isFirst ? item.render() : h_flex().flex_none().gap(4).items_center().child(separator()).child(item.render())),
      })),
      ...labels.map((name, i) => ({
        key: `label-${name}`, width: getChipWidth({ text: name, extra: LABEL_DOT_WIDTH }) + (i === 0 && texts.length > 0 ? LABELS_GAP : 0),
        render: (/** @type {boolean} */ isFirst) => this.chip(this.labelChip({ id: `${id}-label-${name}`, name, color: labelColors[name] }))
          .when(i === 0 && !isFirst, (el) => el.ml(LABELS_GAP)),
      })),
    ];
    // Unmeasured (the first frame): all show, and the line clips until its width is known.
    const width = this.metaWidths.get(id);
    const count = width === undefined ? chips.length : getFittingCount({ widths: chips.map((c) => c.width), width });
    const hidden = chips.slice(count);
    const card = () => h_flex().max_w(HOVER_CARD_WIDTH).p(6).gap(4).flex_wrap().rounded(8).bg(t.popover).border(1).border_color(t.border)
      .children(hidden.map((c) => c.render(true)));
    return h_flex().id(`${id}-meta`).w_full().min_w(0).gap(4).items_center().overflow_hidden()
      .on_size_change((size, cx) => {
        const next = toLogicalPx(size.width);
        if (this.metaWidths.get(id) === next) return;
        this.metaWidths.set(id, next);
        cx.notify();
      })
      .children(chips.slice(0, count).map((c, i) => c.render(i === 0)))
      .when(hidden.length > 0, (el) => el.child(HoverCard.new(`${id}-meta-card`).open_delay(HOVER_CARD_DELAY_MS).anchor("top_left")
        .trigger(this.chip({ id: `${id}-more`, label: `+${hidden.length}` })).content(card())));
  }

  // A strip: the holder end in its group's tone with a state glyph, the title over one meta line,
  // and the action column with the split button.
  /**
   * @param {{ id: string, holder: { tone: string, icon: string, tip: string | null, family?: import("./crew.js").FamilyKind }, title: string, isTitleDim?: boolean, meta: any,
   *   primary: StripPrimary, menu: Record<string, any> | null, openDetails: () => void, select?: StripSelect | null }} params
   */
  strip({ id, holder, title, isTitleDim = false, meta, primary, menu, openDetails, select = null }) {
    const t = theme();
    const tab = currentTab();
    const isSelected = this.selected[tab] === id;
    const isPicked = Boolean(select?.isSelected);
    const look = holderLook({ t, tone: holder.tone });
    const pickedLook = selectedRowLook({ t });
    const isClickOpening = getPanelSettings().rowClick === "details";
    // While rows are picked a click toggles: the row shows as clickable then too.
    const isClickable = isClickOpening || Boolean(select?.isBoxShown);
    // Selected or picked: a light accent tint and border.
    const isTinted = isSelected || isPicked;
    /** @param {{ modifiers: import("gpui-kit").Modifiers, isOnBox: boolean, cx: import("gpui-kit").Context }} params */
    const handleClick = ({ modifiers, isOnBox, cx }) => {
      this.handle.focus();
      if (select?.onClick({ modifiers, isOnBox })) {
        cx.notify();
        return;
      }
      this.selected[tab] = id;
      if (isClickOpening) openDetails();
      cx.notify();
    };
    const getHolderGlyph = () => {
      // The checkbox takes the glyph's slot: in the glyph's ink on a toned holder, the accent on a quiet one once picked.
      if (select?.isBoxShown) {
        const quietBoxColor = isPicked ? t.accent : t.muted;
        return svg(icon(isPicked ? "checkbox-checked" : "checkbox")).size(HOLDER_BOX_SIZE).text_color(isNeutralTone(holder.tone) ? quietBoxColor : look.glyph);
      }
      // With Omnia icons, a link's holder shows its family icon (crew.js) in its own colour.
      return holder.family && isOmniaIconsShown()
        ? familyIcon(t, { kind: holder.family, tier: "row" })
        : svg(icon(holder.icon)).size(HOLDER_GLYPH_SIZE).text_color(look.glyph);
    };
    const holderTip = select?.isBoxShown ? [isPicked ? "Deselect" : "Select", holder.tip].filter(Boolean).join(" · ") : holder.tip;
    return h_flex().id(`row-${id}`).flex_none().mx(EDGE).mb(4).min_h(STRIP_MIN_HEIGHT).rounded(STRIP_RADIUS).overflow_hidden()
      .bg(isTinted ? pickedLook.bg : t.popover).border(1).border_color(isTinted ? pickedLook.border : t.border)
      // A click opens the row's details, or toggles it while rows are picked: it shows as clickable.
      .when(isClickable, (el) => el.cursor_pointer().hover((s) => s.bg(isTinted ? pickedLook.hoverBg : t.hover)))
      .when(select !== null, (el) => el.on_hover((isHovered, cx) => select?.onHover({ isHovered, cx })))
      .on_click((e, cx) => handleClick({ modifiers: e.modifiers, isOnBox: false, cx }))
      .child(div().id(`holder-${id}`).w(HOLDER_WIDTH).flex_none().self_stretch().flex().items_center().justify_center().bg(look.bg)
        // The row's corners inside its border on the left, square where it meets the body.
        .rounded_l(STRIP_RADIUS - 1).rounded_r(0)
        .when(Boolean(holderTip), (el) => el.tooltip(holderTip ?? ""))
        .when(select !== null, (el) => el.on_click((e, cx) => { cx.stop_propagation(); handleClick({ modifiers: e.modifiers, isOnBox: true, cx }); }))
        .child(getHolderGlyph()))
      .child(v_flex().flex_1().min_w(0).px(10).py(6).gap(2).justify_center()
        .child(div().truncate().text_size(13.5).font_medium().text_color(isTitleDim ? t.muted : t.foreground).child(title))
        .child(meta))
      // As wide as its button (up to ACTION_COLUMN_WIDTH), so a short one leaves no gap after the title.
      .child(h_flex().max_w(ACTION_COLUMN_WIDTH).flex_none().self_stretch().px(8).items_center().justify_end()
        .child(this.stripButton({ id: `run-${id}`, primary, menu })));
  }

  // [▶ review | ▾] in a strip: the main part runs the row's main action, ▾ opens its menu.
  // Filled for a step to take, outlined for an agent or a link, red when an agent needs you.
  // The row's agent shows in an agent's button itself: its mark leads (spinning while it works, a check
  // once done, a ring while idle) and how long it has worked or waited follows the label. A filled
  // button (a step to take) keeps its own icon; the tooltip still says the agent's status.
  // isDisabled: dimmed and not clickable; no menu: no ▾.
  /** @param {{ id: string, primary: StripPrimary, menu: Record<string, any> | null }} params */
  stripButton({ id, primary, menu }) {
    const t = theme();
    const look = splitButtonLook({ t, style: primary.style });
    const status = primary.status;
    // On a filled button the mark takes the button's ink; on a quiet one, the agent's color.
    const statusColor = status && primary.style === "quiet" ? t[status.tone] ?? look.text : look.text;
    const isAgentMark = primary.style === "quiet" || status?.tone === "blocked";
    const getMark = () => {
      if (primary.isLoading) return svg(SPINNER_ICON).size(11).flex_none().text_color(look.text).spin(SPINNER_PERIOD_MS);
      switch (isAgentMark ? status?.tone : undefined) {
        case "working": return svg(SPINNER_ICON).size(11).flex_none().text_color(statusColor).spin(SPINNER_PERIOD_MS);
        case "blocked": return svg(icon("alert")).size(11).flex_none().text_color(statusColor);
        case "done": return svg(icon("check")).size(11).flex_none().text_color(statusColor);
        case "idle": return div().size(IDLE_RING_SIZE).mx(1.5).flex_none().rounded(IDLE_RING_SIZE).border(1.5).border_color(t.dim);
        default: return svg(icon(primary.icon)).size(11).flex_none().text_color(look.text);
      }
    };
    const elapsed = isAgentMark ? status?.elapsed ?? null : null;
    const tip = status ? `Agent ${status.text}${status.elapsed ? ` for ${status.elapsed}` : ""}. ${primary.tip}` : primary.tip;
    return h_flex().id(id).max_w_full().h(SPLIT_BUTTON_HEIGHT).flex_none().items_center().rounded(6).overflow_hidden()
      .bg(look.bg).border(1).border_color(look.border).text_size(12).font_medium().text_color(look.text)
      .when(Boolean(primary.isDisabled), (el) => el.opacity(DISABLED_OPACITY))
      .child(h_flex().id(`${id}-run`).min_w(0).h_full().pl(8).pr(6).gap(4).items_center().tooltip(tip)
        .when(!primary.isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(look.hover))
          .on_mouse_down("left", pressMenuButton).on_click((_e, cx) => { cx.stop_propagation(); primary.run(cx); }))
        .child(getMark())
        .child(div().min_w(0).truncate().child(primary.label))
        .when(elapsed !== null, (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).font_normal().text_color(t.dim).child(elapsed ?? ""))))
      .when(menu !== null, (el) => el
        .child(div().w(1).h_full().flex_none().bg(look.divider))
        .child(div().id(`${id}-more`).h_full().px(4).flex_none().flex().items_center().cursor_pointer()
          .hover((s) => s.bg(look.hover))
          .on_mouse_down("left", pressMenuButton).on_click((_e, cx) => { cx.stop_propagation(); if (menu) openMenu(menu); })
          .child(svg(icon("chevron")).size(12))));
  }

  // A group's header: chevron, name and count, quiet above its strips (their holders carry the tone).
  // Clicking it collapses or expands the group.
  /** @param {{ id: string, label: string, count: number }} params */
  listHeader({ id, label, count }) {
    const t = theme();
    const isClosed = isCollapsed(id);
    return h_flex().id(`grp-${id}`).flex_none().mx(EDGE).mt(10).mb(4).h(22).gap(6).items_center().cursor_pointer()
      .text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .tooltip(isClosed ? "Show this group" : "Hide this group")
      .on_click((_e, cx) => { toggleCollapsed(id); cx.notify(); })
      .child(svg(icon(isClosed ? "chevron-right" : "chevron")).size(11).flex_none().text_color(t.dim))
      // The count sits on the label's baseline.
      .child(h_flex().gap(6).items_baseline()
        .child(div().text_size(12).font_semibold().child(label))
        .child(div().text_size(11).font_family(MONO_FONT).text_color(t.dim).child(String(count))));
  }

  // The panel's one empty, error and setup state: an optional picture, a title, a line and a button.
  /**
   * @param {{ id?: string, title: string, body?: string | null, art?: any,
   *   action?: { label: string, variant?: import("./controls.js").ButtonVariant, onClick: (cx: import("gpui-kit").Context) => void } | null }} params
   */
  message({ id = "msg", title, body = null, art = null, action = null }) {
    const t = theme();
    return v_flex().id(id).flex_none().px(14).py(14).gap(8).items_center()
      .when(art !== null, (el) => el.child(art))
      .child(div().text_size(13.5).font_medium().text_color(t.foreground).text_center().child(title))
      .when(Boolean(body), (el) => el.child(div().text_size(12).text_color(t.dim).text_center().child(body ?? "")))
      .when(action !== null, (el) => el.child(div().pt(4).child(button({
        id: `${id}-action`, label: action?.label ?? "", variant: action?.variant ?? "normal", onClick: (cx) => action?.onClick(cx),
      }))));
  }

  // While a list first loads: strips with a holder, a title bar, a meta bar and the button's place.
  skeleton() {
    const t = theme();
    /** @template {import("gpui-kit").Element} E @param {E} el @returns {E} */
    const pulse = (el) => el.bg(t.raised).loop("opacity", { from: 0.4, to: 1, period: SKELETON_PULSE_MS });
    return v_flex().pt(10).children(Array.from({ length: SKELETON_ROWS }, (_, i) =>
      h_flex().id(`sk-${i}`).flex_none().mx(EDGE).mb(4).min_h(STRIP_MIN_HEIGHT).rounded(STRIP_RADIUS).overflow_hidden().border(1).border_color(t.border).bg(t.popover)
        .child(pulse(div().w(HOLDER_WIDTH).flex_none().self_stretch().rounded_l(STRIP_RADIUS - 1).rounded_r(0)))
        .child(v_flex().flex_1().min_w(0).px(10).py(6).gap(6).justify_center()
          .child(pulse(div().h(10).w(`${SKELETON_TITLE_PERCENT}%`).rounded(4)))
          .child(pulse(div().h(8).w(`${SKELETON_META_PERCENT}%`).rounded(4))))
        .child(h_flex().flex_none().px(8).items_center()
          .child(pulse(div().w(SKELETON_BUTTON_WIDTH).h(SPLIT_BUTTON_HEIGHT).rounded(6))))));
  }

  // Error, first-load and empty states; null when there are rows to show.
  listState({ source, label, shownCount, hasFilters, onClear }) {
    if (!source) return this.skeleton();
    if (source.status === "error") {
      if (source.reason === "auth" && label === "Linear") return this.settingsView.linearConnect(source.message);
      if (source.reason === "auth") {
        const argv = ["gh", "auth", "login"];
        return this.message({ title: `${label} CLI is not logged in`, body: `Runs \`${argv.join(" ")}\` in a new tab.`, action: { label: "Log in", variant: "primary", onClick: () => run("tab.new", { name: `${label} login`, argv }) } });
      }
      if (source.reason === "notRepo") return this.message({ title: "Not a GitHub repo", body: `${this.folder ?? "No folder"} is not inside a repo. Focus a terminal in one.` });
      return this.message({ title: `${label} failed to load`, body: source.message, action: { label: "Retry", onClick: (cx) => this.handleRefresh(cx) } });
    }
    if (shownCount > 0) return null;
    return hasFilters
      ? this.message({ title: NOTHING_MATCHES, body: "Try fewer filters or another search.", action: { label: CLEAR_FILTERS, onClick: onClear } })
      : this.message({ title: "Nothing here", body: "No open items for this view." });
  }

  note({ id, text, action }) {
    const t = theme();
    return h_flex().id(id).flex_none().px(EDGE).py(8).gap(6).text_size(12).text_color(t.dim)
      .child(text)
      .when(Boolean(action), (el) => el.child(div().id(`${id}-action`).text_color(t.foreground).cursor_pointer().hover((s) => s.underline())
        .on_click((_e, cx) => action.onClick(cx)).child(action.label)));
  }

  // The end of a paged list, centered: a "Load 30 more" button. While a page loads, it spins and does nothing.
  /** @param {{ shown: number, total: number }} params */
  loadMoreFooter({ shown, total }) {
    const isLoading = inflight.has(`${this.githubKey}|more`);
    const next = Math.min(PAGE_SIZE, total - shown);
    return v_flex().id("gh-more").flex_none().py(14).items_center()
      .child(isLoading
        ? button({ id: "gh-load-more", label: "Loading…", variant: "busy" })
        : button({ id: "gh-load-more", label: `Load ${next} more`, onClick: (cx) => this.loadMore(cx) }));
  }

  // A scrolling list whose direct children are the rows, so the keyboard can scroll to one.
  // An empty, loading or failed list shows its state below the notes, so a note like the
  // merged worktrees one still shows on a tab with no rows.
  list({ id, state, notes, entries }) {
    return v_flex().id(id).flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
      .on_mouse_down("left", () => this.handle.focus())
      .children(state ? [...notes, state] : entries);
  }

  // The row's main action (row-action.js) with what it runs. afterDone: its case's, for a done agent.
  /**
   * @param {{
   *   agent: ReturnType<typeof findAgentFor>, branch: string | null, skill: string | null, target: { ref: string, label: string, worktree?: string },
   *   link: { icon: string, label: string, url: string }, place: import("./row-action.js").RunPlace, isBackground?: boolean,
   *   isMergeReady?: boolean, afterDone?: import("./settings.js").AfterDone, links?: import("./row-action.js").RowLinkEntry[],
   *   start: (params: { skill: string, cx: import("gpui-kit").Context }) => void, runsInAgent?: boolean,
   * }} params
   */
  primaryFor({ agent, branch, skill, target, link, place, isBackground = false, isMergeReady = false, afterDone = null, links = [], start, runsInAgent = false }) {
    const space = findSpaceOnBranch(branch);
    const action = getRowAction({
      isPreparing: preparing.has(target.label), agent: toRowAgent(agent),
      spaceName: space?.name ?? null, isMergeReady, skill, link, place, isBackground, target, afterDone, links, runsInAgent,
    });
    /** @returns {(cx: import("gpui-kit").Context) => void} */
    const toRun = () => {
      switch (action.kind) {
        case "preparing": return () => {};
        case "agent": return () => focusAgent(agent);
        case "merge": return (cx) => cx.open_url(link.url);
        case "link": return (cx) => cx.open_url(action.url ?? link.url);
        case "nudge": return (cx) => start({ skill: action.skill ?? NUDGE_ENTRY, cx });
        case "resume": return () => run("space.select", { id: space.id });
        case "skill": return (cx) => { if (action.skill) start({ skill: action.skill, cx }); };
        default: {
          /** @type {never} */
          const unknownKind = action.kind;
          return unknownKind;
        }
      }
    };
    return { ...action, run: toRun() };
  }

  // A tab where no kind of row runs a skill (a fresh install): a line pointing to the settings.
  /** @param {"github" | "linear"} tab */
  skillsBanner(tab) {
    if (session.installedSkills === null || !hasNoDefaults({ skills: getRowSkills(), tab })) return [];
    return [this.note({
      id: `${tab}-skills-banner`,
      text: "Choose which skills your rows run.",
      action: { label: "Open settings", onClick: (/** @type {import("gpui-kit").Context} */ cx) => { openSettingsDialog({ section: tab, repo: session.repo }); cx.notify(); } },
    })];
  }

  // A newly shown tab selects its row: a hub tab is named "<label> <skill>", else the
  // space's branch matches the row's. Only on a change, so j/k keep their pick meanwhile.
  followShownTab({ tab, items, label }) {
    const space = spaces().find((sp) => sp.active);
    const shownTab = space?.tabs.find((tb) => tb.active);
    if (!shownTab || shownTab.id === this.followedTab[tab] || items.length === 0) return;
    this.followedTab[tab] = shownTab.id;
    const item = items.find((i) => shownTab.name.startsWith(`${label(i)} `))
      ?? (space.branch ? items.find((i) => i.branch === space.branch) : undefined);
    if (!item) return;
    this.selected[tab] = item.id;
    this.scrollToRow[tab] = item.id;
  }

  scrollToFollowed({ tab, rows }) {
    const row = rows.find((r) => r.id === this.scrollToRow[tab]);
    if (!row) return;
    this.scrollToRow[tab] = null;
    this.scroll.scroll_to_item(row.index);
  }

  // ---------- cases ----------

  // The rows the panel's lists show now, of a tab; null while its list is not loaded.
  /**
   * @param {import("./settings.js").Tab} tab
   * @returns {{ ref: string, situation: import("./settings.js").Situation, toPreview: () => import("./case-editor.js").CasePreview }[] | null}
   */
  shownItems(tab) {
    switch (tab) {
      case "github": {
        const result = cache.get(this.githubKey)?.result;
        if (result?.status !== "success") return null;
        return filterPullRequests({ items: result.items, filters: getFilters(this.githubStore()), login: session.login, isShowingReviewed: this.isShowingReviewed, search: this.committedSearch })
          .map((/** @type {PullRequestItem} */ pr) => ({ ref: `#${pr.number}`, situation: getGithubSituation({ pr, login: session.login }), toPreview: () => this.pullRequestPreview(pr) }));
      }
      case "linear": {
        const result = cache.get(this.linearKey)?.result;
        if (result?.status !== "success") return null;
        return filterIssues({ items: result.items, filters: getFilters(STORE.linear), search: this.linearSearch.value() })
          .map((/** @type {IssueItem} */ issue) => ({ ref: issue.identifier, situation: getLinearSituation(issue), toPreview: () => this.issuePreview(issue) }));
      }
      case "oncall": return this.oncallView.shownItems();
      default: {
        /** @type {never} */
        const unknownTab = tab;
        return unknownTab;
      }
    }
  }

  // How many of the shown rows a case matches, and their refs.
  /** @param {{ tab: import("./settings.js").Tab, situation: import("./settings.js").Situation }} params */
  getCaseMatches({ tab, situation }) {
    return getCaseMatchRefs({ items: this.shownItems(tab), situation });
  }

  /** @param {PullRequestItem} pr @returns {import("./case-editor.js").CasePreview} */
  pullRequestPreview(pr) {
    const groupId = getPullRequestGroup({ pr, login: session.login });
    const group = PULL_REQUEST_GROUPS.find((g) => g.id === groupId);
    return {
      title: pr.title, meta: [`#${pr.number}`, pr.author, ...getPullRequestFacts({ pr, groupId, login: session.login })].join(" · "),
      holder: { tone: group?.tone ?? "quiet", icon: PR_GROUP_GLYPH[groupId] ?? "github" }, targetLabel: `#${pr.number}`,
      isMergeReady: groupId === "merge", hasWorktreeTarget: false, hasWorktree: false, oncall: null,
      source: { kind: "pullRequest", pr, login: session.login, links: getPullRequestLinks({ pr, login: session.login }) },
    };
  }

  /** @param {IssueItem} issue @returns {import("./case-editor.js").CasePreview} */
  issuePreview(issue) {
    const stage = getIssueStage(issue);
    return {
      title: issue.title, meta: [issue.identifier, issue.state, ...(issue.project ? [issue.project] : [])].join(" · "),
      holder: { tone: STAGE_STATUS[stage], icon: `state-${stage}` }, targetLabel: issue.identifier, isMergeReady: false,
      hasWorktreeTarget: Boolean(this.repoMain()), hasWorktree: Boolean(this.worktreeFor(this.ticketBranch(issue))), oncall: null,
      source: { kind: "issue", issue },
    };
  }

  // The case editor dialog, with the rows the case matches now and the first of them as its preview.
  /** @param {{ tab: import("./settings.js").Tab, situation: import("./settings.js").Situation }} params */
  openCaseEditorFor({ tab, situation }) {
    const first = this.shownItems(tab)?.find((item) => item.situation === situation);
    openCaseEditor({
      editor: { tab, situation, matches: this.getCaseMatches({ tab, situation }), preview: first ? first.toPreview() : null },
      skills: getPanelSettings().skills,
    });
  }

  // The list groups Start collapsed offers: GitHub's, and the Linear states shown now.
  getGroupOptions() {
    const linear = cache.get(this.linearKey)?.result;
    /** @type {string[]} */
    const states = linear?.status === "success" ? [...new Set(linear.items.map((/** @type {{ state: string }} */ issue) => issue.state))] : [];
    return [
      ...PULL_REQUEST_GROUPS.map((g) => ({ value: `pr-${g.id}`, label: `GitHub · ${g.label}` })),
      ...states.map((state) => ({ value: `ln-${state}`, label: `Linear · ${state}` })),
    ];
  }

  // The On-call rows' skills: the settings' ones that can run here.
  getOncallSkills() {
    return getRowSkills();
  }

  // The agent on an On-call row's issue (in a tab named after its short id), and as row-action.js reads it.
  /** @param {string} label */
  findOncallAgent(label) {
    const agent = findAgentFor({ label, branch: null });
    return { agent, rowAgent: toRowAgent(agent) };
  }

  // The Linear tab is showing its key field: ⚙ then opens on the Linear section.
  isLinearKeyMissing() {
    const result = cache.get(this.linearKey)?.result;
    return currentTab() === "linear" && result?.status === "error" && result.reason === "auth";
  }

  // ---------- panel ----------

  // A main tab: icon, name and count pill, with an accent underline when shown. Pressing and
  // moving onto another tab drags it; the accent line shows where it lands. A plain click shows it.
  /**
   * @param {{ id: import("./settings.js").PanelTab, label: string, iconName: string, count: number | null, isOn: boolean,
   *   isAlert?: boolean, isNew?: boolean, isCompact?: boolean, index: number, order: import("./settings.js").PanelTab[] }} params
   */
  tabButton({ id, label, iconName, count, isOn, isAlert = false, isNew = false, isCompact = false, index, order }) {
    const t = theme();
    const drag = this.tabDrag;
    const isDragging = Boolean(drag?.isMoved);
    const isLineBefore = isDragging && drag?.to === index;
    const isLineAfter = isDragging && drag?.to === order.length && index === order.length - 1;
    return v_flex().id(`tab-${id}`).relative().flex_none().h_full().px(TAB_PADDING).cursor_pointer()
      .when(isDragging && drag?.tab === id, (el) => el.opacity(DISABLED_OPACITY))
      .when(isLineBefore || isLineAfter, (el) => el.child(div().absolute().top(6).bottom(6).w(2).rounded(1).bg(t.accent)
        .when(isLineBefore, (line) => line.left(-1))
        .when(isLineAfter, (line) => line.right(-1))))
      .on_mouse_down("left", (_e, cx) => { this.tabDrag = { tab: id, to: null, isMoved: false }; cx.notify(); })
      .on_mouse_move((e, cx) => {
        if (!this.tabDrag) return;
        const to = index + Number(e.local_position.x > e.bounds.width / 2);
        const isMoved = this.tabDrag.isMoved || this.tabDrag.tab !== id;
        if (to === this.tabDrag.to && isMoved === this.tabDrag.isMoved) return;
        this.tabDrag = { ...this.tabDrag, to, isMoved };
        cx.notify();
      })
      .on_mouse_up("left", (_e, cx) => {
        const done = this.tabDrag;
        this.tabDrag = null;
        if (done?.isMoved && done.to !== null) {
          setShared(STORE.tabOrder, moveTab({ order, tab: done.tab, to: done.to }));
        } else {
          setShared(STORE.tab, id);
        }
        cx.notify();
      })
      .when(isCompact, (el) => el.tooltip(label))
      .child(h_flex().flex_1().px(isCompact ? 6 : 8).gap(isCompact ? 4 : 6).items_center().text_size(13.5).font_medium()
        .text_color(isOn ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
        .child(svg(icon(iconName)).size(15))
        // The label and the count, on one baseline. A plain count; an alert count (On-call's unseen)
        // stays red: it is a severity. Review's count of blocks new since its last send is blue.
        .child(h_flex().gap(isCompact ? 4 : 6).items_baseline()
          .when(!isCompact, (el) => el.child(label))
          .when(count !== null, (el) => el.child(div().font_family(MONO_FONT).text_size(11).font_normal()
            .text_color(isNew ? getNewColor(themeColors()) : isAlert ? palette(t).danger : t.dim).child(String(count))))))
      .child(div().h(2).w_full().rounded(1).when(isOn, (el) => el.bg(t.accent)));
  }

  // The shown tabs in the saved order.
  /** @param {{ tab: import("./settings.js").PanelTab, settings: import("./settings.js").Settings }} params */
  headerTabs({ tab, settings }) {
    const shown = getTabOrder(shared(STORE.tabOrder)).filter((id) => isTabShown({ tab: id, settings }));
    /** @param {import("./settings.js").PanelTab} id */
    const details = (id) => {
      switch (id) {
        // The rows its list shows: the sum of its groups.
        case "github": return { label: "GitHub", iconName: "github", count: this.shownItems("github")?.length ?? null, isAlert: false };
        case "linear": return { label: "Linear", iconName: "linear", count: this.shownItems("linear")?.length ?? null, isAlert: false };
        case "oncall": return { label: "On-call", iconName: "oncall", count: this.oncallView.unseenCount() || null, isAlert: true };
        case "context": return { label: "Overview", iconName: "context", count: this.contextView.attentionCount() || null, isAlert: true };
        case "review": {
          const badge = this.reviewView.badge();
          return { label: "Review", iconName: "diff", count: badge.count || null, isAlert: false, isNew: badge.isNew };
        }
        default: {
          /** @type {never} */
          const unknownTab = id;
          return unknownTab;
        }
      }
    };
    const tabs = shown.map((id) => ({ id, ...details(id) }));
    // Too narrow for every label: every tab shows only its icon and count; the label is its tooltip.
    const isCompact = this.tabListWidth !== null && !doTabsFit({ tabs, width: this.tabListWidth });
    return tabs.map((t, index) => this.tabButton({ ...t, isOn: tab === t.id, isCompact, index, order: shown }));
  }

  // The search box "/" focuses on a tab; Context and Review have none.
  /** @param {import("./settings.js").PanelTab} tab */
  searchFor(tab) {
    switch (tab) {
      case "github": return this.githubSearch;
      case "linear": return this.linearSearch;
      case "oncall": return this.oncallView.search;
      case "context": return null;
      case "review": return null;
      default: {
        /** @type {never} */
        const unknownTab = tab;
        return unknownTab;
      }
    }
  }

  // ---------- Overview ----------

  // The current repo's loaded PRs, for Overview to find the PR on the agent's branch (and its title's ticket).
  /** @returns {{ branch: string, url: string, title: string }[]} */
  contextPullRequests() {
    const result = cache.get(this.githubKey)?.result;
    return result?.status === "success" ? result.items.map((/** @type {PullRequestItem} */ pr) => ({ branch: pr.branch, url: pr.url, title: pr.title })) : [];
  }

  // A PR's group in the GitHub tab's grouping, for an Overview row.
  /** @param {PullRequestItem} pr */
  pullRequestGroupOf(pr) {
    const id = getPullRequestGroup({ pr, login: session.login });
    return PULL_REQUEST_GROUPS.find((g) => g.id === id);
  }

  // A PR or ticket a GitHub or Linear list loaded already, from the freshest list that has it, and
  // when that list loaded: an Overview row shows it until its own fetch lands, and again whenever the
  // list is newer than that fetch.
  /** @param {{ prefix: "gh|" | "ln|", isItem: (item: Record<string, any>) => boolean }} params @returns {{ item: any, at: number } | null} */
  findListed({ prefix, isItem }) {
    /** @type {{ item: any, at: number } | null} */
    let found = null;
    for (const [key, entry] of cache) {
      const item = key.startsWith(prefix) && entry.result?.status === "success" ? entry.result.items.find(isItem) : undefined;
      const at = typeof entry.at === "number" ? entry.at : 0;
      if (item && (!found || at > found.at)) found = { item, at };
    }
    return found;
  }

  /** @param {string} url @returns {{ item: PullRequestItem, at: number } | null} */
  findListedPullRequest(url) {
    return this.findListed({ prefix: "gh|", isItem: (pr) => pr.url === url });
  }

  /** @param {string} identifier @returns {{ item: IssueItem, at: number } | null} */
  findListedIssue(identifier) {
    return this.findListed({ prefix: "ln|", isItem: (issue) => issue.identifier === identifier });
  }

  // Sends an Overview row's skill to the focused agent as its slash command; a skill or ref that is not
  // one is not sent, and a toast says why.
  /** @param {{ agent: import("herdr").AgentInfo, skill: string, ref: string, cx: import("gpui-kit").Context }} params */
  sendSkillToAgent({ agent, skill, ref, cx }) {
    const command = toAgentCommand({ skill, ref });
    if (command.status === "error") {
      notify({ title: `Did not send ${shortSkill(skill)} to ${agent.tab_name}`, body: getRefusalText(command.reason), level: "warning" });
      return;
    }
    this.sendToAgent({ agent, text: command.text, what: shortSkill(skill), cx });
  }

  // Sends an Overview row's action to the focused agent (context/client.js runInAgent); a failure says why.
  /** @param {{ agent: import("herdr").AgentInfo, text: string, what: string, cx: import("gpui-kit").Context }} params */
  sendToAgent({ agent, text, what, cx }) {
    cx.spawn(async () => {
      const r = await runInAgent({ terminal: agent.address, text });
      if (r.status === "error") notify({ title: `Did not send ${what} to ${agent.tab_name}`, body: getSendFailureText(r), level: "warning" });
    });
  }

  // The settings view, for the panel (its Linear connect and update check) and for the Settings dialog.
  // The dialog has no panel rows or Linear list: its case counts and state options stay empty, and it never reads the Hub's panel data.
  /** @param {{ isPanel: boolean }} params */
  makeSettingsView({ isPanel }) {
    return new SettingsView({
      session, getSettings: getPanelSettings, patchSettings, saveSkills,
      onLinearKeyChange: (cx) => { if (isPanel) this.reloadLinear(cx); },
      reloadRepoSkills: (cx) => loadFocusedRepo({ cx, repoId: session.repo.id, folder: session.repo.folder }),
      focusPanel: () => (isPanel ? this.handle : this.dialogHandle)?.focus(),
      openSelect,
      openCaseEditor: ({ tab, situation }) => {
        if (isPanel) this.openCaseEditorFor({ tab, situation });
        else openCaseEditor({ editor: { tab, situation, matches: null, preview: null }, skills: getPanelSettings().skills });
      },
      getCaseMatches: ({ tab, situation }) => (isPanel ? this.getCaseMatches({ tab, situation }) : null),
      getGroupOptions: () => (isPanel ? this.getGroupOptions() : []),
    });
  }

  /** @param {import("./settings.js").PanelTab} tab */
  mainView(tab) {
    switch (tab) {
      case "github": return this.githubView();
      case "linear": return this.linearView();
      case "oncall": return this.oncallView.render({ openSettings: (cx) => { openSettingsDialog({ section: "oncall", repo: session.repo }); cx.notify(); } });
      case "context": return this.contextView.render();
      case "review": return this.reviewView.render();
      default: {
        /** @type {never} */
        const unknownTab = tab;
        return unknownTab;
      }
    }
  }

  render(cx) {
    if (this.isSettingsDialog) return this.settingsView.render({ cx, handle: this.dialogHandle });
    if (this.gh44Dialog) return this.gh44Dialog.render();
    if (this.omniaIconsDialog) return this.omniaIconsDialog.render();
    if (this.reviewDialog) return this.reviewDialog.render();
    if (this.caseEditorDialog) return this.caseEditorDialog.render();
    if (this.rowDetailsDialog) return this.rowDetailsDialog.render();
    if (this.oncallTextDialog) return this.oncallTextDialog.render();
    if (this.oncallTriageDialog) return this.oncallTriageDialog.render();
    if (this.filterSavePopup) return this.filterSavePopup.render();
    if (this.reportView) return this.reportView.render();
    if (this.isMenu) return this.menuView();
    const settings = readPanelSettings();
    setFrame({ settings, tab: getShownTab({ saved: shared(STORE.tab), settings }) });
    try {
      return this.renderPanel(cx);
    } finally {
      setFrame(null);
    }
  }

  /** @param {import("gpui-kit").Context} cx */
  renderPanel(cx) {
    // Herdr re-renders on every space, tab or focus change: switch repos now instead of on the
    // next tick. render may not notify, and spawn runs its body at once, so the task sleeps
    // past this render before the tick (a notify inside render throws and strands the load).
    const folder = currentFolder();
    if (folder !== this.folder && folder !== this.pendingFolder) {
      this.pendingFolder = folder;
      cx.spawn(async (cx) => { await cx.sleep(0); this.pendingFolder = undefined; this.tick(cx); });
    }
    const t = theme();
    const tab = currentTab();
    const settings = getPanelSettings();
    const isLoading = inflight.has(this.githubKey) || inflight.has(this.linearKey) || this.oncallView.isLoading();
    // Flat on the layout's sheet: the sheet draws the rounded edge, its divider the line beside the terminals.
    return v_flex().id("hub").size_full().min_h(0).overflow_hidden().bg(t.background)
      .text_color(t.foreground).text_size(12)
      .track_focus(this.handle).on_key_down((e, cx) => this.handleKey(e, cx))
      // Only the root reports its size: the tab list gets the panel width less the bar's padding and buttons.
      .on_size_change((size, cx) => {
        const next = toLogicalPx(size.width) - TAB_BAR_CHROME;
        if (this.tabListWidth === next) return;
        this.tabListWidth = next;
        cx.notify();
      })
      .child(h_flex().id("hub-tabs").flex_none().h(TAB_BAR_HEIGHT).pl(EDGE - TAB_PADDING).pr(EDGE).gap(2).items_end().bg(t.background).border_b(1).border_color(t.border)
        // Let go anywhere else in the bar: the drag ends where it was.
        .on_mouse_up("left", (_e, cx) => { if (this.tabDrag) { this.tabDrag = null; cx.notify(); } })
        // Tabs scroll sideways in a narrow panel; refresh and settings stay pinned on the right.
        .child(h_flex().id("hub-tab-list").flex_1().min_w(0).h_full().gap(2).items_end().overflow_x_scroll()
          .children(this.headerTabs({ tab, settings })))
        .child(div().id("hub-refresh").flex_none().self_center().size(BAR_BUTTON_SIZE).flex().items_center().justify_center().rounded(6).cursor_pointer()
          .text_color(t.muted).hover((s) => s.bg(t.hover)).tooltip("Refresh")
          .on_click((_e, cx) => this.handleRefresh(cx))
          .child(isLoading ? svg(SPINNER_ICON).size(15).text_color(t.working).spin(SPINNER_PERIOD_MS) : svg(icon("refresh")).size(15)))
        .child(div().id("hub-settings").flex_none().self_center().size(BAR_BUTTON_SIZE).flex().items_center().justify_center().rounded(6).cursor_pointer()
          .text_color(t.muted).hover((s) => s.bg(t.hover))
          .tooltip("Settings")
          // On a Linear tab asking for its key, the dialog lands on the key.
          .on_click((_e, cx) => { openSettingsDialog({ section: this.isLinearKeyMissing() ? "linear" : null, repo: session.repo }); cx.notify(); })
          .child(svg(icon("settings")).size(15))))
      .child(this.mainView(tab));
  }
}

// Hub's methods from their own files.
mixMethods({ target: Hub, parts: [PanelDataMethods, CommandMethods, MenuViewMethods, CleanupMethods, GithubViewMethods, LinearViewMethods] });
