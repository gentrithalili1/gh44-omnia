// The On-call tab: today's numbers, what the AI decided, and an all-clear while nothing needs you.
// It reads the files the background service writes, toasts new nudges, and keeps the service's
// heartbeat fresh so alerts show in Herdr while it is open. Rows are the panel's strips.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState } from "gpui-base";
import { theme, shared, setShared, notify, run } from "herdr";
import { icon, palette, stop, splitButtonLook, dockShadow, GUTTER, MONO_FONT, DISABLED_OPACITY } from "../ui.js";
import { bay, button, statusLine } from "../controls.js";
import { getMissingSetup } from "./config.js";
import { getProvider } from "./providers/catalog.js";
import { getOncallSituation, getCaseActions, getDefaultSkill, getCaseRun, ASK_ACTION, CONTINUE_ACTION } from "../settings.js";
import { getOncallRowAction, getOncallRowMenu, getDecisionFacts, getRowDetails, getCaseRunPlace } from "../row-action.js";
import { getCaseLook, getCaseLabel } from "../case-editor.js";
import { openRowDetails } from "../row-details.js";
import { reportBody } from "./report-body.js";
import { focusAgent, openFolderTab } from "../actions.js";
import {
  ONCALL_VIEWS, ONCALL_FILTERS_STORE, ONCALL_DEFAULTS, SEVERITY_OPTIONS, DECIDED_BY_OPTIONS, TIME_OPTIONS, SEEN_OPTIONS, filterDecisions, getTodayStats, getNewNudges, needsAttention, seenKey, formatCost, isRerunPending, getCountdownLeft, ONCALL_SHOW_TODAY_STORE, isTodayShown, isCheckPending,
} from "./decisions.js";
import { touchHeartbeat, playAlertSound, requestCheckNow, requestRerun, openReport, continueInClaude } from "./client.js";
import { getRowClick, pruneSelection, selectAll, getSelectionBar, getSelectionKey, isUndoShown, getUndoText, getUndoTarget, UNDO_CLOSE_COMMAND, UNDO_MS } from "./selection.js";
import { loadOncallConfig, loadServiceStatus, loadDecisions, hasTrackerToken, startOncall, isDemo } from "../data.js";

/** @typedef {import("./decisions.js").Decision} Decision */
/** @typedef {import("./decisions.js").OncallViewId} OncallViewId */
/** @typedef {import("./selection.js").Selection} Selection */

const STORE = {
  seen: "hub.oncall.seen",
  // The newest decision already toasted; older nudges never toast again.
  toastedAt: "hub.oncall.toastedAt",
  // issueId -> when a re-run was asked for: its row spins until a newer decision lands.
  rerunning: "hub.oncall.rerunning",
};
// Files are read this often while the tab shows, and this often in the background (for toasts).
const READ_SHOWN_MS = 3_000;
const READ_HIDDEN_MS = 15_000;
const HEARTBEAT_MS = 10_000;
const KEEP_SEEN = 500;
const SECOND_MS = 1_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const COUNTDOWN_BAR_HEIGHT = 2;
// The all-clear badge and its rings.
const BADGE_SIZE = 64;
const RING_FROM = 64;
const RING_TO = 150;
const RING_PERIOD_MS = 2_600;
const HERO_HEIGHT = 180;
// The dock over the list's bottom: the selection bar, or the undo toast after Mark as seen.
const DOCK_HEIGHT = 44;
const DOCK_BOTTOM = 10;
// The list's bottom space while the dock shows, so its last row is not under it.
const DOCK_SPACE = DOCK_HEIGHT + DOCK_BOTTOM + 10;
const DOCK_BUTTON_SIZE = 28;
const UNDO_TIMER_HEIGHT = 2;
// A nudge's toast level, by its severity.
/** @type {Record<string, "error" | "warning" | "info">} */
const SEVERITY_LEVEL = { critical: "error", high: "warning" };
/** @type {Record<string, string>} */
const OUTCOME_TIP = { reported: "Needs attention", ignored: "Not for you", held: "Waiting for impact", failed: "Triage failed" };
// An On-call row's own actions, as its menu and details show them.
/** @type {Record<import("../row-action.js").OncallMenuId, { label: string, icon: string }>} */
export const ONCALL_MENU_ITEMS = {
  report: { label: "View report", icon: "resume" },
  continue: { label: "Continue in Claude", icon: "resume" },
  rerun: { label: "Re-run triage", icon: "refresh" },
  seen: { label: "Mark as seen", icon: "check" },
  unseen: { label: "Mark as unseen", icon: "check" },
};

// Kept at module scope, so a new panel copy shows the last read at once.
const state = {
  /** @type {import("./config.js").OncallConfig | null} */
  config: null,
  hasToken: false,
  /** @type {import("./client.js").ServiceStatus | null} */
  service: null,
  /** @type {Decision[]} */
  decisions: [],
  readAt: 0,
  heartbeatAt: 0,
  isReading: false,
  isStarting: false,
  // The last Check now: when, and the next check time the service had then.
  /** @type {{ at: number, nextPollAt: string | null } | null} */
  checkRequest: null,
};
const isChecking = () => isCheckPending({ request: state.checkRequest, nextPollAt: state.service?.nextPollAt ?? null, now: Date.now() });

/** @param {number} ms */
const formatSpan = (ms) => {
  if (ms < MINUTE_MS) return `${Math.max(0, Math.round(ms / SECOND_MS))}s`;
  if (ms < HOUR_MS) return `${Math.round(ms / MINUTE_MS)}m`;
  if (ms < DAY_MS) return `${Math.round(ms / HOUR_MS)}h`;
  return `${Math.round(ms / DAY_MS)}d`;
};

const getSeen = () => {
  const seen = shared(STORE.seen);
  return Array.isArray(seen) ? seen : [];
};
/** @param {Decision[]} decisions */
const markSeen = (decisions) => {
  const seen = getSeen();
  const added = decisions.map(seenKey).filter((k) => !seen.includes(k));
  if (added.length > 0) setShared(STORE.seen, [...seen, ...added].slice(-KEEP_SEEN));
};
/** @param {Decision[]} decisions */
const markUnseen = (decisions) => {
  const keys = decisions.map(seenKey);
  setShared(STORE.seen, getSeen().filter((k) => !keys.includes(k)));
};
/** @returns {Record<string, string>} */
const getRerunning = () => {
  const saved = shared(STORE.rerunning);
  return saved && typeof saved === "object" && !Array.isArray(saved)
    ? Object.fromEntries(Object.entries(saved).filter(([, at]) => typeof at === "string"))
    : {};
};
/** @param {Decision} decision */
const markRerunning = (decision) => setShared(STORE.rerunning, { ...getRerunning(), [decision.issueId]: new Date().toISOString() });
// The saved filters over the defaults; a value of the wrong kind falls back to its default.
/** @returns {import("./decisions.js").OncallFilters} */
const getOncallFilters = () => {
  const saved = shared(ONCALL_FILTERS_STORE);
  const s = saved && typeof saved === "object" && !Array.isArray(saved) ? Object.fromEntries(Object.entries(saved)) : {};
  /** @param {unknown} value */
  const texts = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string") : []);
  return {
    view: ONCALL_VIEWS.find((v) => v.id === s.view)?.id ?? ONCALL_DEFAULTS.view,
    severities: texts(s.severities),
    projects: texts(s.projects),
    decidedBy: texts(s.decidedBy),
    time: TIME_OPTIONS.find((o) => o.value === s.time)?.value ?? ONCALL_DEFAULTS.time,
    seen: SEEN_OPTIONS.find((o) => o.value === s.seen)?.value ?? ONCALL_DEFAULTS.seen,
  };
};

// trackerName: the issue tracker the row came from, for "Open in Sentry" and the prompts.
/** @typedef {{ claudePath: string | null, codeFolder: string | null, trackerName: string }} RunConfig */
// What every row of one render reads.
// drawnIds: the rows the list draws, for a shift+click range.
/**
 * @typedef {{ rowSkills: import("../settings.js").Skills, rerunning: Record<string, string>, runConfig: RunConfig, currentShortId: string | null, now: number,
 *   drawnIds: string[] }} RowContext
 */
// Rows drawn at first and added by each "Show more".
const ROW_PAGE = 50;
const ASK = ASK_ACTION;

// What a skill or Ask gets: the issue, and the AI's report when there is one.
/** @param {{ decision: Decision, trackerName: string }} params */
const describeIssue = ({ decision: d, trackerName }) => `${trackerName} issue ${d.shortId} (${d.title}): ${d.url}${d.reportPath ? `. The on-call triage report is at ${d.reportPath}` : ""}`;

// A skill (or Ask) on an issue, in a new Claude tab in the code folder (else where Herdr starts tabs),
// in that folder's space, a new one when none is open.
// Its case's Where may send it to a background tab; Ask and Continue always open in front.
/** @param {{ skill: string, decision: Decision, config: RunConfig, caseWhere: import("../settings.js").CaseWhere }} params */
export function runSkillOnIssue({ skill, decision, config, caseWhere }) {
  if (isDemo()) return;
  if (skill === CONTINUE_ACTION) {
    if (!continueInClaude({ decision, config })) notify({ title: `${decision.shortId} has no Claude session`, body: "Only issues the AI looked at have one.", level: "info" });
    return;
  }
  const { isBackground } = getCaseRunPlace({
    caseWhere, where: "here", role: skill === ASK ? "ask" : "other", hasWorktreeTarget: false, hasWorktree: false, isBackgroundDefault: false,
  });
  const prompt = skill === ASK
    ? `Read ${describeIssue({ decision, trackerName: config.trackerName })}. Then wait for my questions. Change no code.`
    : `/${skill} ${describeIssue({ decision, trackerName: config.trackerName })}`;
  const name = `${decision.shortId} ${skill === ASK ? "ask" : skill.replace(/^gh44-/, "")}`;
  openFolderTab({ name, folder: config.codeFolder, argv: [config.claudePath ?? "claude", prompt], focus: !isBackground });
  if (isBackground) notify({ title: `Started ${name}`, body: "Running in the background. Herdr tells you when it needs you or is done.", level: "info" });
}

// One of a row's own actions. A menu popup runs it itself; nothing is handed to the panel.
/** @param {{ action: import("../row-action.js").OncallMenuId, decision: Decision, config: RunConfig }} params */
export async function runOncallAction({ action, decision, config }) {
  switch (action) {
    case "report":
      if (!openReport({ decision, trackerName: config.trackerName })) notify({ title: `${decision.shortId} has no report`, body: "Only issues the AI looked at have one. Re-run the triage to make one.", level: "info" });
      return;
    case "continue":
      runSkillOnIssue({ skill: CONTINUE_ACTION, decision, config, caseWhere: "default" });
      return;
    case "seen":
      markSeen([decision]);
      return;
    case "unseen":
      markUnseen([decision]);
      return;
    case "rerun": {
      const r = await requestRerun(decision.issueId);
      if (r.status === "success") markRerunning(decision);
      else notify({ title: "Could not ask for a re-run", body: r.message, level: "warning" });
      return;
    }
    default: {
      /** @type {never} */
      const unknownAction = action;
      return unknownAction;
    }
  }
}

export class OncallView {
  /** @param {{ hub: any }} params */
  constructor({ hub }) {
    this.hub = hub;
    this.search = InputState.new({ placeholder: "Search ID, title or project" });
    this.search.on("change", (_e, cx) => { this.rowLimit = ROW_PAGE; cx.notify(); });
    // How many rows the list draws; "Show more" adds ROW_PAGE.
    this.rowLimit = ROW_PAGE;
    this.search.on("focus", (_e, cx) => { hub.isSearchFocused = true; cx.notify(); });
    this.search.on("blur", (_e, cx) => { hub.isSearchFocused = false; cx.notify(); });
    // The rows picked for Mark as seen, by issue id; pruned to the drawn rows each render.
    /** @type {Selection} */
    this.selection = { ids: [], anchor: null };
    // The row under the pointer: its holder shows the checkbox.
    /** @type {string | null} */
    this.hoveredId = null;
    // The last Mark as seen, while its toast can undo it.
    /** @type {import("./selection.js").Undo | null} */
    this.undo = null;
    // The rows matching the filters at the last render: what cmd+A picks.
    /** @type {Decision[]} */
    this.drawn = [];
  }

  // A new selection hides the undo toast.
  /** @param {Selection} selection */
  setSelection(selection) {
    if (selection.ids.length > 0) this.undo = null;
    this.selection = selection;
  }

  // Esc and cmd+A while the list has focus (the panel calls this first on the On-call tab).
  // Returns true when the key was the selection's.
  /** @param {import("gpui-kit").KeyEvent} e */
  handleKey(e) {
    const key = getSelectionKey(e.keystroke);
    switch (key) {
      case null:
        return false;
      case "clear":
        if (this.selection.ids.length === 0) return false;
        this.clearSelection();
        return true;
      case "selectAll":
        this.selectAllDrawn();
        return true;
      default: {
        /** @type {never} */
        const unknownKey = key;
        return unknownKey;
      }
    }
  }

  clearSelection() {
    this.setSelection({ ...this.selection, ids: [] });
  }

  // cmd+A and Select all: every row the list draws (not the ones past Show more).
  selectAllDrawn() {
    this.setSelection(selectAll({ selection: this.selection, shown: this.drawn.map((d) => d.issueId) }));
  }

  // Marks the picks in Needs you as seen, clears the selection and shows the undo toast.
  /** @param {Decision[]} toMark */
  handleMarkSeen(toMark) {
    if (toMark.length === 0) return;
    markSeen(toMark);
    this.selection = { ...this.selection, ids: [] };
    this.undo = { decisions: toMark, at: Date.now() };
  }

  // ⌘Z anywhere in the Omnia layout (gh44-omnia.undo): the On-call undo while its toast shows,
  // else the agents list's undo close.
  handleUndoKey() {
    const target = getUndoTarget({ undo: this.undo, now: Date.now() });
    switch (target) {
      case "oncall":
        this.handleUndo();
        return;
      case "close":
        run(UNDO_CLOSE_COMMAND);
        return;
      default: {
        /** @type {never} */
        const unknownTarget = target;
        return unknownTarget;
      }
    }
  }

  handleUndo() {
    if (this.undo) markUnseen(this.undo.decisions);
    this.undo = null;
  }

  // Every panel tick: keep the heartbeat fresh, read the service's files now and then, toast new
  // nudges, and redraw each second while the tab shows (the next-check countdown).
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    const now = Date.now();
    if (state.config?.isOn && now - state.heartbeatAt > HEARTBEAT_MS) {
      state.heartbeatAt = now;
      void touchHeartbeat();
    }
    const every = isShown ? READ_SHOWN_MS : READ_HIDDEN_MS;
    if (!state.isReading && now - state.readAt > every) {
      state.isReading = true;
      state.readAt = now;
      cx.spawn(async (cx) => {
        try {
          await this.read();
        } finally {
          state.isReading = false;
          cx.notify();
        }
      });
    }
    if (isShown) cx.notify();
  }

  async read() {
    const [config, hasToken, service, decisions] = await Promise.all([loadOncallConfig(), hasTrackerToken(), loadServiceStatus(), loadDecisions()]);
    Object.assign(state, { config, hasToken, service, decisions });
    if (!isDemo()) this.toastNewNudges();
  }

  // A toast per new nudge since the last one toasted. The very first read only remembers where it is:
  // now when there is no decision yet, so the first nudge after setup still toasts.
  toastNewNudges() {
    const since = shared(STORE.toastedAt);
    if (typeof since !== "string") {
      setShared(STORE.toastedAt, state.decisions[0]?.decidedAt ?? new Date().toISOString());
      return;
    }
    const nudges = getNewNudges({ decisions: state.decisions, since });
    if (nudges.length === 0) return;
    setShared(STORE.toastedAt, nudges[0].decidedAt);
    for (const d of nudges.slice().reverse()) {
      notify({
        title: `${(d.severity ?? "").toUpperCase()} · ${d.shortId}`,
        body: d.summary,
        level: SEVERITY_LEVEL[d.severity ?? ""] ?? "info",
        action: { name: "gh44-omnia.oncall" },
      });
    }
    if (state.config?.isSoundOn) void playAlertSound();
  }

  /** @returns {number | null} */
  unseenCount() {
    if (!state.config) return null;
    return getTodayStats({ decisions: state.decisions, seen: getSeen(), now: new Date() }).unseen;
  }

  // ---------- view ----------

  /** @param {{ openSettings: (cx: import("gpui-kit").Context) => void }} params */
  render({ openSettings }) {
    const t = theme();
    const config = state.config;
    if (!config) return this.hub.skeleton();
    const missing = getMissingSetup({ config, hasToken: state.hasToken });
    if (missing) {
      return this.hero({
        tone: "neutral", iconName: "oncall", title: "Set up On-call",
        body: `Connect ${getProvider(config.provider).name}, pick your projects and tell the AI what matters to you. It checks in the background and notifies you only for that.`,
        action: { label: "Open settings", onClick: openSettings },
      });
    }
    // Off call: nothing but the way back on.
    if (!config.isOn && !state.service?.isRunning) {
      return this.hero({
        tone: "neutral", iconName: "oncall", title: "Off call",
        body: "No checks and no nudges until you go on call.",
        action: { label: state.isStarting ? "Starting…" : "Go on call", onClick: (cx) => this.handleGoOnCall(cx) },
      });
    }
    const filters = getOncallFilters();
    const seen = getSeen();
    const search = this.search.value();
    const shown = filterDecisions({ decisions: state.decisions, filters, search, seen });
    // The rows the list draws: what the selection, cmd+A and a shift+click range work on.
    const drawn = shown.slice(0, this.rowLimit);
    const drawnIds = drawn.map((d) => d.issueId);
    this.drawn = drawn;
    this.selection = pruneSelection({ selection: this.selection, shown: drawnIds });
    if (!isUndoShown({ undo: this.undo, now: Date.now() })) this.undo = null;
    const defs = this.filterDefs(filters);
    const hasFilters = defs.some((def) => {
      const value = filters[def.field];
      return Array.isArray(value) ? value.length > 0 : value !== ONCALL_DEFAULTS[def.field];
    });
    const isAllClear = filters.view === "attention" && shown.length === 0 && !search.trim() && !hasFilters;
    // What every row reads, worked out once per render: it re-renders every second.
    /** @type {RowContext} */
    const context = {
      rowSkills: this.hub.getOncallSkills(),
      rerunning: getRerunning(),
      runConfig: { claudePath: config.claudePath ?? null, codeFolder: config.codeFolder ?? null, trackerName: getProvider(config.provider).name },
      currentShortId: state.service?.current?.shortId ?? null,
      now: Date.now(),
      drawnIds,
    };
    const rows = drawn.map((d) => this.entry({ decision: d, isSeen: seen.includes(seenKey(d)), context }));
    const hiddenCount = shown.length - rows.length;
    this.hub.visible.oncall = rows.map((r, index) => ({ ...r, index: index + 1 }));
    const dock = this.dock({ drawn, seen, now: context.now });
    const listSpace = dock ? DOCK_SPACE : 4;
    return v_flex().flex_1().min_h(0)
      .child(v_flex().flex_none().px(GUTTER).pt(12).pb(10).gap(10).border_b(1).border_color(t.border)
        .child(this.hub.searchRow({ store: ONCALL_FILTERS_STORE, scopeDef: this.viewDef(seen), state: this.search, defs }))
        .child(this.statusBar({ config }))
        .when(isTodayShown(shared(ONCALL_SHOW_TODAY_STORE)), (el) => el.child(this.statTiles(seen))))
      // The list and the dock over its bottom.
      .child(v_flex().relative().flex_1().min_h(0)
        // All clear sits in the middle of the free space; a list scrolls from the top.
        .when(isAllClear, (el) => el.child(v_flex().id("oncall-list").flex_1().min_h(0)
          .on_mouse_down("left", () => this.hub.handle.focus())
          .child(v_flex().flex_1().min_h(0).justify_center().child(this.allClear()))))
        .when(!isAllClear, (el) => el.child(v_flex().id("oncall-list").flex_1().min_h(0).pt(12).pb(listSpace).overflow_y_scrollbar().track_scroll(this.hub.scroll)
          .on_mouse_down("left", () => this.hub.handle.focus())
          .children(rows.length ? rows.map((r) => r.element) : [this.hub.message({ title: "Nothing here", body: hasFilters || search.trim() ? "No decisions match these filters." : "No decisions in this view yet." })])
          .when(hiddenCount > 0, (list) => list.child(this.showMoreRow(hiddenCount)))))
        .when(dock !== null, (el) => el.child(dock)));
  }

  // The selection bar while rows are picked, else the undo toast while it shows, else nothing.
  /** @param {{ drawn: Decision[], seen: string[], now: number }} params */
  dock({ drawn, seen, now }) {
    if (this.selection.ids.length > 0) {
      const selected = drawn.filter((d) => this.selection.ids.includes(d.issueId));
      return this.selectionBar(getSelectionBar({ selected, shownCount: drawn.length, seen }));
    }
    if (this.undo && isUndoShown({ undo: this.undo, now })) return this.undoToast({ undo: this.undo, now });
    return null;
  }

  // The dock's box: raised, over the list's bottom, with a deep shadow. Clicks stop at it.
  /** @param {string} id */
  dockBox(id) {
    const t = theme();
    return dockShadow(h_flex().id(id).absolute().left(GUTTER - 4).right(GUTTER - 4).bottom(DOCK_BOTTOM).h(DOCK_HEIGHT).gap(6).items_center()
      .bg(t.raised).border(1).border_color(t.input).rounded(8)
      .on_mouse_down("left", () => this.hub.handle.focus())
      .on_click(stop));
  }

  // A square icon button in the dock: the bar's checkbox, cancel and the toast's dismiss.
  /** @param {{ id: string, iconName: string, iconSize: number, color: string, tip: string, onClick: () => void }} params */
  dockIconButton({ id, iconName, iconSize, color, tip, onClick }) {
    const t = theme();
    return div().id(id).size(DOCK_BUTTON_SIZE).flex_none().flex().items_center().justify_center().rounded(6).text_color(color)
      .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(); cx.notify(); })
      .child(svg(icon(iconName)).size(iconSize));
  }

  // [☐ 3 selected  Select all 12          ✓ Mark as seen | ✕]: the checkbox is mixed while only some
  // rows are picked (a click picks them all) and checked when all are (a click clears).
  /** @param {ReturnType<typeof getSelectionBar>} bar */
  selectionBar(bar) {
    const t = theme();
    const look = splitButtonLook({ t, style: "suggested" });
    const { shownCount } = bar;
    const clear = () => this.clearSelection();
    const pickAll = () => this.selectAllDrawn();
    const mark = h_flex().id("oncall-bar-mark").h(DOCK_BUTTON_SIZE).flex_none().px(9).gap(5).items_center().rounded(6).border(1)
      .text_size(12).font_medium().tooltip(bar.markTip)
      .when(bar.isMarkDisabled, (el) => el.bg(t.popover).border_color(t.input).text_color(t.muted).opacity(DISABLED_OPACITY))
      .when(!bar.isMarkDisabled, (el) => el.bg(look.bg).border_color(look.border).text_color(look.text).cursor_pointer()
        .hover((s) => s.bg(look.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); this.handleMarkSeen(bar.toMark); cx.notify(); }))
      .child(svg(icon("check")).size(13))
      .child(div().child(bar.markLabel));
    return this.dockBox("oncall-selection-bar").pl(7).pr(6)
      .child(this.dockIconButton({
        id: "oncall-bar-check", iconName: bar.isAll ? "checkbox-checked" : "checkbox-some", iconSize: 15, color: t.accent,
        tip: bar.isAll ? "Deselect all" : `Select all ${shownCount}`, onClick: bar.isAll ? clear : pickAll,
      }))
      .child(div().flex_none().text_size(12.5).font_semibold().child(`${bar.count} selected`))
      .when(!bar.isAll, (el) => el.child(div().id("oncall-bar-all").flex_none().px(6).py(4).rounded(5).text_size(12).text_color(t.accent)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); pickAll(); cx.notify(); })
        .child(`Select all ${shownCount}`)))
      .child(div().flex_1().min_w(0))
      .child(mark)
      .child(div().w(1).h(20).mx(2).flex_none().bg(t.input))
      .child(this.dockIconButton({ id: "oncall-bar-cancel", iconName: "x", iconSize: 12, color: t.muted, tip: "Cancel · Esc", onClick: clear }));
  }

  // [✓ Marked 3 issues as seen · out of Needs you   Undo ⌘Z  ✕], with a thin bar running out over UNDO_MS.
  /** @param {{ undo: import("./selection.js").Undo, now: number }} params */
  undoToast({ undo, now }) {
    const t = theme();
    const left = Math.max(0, Math.round((1 - (now - undo.at) / UNDO_MS) * 100));
    return this.dockBox("oncall-undo-toast").pl(12).pr(6).gap(10).overflow_hidden()
      .child(svg(icon("check")).size(14).flex_none().text_color(palette(t).success))
      .child(h_flex().flex_1().min_w(0).gap(4).text_size(12.5)
        .child(div().flex_none().child(getUndoText(undo.decisions.length)))
        .child(div().min_w(0).truncate().text_color(t.muted).child("· out of Needs you")))
      .child(h_flex().id("oncall-undo").flex_none().px(8).py(5).gap(6).items_center().rounded(5).text_size(12).font_semibold().text_color(t.accent)
        .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Undo · ⌘Z")
        .on_click((_e, cx) => { cx.stop_propagation(); this.handleUndo(); cx.notify(); })
        .child("Undo")
        .child(div().font_family(MONO_FONT).text_size(10.5).font_normal().text_color(t.dim).child("⌘Z")))
      .child(this.dockIconButton({ id: "oncall-undo-dismiss", iconName: "x", iconSize: 11, color: t.muted, tip: "Dismiss", onClick: () => { this.undo = null; } }))
      .child(div().absolute().left(0).bottom(0).h(UNDO_TIMER_HEIGHT).w(`${left}%`).bg(t.muted).opacity(0.6).transition("width", SECOND_MS));
  }

  // ● Listening to 5 projects · next check in 29s · [Check now] (or [Go on call]), and under it a
  // thin bar that fills up until the next check.
  /** @param {{ config: import("./config.js").OncallConfig }} params */
  statusBar({ config }) {
    const t = theme();
    const service = state.service;
    const isRunning = Boolean(service?.isRunning);
    const projects = `${config.projects.length} project${config.projects.length === 1 ? "" : "s"}`;
    const nextIn = service?.nextPollAt ? Date.parse(service.nextPollAt) - Date.now() : null;
    // The issue the AI triages right now, in place of the countdown.
    const current = isRunning && !service?.lastError ? service?.current ?? null : null;
    const listening = `Listening to ${projects}${nextIn !== null && nextIn > 0 ? ` · next check in ${formatSpan(nextIn)}` : ""}`;
    /** @returns {{ tone: import("../controls.js").StatusTone, text: string }} */
    const getLine = () => {
      if (!isRunning) return { tone: "off", text: config.isOn ? "On call, the service is starting…" : `Off call · ${projects} set up` };
      if (service?.lastError) return { tone: "warning", text: `Last check failed: ${service.lastError.message}` };
      if (current) return { tone: "checking", text: `Triaging ${current.shortId}: ${current.title} · ${projects}` };
      return { tone: "connected", text: listening };
    };
    // [↻ Check now | ▾] while the service runs, else [Go on call | ▾]: the strips' split button and
    // ▾ menu, which holds Triage issue.
    const getAction = () => {
      if (config.isOn && !isRunning) return null;
      /** @type {import("../row-action.js").RowMenuSection[]} */
      const sections = [{ id: "more", title: null, items: [{ kind: "command", id: "triage", label: "Triage issue", icon: "play", command: "gh44-omnia.oncall-triage" }] }];
      const menu = { tab: "oncall", skills: /** @type {string[]} */ ([]), sections };
      const primary = isRunning
        ? { label: isChecking() ? "Checking…" : "Check now", icon: "refresh", isLoading: isChecking(), tip: "Check the tracker now", run: (/** @type {import("gpui-kit").Context} */ cx) => this.handleCheckNow(cx) }
        : { label: state.isStarting ? "Starting…" : "Go on call", icon: "oncall", isLoading: state.isStarting, tip: "Start the checks in the background", run: (/** @type {import("gpui-kit").Context} */ cx) => this.handleGoOnCall(cx) };
      return this.hub.stripButton({ id: "oncall-status-action", primary: { ...primary, style: "quiet", status: null }, menu });
    };
    const isCountingDown = !current && isRunning && !service?.lastError && nextIn !== null && nextIn > 0;
    const filled = Math.round((1 - getCountdownLeft({ msLeft: nextIn ?? 0, periodMs: config.pollMinutes * MINUTE_MS })) * 100);
    return v_flex().id("oncall-status").gap(2)
      .child(statusLine({ id: "oncall-status", ...getLine(), action: getAction(), tip: current ? `The AI is triaging ${current.shortId}: ${current.title}` : null }))
      .when(isCountingDown, (el) => el.child(div().w_full().h(COUNTDOWN_BAR_HEIGHT).rounded(1).bg(t.border).overflow_hidden()
        .child(div().h_full().w(`${filled}%`).bg(palette(t).success))));
  }

  /** @param {import("gpui-kit").Context} cx */
  handleCheckNow(cx) {
    if (isChecking()) return;
    state.checkRequest = { at: Date.now(), nextPollAt: state.service?.nextPollAt ?? null };
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await requestCheckNow();
      if (r.status === "success") return;
      state.checkRequest = null;
      notify({ title: "Could not ask for a check", body: r.message, level: "warning" });
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleGoOnCall(cx) {
    if (!state.config || state.isStarting || isDemo()) return;
    state.isStarting = true;
    cx.notify();
    const config = state.config;
    cx.spawn(async (cx) => {
      const r = await startOncall(config);
      state.isStarting = false;
      if (r.status === "success") state.config = r.config;
      else notify({ title: "Could not start On-call", body: r.message, level: "warning" });
      state.readAt = 0;
      cx.notify();
    });
  }

  // Today: triaged, AI checked, unseen, AI cost.
  /** @param {string[]} seen */
  statTiles(seen) {
    const t = theme();
    const stats = getTodayStats({ decisions: state.decisions, seen, now: new Date() });
    const tiles = [
      { id: "triaged", value: String(stats.triaged), label: "Triaged", tip: `${stats.filtered} filtered without AI` },
      { id: "ai", value: String(stats.investigated), label: "AI checked", tip: "Looked at by the AI today" },
      { id: "unseen", value: String(stats.unseen), label: "Unseen", tip: "Nudges you have not opened", tone: stats.unseen > 0 ? palette(t).danger : null },
      { id: "cost", value: formatCost(stats.costUsd), label: "AI cost", tip: "What today's triage cost" },
    ];
    return bay({
      title: "Today",
      children: [h_flex().gap(6).children(tiles.map((tile) => v_flex().id(`oncall-stat-${tile.id}`).flex_1().min_w(0).px(10).py(6).gap(1).rounded(4)
        .bg(t.popover).border(1).border_color(t.border).tooltip(tile.tip)
        .child(div().font_family(MONO_FONT).text_size(16).font_semibold().text_color(tile.tone ?? t.foreground).truncate().child(tile.value))
        .child(div().text_size(11).text_color(t.muted).truncate().child(tile.label))))],
    });
  }

  // The scope select in the search box: Needs you, All, Filtered, each with its count (Needs you
  // counts its unseen rows, the ones it shows).
  /** @param {string[]} seen */
  viewDef(seen) {
    const unseen = getTodayStats({ decisions: state.decisions, seen, now: new Date() }).unseen;
    /** @param {OncallViewId} view */
    const count = (view) => (view === "attention" ? String(unseen) : String(filterDecisions({ decisions: state.decisions, filters: { view }, search: "", seen }).length));
    return { title: "Show", field: "view", isMulti: false, options: ONCALL_VIEWS.map((v) => ({ value: v.id, label: `${v.label} · ${count(v.id)}` })) };
  }

  // The Filters menu: like the GitHub and Linear tabs', over the decisions on disk.
  /** @param {import("./decisions.js").OncallFilters} filters */
  filterDefs(filters) {
    // The projects picked in settings, and any older decisions came from.
    const picked = state.config?.projects.map((p) => p.slug) ?? [];
    const projects = [...new Set([...picked, ...state.decisions.map((d) => d.project), ...filters.projects].filter(Boolean))].sort();
    /** @type {{ title: string, field: keyof import("./decisions.js").OncallFilters, isMulti: boolean, options: { value: string, label: string }[] }[]} */
    const defs = [
      { title: "Severity", field: "severities", isMulti: true, options: SEVERITY_OPTIONS },
      { title: "Project", field: "projects", isMulti: true, options: projects.map((p) => ({ value: p, label: p })) },
      { title: "Decided by", field: "decidedBy", isMulti: true, options: DECIDED_BY_OPTIONS },
      { title: "Time", field: "time", isMulti: false, options: TIME_OPTIONS },
      { title: "Seen", field: "seen", isMulti: false, options: SEEN_OPTIONS },
    ];
    return defs;
  }

  // A pulsing badge with rings going out, "All clear", and what keeps watching.
  allClear() {
    const t = theme();
    const green = palette(t).success;
    const service = state.service;
    const isRunning = Boolean(service?.isRunning);
    /** @param {number} delay */
    const ring = (delay) => div().absolute().rounded(RING_TO).border(1.5).border_color(green)
      .w(RING_FROM).h(RING_FROM)
      .loop("width", { from: RING_FROM, to: RING_TO, period: RING_PERIOD_MS + delay, easing: "ease-out" })
      .loop("height", { from: RING_FROM, to: RING_TO, period: RING_PERIOD_MS + delay, easing: "ease-out" })
      .loop("opacity", { from: 0.55, to: 0, period: RING_PERIOD_MS + delay, easing: "ease-out" });
    const badge = div().size(BADGE_SIZE).rounded(BADGE_SIZE).flex().items_center().justify_center()
      .bg(`${green}26`).border(1).border_color(`${green}66`)
      .child(svg(icon("check")).size(28).text_color(green));
    return v_flex().id("oncall-all-clear").flex_none().pt(18).pb(24).gap(10).items_center()
      .child(div().relative().w_full().h(HERO_HEIGHT).flex().items_center().justify_center()
        .when(isRunning, (el) => el.child(ring(0)).child(ring(700)))
        .child(badge))
      .child(div().text_size(22).font_bold().text_color(t.foreground).child(isRunning ? "All clear" : "Nothing needs you"))
      .child(div().px(24).text_size(12).text_color(t.dim).text_center().child(isRunning ? "Nothing that matches your rules needs you right now." : "Go on call to keep watching in the background."));
  }

  // "Show 26 more": the list draws ROW_PAGE rows at a time.
  /** @param {number} hiddenCount */
  showMoreRow(hiddenCount) {
    const t = theme();
    return div().id("oncall-show-more").flex_none().mx(GUTTER - 4).my(6).h(28).flex().items_center().justify_center().rounded(6)
      .text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { this.rowLimit += ROW_PAGE; cx.notify(); })
      .child(`Show ${Math.min(ROW_PAGE, hiddenCount)} more of ${hiddenCount}`);
  }

  // One strip: the holder in its case's tone, the title over its short id and facts, and the split
  // button with the case's main action (row-action.js getOncallRowAction) and its menu.
  /** @param {{ decision: Decision, isSeen: boolean, context: RowContext }} params */
  entry({ decision: d, isSeen, context }) {
    const { runConfig, rowSkills, now } = context;
    const id = `oncall-${d.issueId}`;
    const situation = getOncallSituation(d);
    const skills = getCaseActions({ skills: rowSkills, tab: "oncall", situation }).filter((skill) => skill !== CONTINUE_ACTION || Boolean(d.sessionId));
    const defaultSkill = getDefaultSkill({ skills: rowSkills, tab: "oncall", situation });
    const caseRun = getCaseRun({ skills: rowSkills, tab: "oncall", situation });
    const { agent, rowAgent } = this.hub.findOncallAgent(d.shortId);
    // A re-run waiting for its new decision, or the AI on this issue right now.
    const isTriaging = isRerunPending({ decision: d, requestedAt: context.rerunning[d.issueId], now }) || context.currentShortId === d.shortId;
    /** @param {{ skill: string }} params */
    const start = ({ skill }) => runSkillOnIssue({ skill, decision: d, config: runConfig, caseWhere: caseRun.where });
    const action = getOncallRowAction({
      situation, isTriaging, agent: rowAgent, skill: defaultSkill && skills.includes(defaultSkill) ? defaultSkill : null,
      hasReport: Boolean(d.reportPath), trackerName: runConfig.trackerName, afterDone: caseRun.afterDone, now,
    });
    /** @returns {(cx: import("gpui-kit").Context) => void} */
    const toRun = () => {
      switch (action.kind) {
        case "triaging": return () => {};
        case "agent": return () => { if (agent) focusAgent(agent); };
        case "skill": return () => { if (action.skill) start({ skill: action.skill }); };
        case "report": return () => { void runOncallAction({ action: "report", decision: d, config: runConfig }); };
        case "link": return (cx) => cx.open_url(d.url);
        default: {
          /** @type {never} */
          const unknownKind = action.kind;
          return unknownKind;
        }
      }
    };
    const primary = { ...action, run: toRun() };
    const trackerLink = { label: `Open in ${runConfig.trackerName}`, icon: "oncall", url: d.url };
    const sections = getOncallRowMenu({
      suggested: skills, list: rowSkills.oncall.list, hasReport: Boolean(d.reportPath), hasSession: Boolean(d.sessionId),
      isSeen: needsAttention(d) ? isSeen : null, trackerLink, hasAgent: Boolean(agent),
    });
    const menu = {
      tab: "oncall", situation, rowId: id, skills, sections, agent: agent ? { space: agent.space, tab: agent.tab } : null,
      oncall: { decision: d, config: runConfig, caseWhere: caseRun.where, isTriaging },
    };
    const holder = { ...getCaseLook(situation), tip: d.severity ? `${d.severity} · ${OUTCOME_TIP[d.outcome]}` : OUTCOME_TIP[d.outcome] };
    /** @param {{ action: import("../row-action.js").OncallMenuId }} params */
    const runAction = ({ action: actionId }) => runOncallAction({ action: actionId, decision: d, config: runConfig });
    const openDetails = () => {
      const details = getRowDetails({ row: { kind: "decision", decision: d }, skills: rowSkills, menu: sections, agent: rowAgent, worktree: null, repoMain: null, main: action.skill, now });
      openRowDetails({
        ...details, tab: "oncall", rowId: id, situation, holder, title: d.title, links: [trackerLink], reportPath: d.reportPath ?? null,
        refs: [d.shortId, ...(d.project ? [d.project] : [])], caseLabel: getCaseLabel({ tab: "oncall", situation }),
      });
    };
    const isPicked = this.selection.ids.includes(d.issueId);
    const select = {
      isSelected: isPicked,
      isBoxShown: this.selection.ids.length > 0 || this.hoveredId === d.issueId,
      /** @param {{ modifiers: import("gpui-kit").Modifiers, isOnBox: boolean }} params */
      onClick: ({ modifiers, isOnBox }) => {
        const click = getRowClick({ selection: this.selection, shown: context.drawnIds, id: d.issueId, modifiers, isOnBox });
        this.setSelection(click.selection);
        return click.kind === "select";
      },
      /** @param {{ isHovered: boolean, cx: import("gpui-kit").Context }} params */
      onHover: ({ isHovered, cx }) => {
        if (isHovered) this.hoveredId = d.issueId;
        else if (this.hoveredId === d.issueId) this.hoveredId = null;
        cx.notify();
      },
    };
    const element = this.hub.strip({
      id, holder, title: d.title, isTitleDim: d.outcome !== "reported", primary, menu, openDetails, select,
      meta: this.hub.metaLine({
        id: d.shortId,
        refs: [{ text: d.shortId, url: d.url, tip: `Open in ${runConfig.trackerName}` }],
        facts: getDecisionFacts({ decision: d, isUnseen: needsAttention(d) && !isSeen, now }),
      }),
    });
    return { id, url: d.url, element, primary: primary.run, actions: skills, start, openDetails, runAction };
  }

  // The rows the list shows now, with their case and a preview for the case editor; null before the first read.
  /** @returns {{ ref: string, situation: import("../settings.js").Situation, toPreview: () => import("../case-editor.js").CasePreview }[] | null} */
  shownItems() {
    const config = state.config;
    if (!config) return null;
    const seen = getSeen();
    const trackerName = getProvider(config.provider).name;
    return filterDecisions({ decisions: state.decisions, filters: getOncallFilters(), search: this.search.value(), seen }).map((d) => {
      const situation = getOncallSituation(d);
      return {
        ref: d.shortId, situation,
        toPreview: () => ({
          title: d.title, meta: [d.shortId, ...getDecisionFacts({ decision: d, isUnseen: false })].join(" · "),
          holder: getCaseLook(situation), targetLabel: d.shortId, isMergeReady: false, hasWorktreeTarget: false, hasWorktree: false,
          oncall: { hasReport: Boolean(d.reportPath), trackerName },
        }),
      };
    });
  }

  // The "hero" for set up: an icon, a title, a line and one button.
  /** @param {{ tone: string, iconName: string, title: string, body: string, action: { label: string, onClick: (cx: import("gpui-kit").Context) => void } }} params */
  hero({ tone, iconName, title, body, action }) {
    const t = theme();
    const color = palette(t)[tone];
    return v_flex().flex_1().min_h(0).px(24).gap(10).items_center().justify_center()
      .child(div().size(BADGE_SIZE).rounded(BADGE_SIZE).flex().items_center().justify_center().bg(t.surface).border(1).border_color(t.border)
        .child(svg(icon(iconName)).size(26).text_color(color)))
      .child(div().text_size(18).font_bold().text_color(t.foreground).child(title))
      .child(div().text_size(12).text_color(t.dim).text_center().child(body))
      .child(button({ id: "oncall-hero-action", label: action.label, variant: "primary", onClick: action.onClick }));
  }
}

// The report tab (props.report): the AI's markdown, with the issue's tracker one click away.
export class ReportView {
  /** @param {{ path: string, title: string, url: string, trackerName?: string }} report */
  constructor(report) {
    this.report = report;
    /** @type {string | null} */
    this.text = null;
  }

  /** @param {import("gpui-kit").Context} cx @param {(path: string) => Promise<string | null>} load */
  load(cx, load) {
    cx.spawn(async (cx) => {
      this.text = (await load(this.report.path)) ?? "The report is gone. Re-run the triage to write a new one.";
      cx.notify();
    });
  }

  render() {
    const t = theme();
    return v_flex().id("oncall-report").size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(h_flex().flex_none().h(36).px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg(icon("oncall")).size(14).text_color(t.accent))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().child(this.report.title))
        .child(div().id("report-tracker").h(24).px(10).flex().items_center().rounded(6).border(1).border_color(t.border).text_size(12)
          .cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => cx.open_url(this.report.url)).child(`Open in ${this.report.trackerName ?? "tracker"}`)))
      .child(div().id("oncall-report-body").flex_1().min_h(0).overflow_y_scrollbar().px(18).py(14).text_size(13)
        .child(this.text === null ? div().text_color(t.dim).child("Loading the report…") : reportBody({ id: "oncall-report", text: this.text })));
  }

}
