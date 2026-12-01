// The Calendar tab: my events today and tomorrow from the Brain watcher's calendar.json, each with
// the work it names and the action that fits (write the standup, a linked item's skill, its notes or
// call), and the free blocks with the issue to work on. It hands Home the meetings about to start,
// reminds of each one before it starts, and holds the panel's other toasts while I am in a meeting.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState } from "gpui-base";
import { theme, shared, setShared, notify, run, spaces, agents } from "herdr";
import { icon, palette, GUTTER, MONO_FONT, HOLDER_WIDTH } from "../ui.js";
import { button, rowButtons } from "../controls.js";
import { shortSkill } from "../settings.js";
import { readDismissals, getSkillLists } from "../brain/alerts.js";
import { getCalendarSummary } from "../brain/summary.js";
import { isInMeeting } from "../brain/service/watch-calendar.mjs";
import { holdToast, releaseToasts, readHeldToasts } from "./hold.js";
import {
  CALENDAR_VIEWS, readCalendarView, groupCalendar, getCalendarSoon, getDueReminders, reminderKey, toCalendarDismissal, toEventRow,
  buildStandupPrompt, getEventText, getCalendarMenu, readCalendarEntry, getStartsIn,
} from "./events.js";
import { hasCalendarUrl, loadCalendar, loadAgentRuns, isDemo } from "../data.js";

/** @typedef {import("../brain/service/watch-calendar.mjs").CalendarEvent} CalendarEvent */
/** @typedef {import("../brain/service/watch-calendar.mjs").FreeBlock} FreeBlock */
/** @typedef {import("../brain/service/watch-slack.mjs").SlackLink} WorkLink */
/** @typedef {import("./events.js").CalendarRow} CalendarRow */
/** @typedef {import("./hold.js").Toast} Toast */
// What a row's button does: write the standup, a linked item's Home action (its skill, its agent, or
// open it), open a link, prepare in a new Claude tab, or nothing.
/**
 * @typedef {{ kind: "standup" }
 *   | { kind: "item", link: WorkLink, skill: string, home: import("../main.js").HomeAction }
 *   | { kind: "open", url: string, target: "notes" | "join" | "event" | "item" }
 *   | { kind: "prep" }
 *   | { kind: "none" }} CalendarRowAction
 */

export const CALENDAR_FILTERS_STORE = "hub.calendar.filters";
export const CALENDAR_DEFAULTS = { view: "today" };
const STORE = {
  // Rows closed with ×: an event by its version, a free block by its end. Home shares it.
  dismissed: "hub.calendar.dismissals",
  // Events already reminded of, by id and start.
  reminded: "hub.calendar.reminded",
  // Toasts held while in a meeting (hold.js).
  held: "hub.calendar.held",
};
const READ_SHOWN_MS = 3_000;
const READ_HIDDEN_MS = 15_000;
const KEEP_KEYS = 500;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const MINUTES_PER_HOUR = 60;
const ROW_MIN_HEIGHT = 64;
const TIME_WIDTH = 58;
const STRIPE_WIDTH = 3;
const HOLDER_GLYPH_SIZE = 13;
const STANDUP_TAB = "standup";
const PREP_TASK = "Help me prepare for this meeting: what to bring, what to read first, open questions. Look at the linked work with gh or Linear if it helps. Don't change any code.";
// Call links by host, for the row's meta line.
const CALL_PLACES = [{ host: /meet\.google\.com/, name: "Meet" }, { host: /zoom\.us/, name: "Zoom" }, { host: /teams\.(microsoft|live)\.com/, name: "Teams" }];

// Kept at module scope, so a new panel copy shows the last read at once.
const state = {
  hasUrl: false,
  /** @type {CalendarEvent[]} */
  events: [],
  /** @type {FreeBlock[]} */
  freeBlocks: [],
  /** @type {string | null} */
  lastError: null,
  readAt: 0,
  isReading: false,
};

// A calendar address is saved: the Calendar tab may show.
export const isCalendarConnected = () => state.hasUrl;

const getDismissed = () => readDismissals(shared(STORE.dismissed));

/** @param {string} store @returns {string[]} */
const getKeys = (store) => {
  const saved = shared(store);
  return Array.isArray(saved) ? saved.filter((k) => typeof k === "string") : [];
};

const nowIso = () => new Date().toISOString();

/** @param {string} iso */
const formatTime = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

// "in 14m", "in 2h 5m", "now".
/** @param {{ start: string, end: string }} span */
const formatUntil = ({ start, end }) => {
  const startsIn = getStartsIn({ start, end, now: nowIso() });
  switch (startsIn.kind) {
    case "past": return "";
    case "now": return "now";
    case "in": {
      const { minutes } = startsIn;
      if (minutes < MINUTES_PER_HOUR) return `in ${minutes}m`;
      const rest = minutes % MINUTES_PER_HOUR;
      return `in ${Math.floor(minutes / MINUTES_PER_HOUR)}h${rest > 0 ? ` ${rest}m` : ""}`;
    }
    default: {
      /** @type {never} */
      const unknownKind = startsIn;
      return unknownKind;
    }
  }
};

// "15 min", "1 h", "1 h 30 min".
/** @param {{ start: string, end: string }} span */
const formatLength = ({ start, end }) => {
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / MINUTE_MS);
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  const rest = minutes % MINUTES_PER_HOUR;
  return `${Math.floor(minutes / MINUTES_PER_HOUR)} h${rest > 0 ? ` ${rest} min` : ""}`;
};

// Where it happens: its call ("Meet"), else its location.
/** @param {CalendarEvent} event */
const placeOf = (event) => CALL_PLACES.find((p) => event.joinUrl && p.host.test(event.joinUrl))?.name ?? (event.location || null);

/** @param {WorkLink} link */
const toAlertLike = (link) => ({ kind: link.kind, url: link.url, repo: link.repo, ref: link.ref });

/** @param {CalendarRow} row */
const rowIdOf = (row) => `calendar-${row.kind === "event" ? row.event.id : row.block.id}`;

// What the button shows for what it does; null: no button, only ▾.
/** @param {CalendarRowAction} action @returns {import("../controls.js").ActionLook | null} */
function getActionLook(action) {
  switch (action.kind) {
    case "standup": return { label: "standup", icon: "play", tip: "Write your standup in a new Claude tab", isFilled: true };
    case "item": {
      const home = action.home;
      if (home.kind === "agent") return { label: "agent", icon: "resume", tip: `Go to the agent on ${action.link.ref}`, isFilled: false };
      if (home.kind === "skill") return { label: shortSkill(home.skill), icon: "play", tip: `Run ${home.skill} on ${action.link.ref}`, isFilled: true };
      return { label: "open", icon: "link", tip: `Open ${action.link.ref}`, isFilled: false };
    }
    case "open": {
      switch (action.target) {
        case "notes": return { label: "notes", icon: "link", tip: "Open the notes", isFilled: false };
        case "join": return { label: "join", icon: "link", tip: "Join the call", isFilled: false };
        case "event": return { label: "open", icon: "link", tip: "Open the event", isFilled: false };
        case "item": return { label: "open", icon: "link", tip: "Open the linked item", isFilled: false };
        default: {
          /** @type {never} */
          const unknownTarget = action.target;
          return unknownTarget;
        }
      }
    }
    case "prep": return { label: "prep", icon: "play", tip: "Prepare for it in a new Claude tab", isFilled: true };
    case "none": return null;
    default: {
      /** @type {never} */
      const unknownKind = action;
      return unknownKind;
    }
  }
}

export class CalendarView {
  /** @param {{ hub: any }} params hub: the panel, for its search box, list helpers and the linked items' actions. */
  constructor({ hub }) {
    this.hub = hub;
    this.search = InputState.new({ placeholder: "Search events or tickets" });
    this.search.on("change", (_e, cx) => cx.notify());
    this.search.on("focus", (_e, cx) => { hub.isSearchFocused = true; cx.notify(); });
    this.search.on("blur", (_e, cx) => { hub.isSearchFocused = false; cx.notify(); });
  }

  // Every panel tick: read calendar.json now and then, remind of meetings about to start, and show
  // the held toasts once a meeting ends.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    const now = Date.now();
    if (state.isReading || now - state.readAt <= (isShown ? READ_SHOWN_MS : READ_HIDDEN_MS)) return;
    state.isReading = true;
    state.readAt = now;
    cx.spawn(async (cx) => {
      try {
        const [hasUrl, file] = await Promise.all([hasCalendarUrl(), loadCalendar()]);
        Object.assign(state, { hasUrl, events: hasUrl ? file.events : [], freeBlocks: hasUrl ? file.freeBlocks : [], lastError: file.lastError });
        if (!isDemo()) {
          this.remindDue();
          this.releaseHeld();
        }
      } finally {
        state.isReading = false;
        cx.notify();
      }
    });
  }

  // Read the file again on the next tick: the address was saved or removed.
  refresh() {
    state.readAt = 0;
  }

  // The meeting I am in now, if any.
  meetingNow() {
    return state.hasUrl ? isInMeeting({ events: state.events, now: nowIso() }) : null;
  }

  // A toast from Home, Slack or the agents: shown now, or held until the meeting ends.
  /** @param {Toast} toast */
  notifyOrHold(toast) {
    const r = holdToast({ held: readHeldToasts(shared(STORE.held)), toast, meeting: this.meetingNow() });
    if (r.status === "show") notify(toast);
    else setShared(STORE.held, r.held);
  }

  releaseHeld() {
    const r = releaseToasts({ held: readHeldToasts(shared(STORE.held)), meeting: this.meetingNow() });
    if (!r.summary) return;
    setShared(STORE.held, null);
    notify(r.summary);
  }

  // A toast once per event, REMINDER_MINUTES before it starts, with what its button does.
  remindDue() {
    const due = getDueReminders({ events: state.events, reminded: getKeys(STORE.reminded), now: nowIso() });
    if (due.length === 0) return;
    setShared(STORE.reminded, [...getKeys(STORE.reminded), ...due.map(reminderKey)].slice(-KEEP_KEYS));
    for (const event of due) {
      const look = getActionLook(this.getAction(event));
      notify({
        title: `${event.title} ${formatUntil(event)}`, body: look ? `${look.label}: ${look.tip}` : formatTime(event.start),
        level: "info", action: { name: "gh44-omnia.calendar" },
      });
    }
  }

  // What Home shows of the calendar: the meetings about to start.
  /** @returns {CalendarEvent[]} */
  forHome() {
    if (!state.hasUrl) return [];
    return getCalendarSoon({ events: state.events, dismissed: getDismissed(), now: nowIso() });
  }

  // The tab's badge: meetings about to start.
  /** @returns {number | null} */
  badgeCount() {
    return this.forHome().length || null;
  }

  // ---------- actions ----------

  /** @param {CalendarEvent} event @returns {CalendarRowAction} */
  getAction(event) {
    const action = event.action;
    switch (action.kind) {
      case "skill": return this.getSkillAction({ skill: action.skill, link: action.link });
      case "standup":
      case "open":
      case "prep":
      case "none":
        return action;
      default: {
        /** @type {never} */
        const unknownKind = action;
        return unknownKind;
      }
    }
  }

  // A free block runs its issue's skill the way Home runs it; without a skill, it opens the issue.
  /** @param {FreeBlock} block @returns {CalendarRowAction} */
  getFreeAction(block) {
    if (!block.link) return { kind: "none" };
    return block.skill ? this.getSkillAction({ skill: block.skill, link: block.link }) : { kind: "open", url: block.link.url, target: "item" };
  }

  /** @param {{ skill: string, link: WorkLink }} params @returns {CalendarRowAction} */
  getSkillAction({ skill, link }) {
    return { kind: "item", link, skill, home: this.hub.getHomeAction({ alert: toAlertLike(link), skill }) };
  }

  /** @param {CalendarRow} row @returns {CalendarRowAction} */
  getRowAction(row) {
    return row.kind === "event" ? this.getAction(row.event) : this.getFreeAction(row.block);
  }

  /** @param {{ row: CalendarRow, action: CalendarRowAction, cx: import("gpui-kit").Context }} params */
  runAction({ row, action, cx }) {
    switch (action.kind) {
      case "standup":
        if (row.kind === "event") cx.spawn(async () => this.startStandup(row.event));
        return;
      case "item":
        if (action.home.kind === "open") cx.open_url(action.link.url);
        else this.hub.runHomeAction({ alert: toAlertLike(action.link), action: action.home, cx });
        return;
      case "open":
        cx.open_url(action.url);
        return;
      case "prep":
        if (row.kind === "event") this.startInNewTab({ name: `${row.event.title} prep`, prompt: `${getEventText(row.event)}\n\n${PREP_TASK}` });
        return;
      case "none":
        return;
      default: {
        /** @type {never} */
        const unknownKind = action;
        return unknownKind;
      }
    }
  }

  // The standup: a new Claude tab with what changed since the standup before, from the watcher's
  // alerts, the agent runs the panel saw (agent-runs.json) and the agents in Herdr now.
  /** @param {CalendarEvent} event */
  async startStandup(event) {
    const since = event.standupSince ?? new Date(Date.parse(event.start) - 24 * HOUR_MS).toISOString();
    const running = agents().map((a) => ({ name: String(a.tab_name ?? "agent"), status: String(a.status ?? "idle") }));
    const runs = await loadAgentRuns();
    this.startInNewTab({ name: STANDUP_TAB, prompt: buildStandupPrompt({ since, alerts: this.hub.homeView.allAlerts(), runs, agents: running }) });
  }

  // A new Claude tab in the shown space.
  /** @param {{ name: string, prompt: string }} params */
  startInNewTab({ name, prompt }) {
    if (isDemo()) return;
    const space = spaces().find((s) => s.active);
    run("tab.new", { name, space: space?.id, argv: ["claude", prompt], focus: true, ...(space?.folder ? { folder: space.folder } : {}) });
  }

  // A ▾ menu entry picked on a row (main.js hands it to the row's start).
  /** @param {CalendarRow} row */
  startEntry(row) {
    /** @param {{ skill: string, cx: import("gpui-kit").Context }} params */
    return ({ skill: text, cx }) => {
      const entry = readCalendarEntry(text);
      if (!entry) return;
      switch (entry.kind) {
        case "standup":
          this.runAction({ row, action: { kind: "standup" }, cx });
          return;
        case "prep":
          this.runAction({ row, action: { kind: "prep" }, cx });
          return;
        case "skill": {
          const links = row.kind === "event" ? row.event.links : row.block.link ? [row.block.link] : [];
          const link = links.find((l) => l.url === entry.url);
          if (link) this.runAction({ row, action: this.getSkillAction({ skill: entry.skill, link }), cx });
          return;
        }
        default: {
          /** @type {never} */
          const unknownKind = entry;
          return unknownKind;
        }
      }
    };
  }

  // The row's ▾ menu: an event's entries; a free block's issue skills.
  /** @param {{ row: CalendarRow, tab: "calendar" | "home", rowId: string }} params */
  menuFor({ row, tab, rowId }) {
    const skills = getSkillLists(this.hub.getSettingsSkills());
    const sections = row.kind === "event"
      ? getCalendarMenu({ event: row.event, skills })
      : getCalendarMenu({ event: toFreeEvent(row.block), skills }).filter((s) => s.id === "suggested");
    return { tab, rowId, skills: [], sections };
  }

  /** @param {{ row: CalendarRow, cx: import("gpui-kit").Context }} params */
  handleDismiss({ row, cx }) {
    setShared(STORE.dismissed, [...getDismissed(), toCalendarDismissal(row)].slice(-KEEP_KEYS));
    cx.notify();
  }

  // ---------- view ----------

  /** @param {{ openSettings: (cx: import("gpui-kit").Context) => void, isWatching: boolean }} params */
  render({ openSettings, isWatching }) {
    const t = theme();
    if (!isWatching) {
      this.hub.visible.calendar = [];
      return this.offState(openSettings);
    }
    const filters = { ...CALENDAR_DEFAULTS, .../** @type {Record<string, unknown>} */ (shared(CALENDAR_FILTERS_STORE) ?? {}) };
    const view = readCalendarView(filters.view);
    const now = nowIso();
    const groups = groupCalendar({ events: state.events, freeBlocks: state.freeBlocks, view, search: this.search.value(), dismissed: getDismissed(), now });
    const summary = view === "today" ? getCalendarSummary({ events: state.events, freeBlocks: state.freeBlocks, now, formatTime }) : null;
    /** @type {{ id: string, url: string, element: any, primary: (cx: import("gpui-kit").Context) => void, actions: string[], openDetails: () => void, start: () => void, index: number }[]} */
    const rows = [];
    /** @type {any[]} */
    const elements = [];
    for (const group of groups) {
      const headerId = `calendar-${group.id}`;
      elements.push(this.hub.listHeader({ id: headerId, label: group.label, count: group.rows.length }));
      if (this.hub.isGroupCollapsed(headerId)) continue;
      for (const row of group.rows) {
        const shown = this.row({ row, isNext: group.id === "next" });
        rows.push({ ...shown, index: elements.length });
        elements.push(shown.element);
      }
    }
    this.hub.visible.calendar = rows;
    const scopeDef = { title: "Show", field: "view", isMulti: false, options: CALENDAR_VIEWS.map((v) => ({ value: v.id, label: v.label })) };
    return v_flex().flex_1().min_h(0)
      .child(v_flex().flex_none().px(GUTTER).pt(12).pb(12).gap(6).border_b(1).border_color(t.border)
        .child(this.hub.searchRow({ store: CALENDAR_FILTERS_STORE, scopeDef, state: this.search, defs: [] }))
        .when(state.lastError !== null, (el) => el.child(div().text_size(11.5).text_color(palette(t).warning).child(state.lastError ?? ""))))
      .when(summary !== null, (el) => el.child(this.hub.summaryLine({ id: "calendar-summary", text: summary ?? "" })))
      .child(v_flex().id("calendar-list").flex_1().min_h(0).pt(4).pb(4).overflow_y_scrollbar().track_scroll(this.hub.scroll)
        .on_mouse_down("left", () => this.hub.handle.focus())
        .children(elements.length > 0 ? elements : [this.hub.message({ title: "Nothing here", body: "No more events for this view." })]));
  }

  // One event or free block: the time stripe ("10:00" over "in 14m", colored for the next one, green
  // for a free block), the title, "15 min · 7 people · Meet", the linked items as chips, the reason
  // in violet, then the button and × to dismiss.
  /** @param {{ row: CalendarRow, isNext: boolean }} params */
  row({ row, isNext }) {
    const t = theme();
    const colors = palette(t);
    const id = rowIdOf(row);
    const isSelected = this.hub.selected.calendar === id;
    const action = this.getRowAction(row);
    /** @param {import("gpui-kit").Context} cx */
    const runMain = (cx) => this.runAction({ row, action, cx });
    const isFree = row.kind === "free";
    const span = row.kind === "event" ? row.event : row.block;
    const isAllDay = row.kind === "event" && row.event.isAllDay;
    const stripe = isFree ? colors.success : isNext ? t.accent : t.border;
    const timeColor = isFree ? colors.success : isNext ? t.accent : t.muted;
    const title = row.kind === "event" ? row.event.title : "Focus time";
    const meta = row.kind === "event"
      ? [isAllDay ? "all day" : formatLength(row.event), ...(row.event.attendeeCount > 1 ? [`${row.event.attendeeCount} people`] : []), ...(placeOf(row.event) ? [placeOf(row.event)] : [])]
      : [`${formatLength(row.block)} free`, ...(row.block.title ? [row.block.title] : [])];
    const links = row.kind === "event" ? row.event.links : row.block.link ? [row.block.link] : [];
    const why = row.kind === "event" ? row.event.why : row.block.why;
    const element = h_flex().id(`row-${id}`).flex_none().mx(GUTTER - 4).mb(3).min_h(ROW_MIN_HEIGHT).rounded(4).overflow_hidden()
      .bg(t.popover).border(1).border_color(isSelected ? t.input : t.border)
      .on_click((_e, cx) => { this.hub.selected.calendar = id; this.hub.handle.focus(); cx.notify(); })
      .child(div().w(STRIPE_WIDTH).flex_none().self_stretch().bg(stripe))
      .child(v_flex().w(TIME_WIDTH).flex_none().pt(8).gap(2).items_center().font_family(MONO_FONT)
        .child(div().text_size(12.5).text_color(timeColor).child(isAllDay ? "all day" : formatTime(span.start)))
        .child(div().text_size(11).text_color(t.dim).child(row.kind === "event" && row.event.day === "tomorrow" ? "tmrw" : formatUntil(span))))
      .child(v_flex().flex_1().min_w(0).py(6).pr(8).gap(3)
        .child(div().truncate().text_size(13).font_medium().text_color(t.foreground).child(title))
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(meta.join(" · ")))
        .when(links.length > 0, (el) => el.child(h_flex().gap(4).children(links.map((link) => this.linkChip({ id, link })))))
        .when(Boolean(why), (el) => el.child(div().truncate().text_size(12).text_color(colors.ai).child(why ?? ""))))
      .child(this.buttons({ id, action, runMain, menu: this.menuFor({ row, tab: "calendar", rowId: id }), onDismiss: (cx) => this.handleDismiss({ row, cx }) }));
    return { id, url: row.kind === "event" ? row.event.url ?? "" : "", element, primary: runMain, actions: /** @type {string[]} */ ([]), openDetails: () => {}, start: this.startEntry(row) };
  }

  /** @param {{ id: string, action: CalendarRowAction, runMain: (cx: import("gpui-kit").Context) => void, menu: Record<string, unknown>, onDismiss: (cx: import("gpui-kit").Context) => void }} params */
  buttons({ id, action, runMain, menu, onDismiss }) {
    return rowButtons({
      id, look: getActionLook(action), onRun: runMain, onMenuPress: (e, cx) => this.hub.pressMenu(e, cx), onMenuOpen: () => this.hub.openRowMenu(menu), onDismiss,
    });
  }

  // [WEB-431 ↗]: the issue's or PR's row on its tab, like Home's "Linear ↗".
  /** @param {{ id: string, link: WorkLink }} params */
  linkChip({ id, link }) {
    const t = theme();
    return h_flex().id(`${id}-link-${link.ref}`).flex_none().h(18).px(6).gap(3).items_center().rounded(5).bg(t.raised)
      .font_family(MONO_FONT).text_size(11).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .tooltip(link.kind === "issue" ? "Show on the Linear tab" : "Show on the GitHub tab")
      .on_click((_e, cx) => { cx.stop_propagation(); this.hub.showAlertRow({ alert: toAlertLike(link), cx }); })
      .child(`${link.ref} ↗`);
  }

  // A meeting about to start on Home: "10:00 Daily standup" over its reason, "in 14m · 15 min · Calendar ↗".
  /** @param {CalendarEvent} event */
  homeRow(event) {
    const t = theme();
    const colors = palette(t);
    const row = toEventRow(event);
    const id = `home-calendar-${event.id}`;
    const isSelected = this.hub.selected.home === id;
    const action = this.getAction(event);
    /** @param {import("gpui-kit").Context} cx */
    const runMain = (cx) => this.runAction({ row, action, cx });
    const place = div().id(`${id}-place`).flex_none().text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .tooltip("Show on the Calendar tab").on_click((_e, cx) => { cx.stop_propagation(); this.hub.showCalendarRow({ id: rowIdOf(row), cx }); })
      .child("Calendar ↗");
    const element = h_flex().id(`row-${id}`).flex_none().mx(GUTTER - 4).mb(3).min_h(ROW_MIN_HEIGHT).rounded(4).overflow_hidden()
      .bg(t.popover).border(1).border_color(isSelected ? t.input : t.border)
      .on_click((_e, cx) => { this.hub.selected.home = id; this.hub.handle.focus(); cx.notify(); })
      .child(div().w(HOLDER_WIDTH).flex_none().self_stretch().flex().items_center().justify_center().bg(t.accent).tooltip("Starts soon")
        .child(svg(icon("calendar")).size(HOLDER_GLYPH_SIZE).text_color(t.accent_foreground)))
      .child(v_flex().flex_1().min_w(0).px(10).py(6).gap(2).justify_center()
        .child(h_flex().min_w(0).gap(6).items_center().text_size(13.5)
          .child(div().flex_none().font_family(MONO_FONT).text_color(t.muted).child(formatTime(event.start)))
          .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(event.title)))
        .when(Boolean(event.why), (el) => el.child(div().truncate().text_size(12).text_color(colors.ai).child(event.why ?? "")))
        .child(h_flex().min_w(0).gap(6).items_center().text_size(11.5)
          .child(div().min_w(0).truncate().text_color(t.dim).child(`${formatUntil(event)} · ${formatLength(event)}`))
          .child(div().flex_none().text_color(t.dim).child("·"))
          .child(place)))
      .child(this.buttons({ id, action, runMain, menu: this.menuFor({ row, tab: "home", rowId: id }), onDismiss: (cx) => this.handleDismiss({ row, cx }) }));
    return { id, url: event.url ?? "", element, primary: runMain, actions: /** @type {string[]} */ ([]), openDetails: () => {}, start: this.startEntry(row) };
  }

  /** @param {(cx: import("gpui-kit").Context) => void} openSettings */
  offState(openSettings) {
    const t = theme();
    return v_flex().id("calendar-off").flex_1().min_h(0).px(24).gap(10).items_center().justify_center()
      .child(div().size(56).rounded(56).flex().items_center().justify_center().bg(t.surface).border(1).border_color(t.border)
        .child(svg(icon("calendar")).size(24).text_color(palette(t).ai)))
      .child(div().text_size(18).font_bold().text_color(t.foreground).child("Calendar"))
      .child(div().text_size(12).text_color(t.dim).text_center().child("Switch on Watch my work in ⚙ General › AI, and the watcher reads your calendar for today and tomorrow."))
      .child(button({ id: "calendar-open-settings", label: "Open settings", variant: "primary", onClick: openSettings }));
  }
}

// A free block as the ▾ menu reads an event: its issue's skills.
/** @param {FreeBlock} block @returns {CalendarEvent} */
const toFreeEvent = (block) => ({
  id: block.id, uid: block.id, version: block.end, title: "Focus time", description: "", location: "", url: null, start: block.start, end: block.end,
  isAllDay: false, attendeeCount: 0, hasOtherAttendees: false, organizer: null, isFree: true, day: "today", joinUrl: null, notesUrl: null,
  links: block.link ? [block.link] : [], standupSince: null, action: { kind: "none" }, why: block.why, actionSource: "rule",
});
