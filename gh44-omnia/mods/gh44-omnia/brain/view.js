// The Home tab: what the Brain watcher found on my PRs, Linear issues, Slack and calendar that needs
// me, now and today, each with the skill the AI picked. It reads the files the watcher writes (also the picks
// the GitHub and Linear rows show), toasts new alerts, keeps the watcher's heartbeat fresh, and
// hands it the GitHub and Linear tabs' skills (brain/skills.json).
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, shared, setShared, notify } from "herdr";
import { icon, palette, GUTTER, MONO_FONT, HOLDER_WIDTH, SPLIT_BUTTON_HEIGHT } from "../ui.js";
import { button } from "../controls.js";
import { shortSkill } from "../settings.js";
import { getShownAlerts, getUntoasted, getSkillLists, dismissKey, toDismissal, readDismissals } from "./alerts.js";
import { touchHeartbeat, requestCheckNow } from "./client.js";
import { loadBrainConfig, loadBrainStatus, loadBrainAlerts, loadBrainPicks, saveBrainSkillLists, isDemo } from "../data.js";

/** @typedef {import("./service/watch.mjs").Alert} Alert */
/** @typedef {import("./service/watch.mjs").WatchEvent} WatchEvent */
// A Home row: an alert on a PR or issue, a Slack message, or a meeting about to start (their rows
// come from the Slack and Calendar tabs).
/**
 * @typedef {{ kind: "alert", at: string, alert: Alert } | { kind: "slack", at: string, item: import("./service/watch-slack.mjs").SlackItem }
 *   | { kind: "calendar", at: string, event: import("./service/watch-calendar.mjs").CalendarEvent }} HomeEntry
 */

const STORE = {
  // Alerts closed with ×, by version: a change on the item brings one back.
  dismissed: "hub.brain.dismissals",
  // Alerts already toasted, by version. Unset: the first read only remembers what is there.
  toasted: "hub.brain.toasted",
};
// Files are read this often while the tab shows, and this often in the background (for toasts).
const READ_SHOWN_MS = 3_000;
const READ_HIDDEN_MS = 15_000;
const HEARTBEAT_MS = 10_000;
const KEEP_KEYS = 500;
// A Check now counts as running until the watcher's next check time moves, or this long.
const CHECK_PENDING_MS = 60_000;
const ROW_MIN_HEIGHT = 58;
const DISMISS_SIZE = 22;
const HOLDER_GLYPH_SIZE = 13;
const BADGE_SIZE = 56;
// The main button's label when it opens the PR on GitHub, and when it goes to the PR's agent.
const OPEN_LABEL = "open";
const AGENT_LABEL = "agent";

// Where an alert's item lives, for its link and its open button.
/** @type {Record<import("./service/watch.mjs").AlertKind, { link: string, open: string }>} */
const ALERT_PLACE = {
  pullRequest: { link: "GitHub ↗", open: "Open the PR on GitHub" },
  issue: { link: "Linear ↗", open: "Open the issue in Linear" },
};

// What an alert's main button shows for what it does.
/** @param {{ action: import("../main.js").HomeAction, alert: Alert }} params @returns {{ label: string, icon: string, tip: string }} */
function getActionLook({ action, alert }) {
  switch (action.kind) {
    case "agent": return { label: AGENT_LABEL, icon: "resume", tip: `Go to the agent on ${alert.ref}` };
    case "skill": return { label: shortSkill(action.skill), icon: "play", tip: `Run ${action.skill} on ${alert.ref}` };
    case "open": return { label: OPEN_LABEL, icon: "link", tip: ALERT_PLACE[alert.kind].open };
    default: {
      /** @type {never} */
      const unknownKind = action;
      return unknownKind;
    }
  }
}

// Kept at module scope, so a new panel copy shows the last read at once.
const state = {
  /** @type {import("./config.js").BrainConfig | null} */
  config: null,
  /** @type {import("./client.js").BrainStatus | null} */
  status: null,
  /** @type {Alert[]} */
  alerts: [],
  // The model's skill per PR and issue url, for the GitHub and Linear rows.
  /** @type {Record<string, import("../row-action.js").ModelPick>} */
  picks: {},
  /** @type {string | null} */
  checkedAt: null,
  readAt: 0,
  heartbeatAt: 0,
  isReading: false,
  // The skills last written to brain/skills.json, as JSON.
  skillsWritten: "",
  // The last Check now: when, and the watcher's next check time then.
  /** @type {{ at: number, nextCheckAt: string | null } | null} */
  checkRequest: null,
};

/** @param {string} store @returns {string[]} */
const getKeys = (store) => {
  const saved = shared(store);
  return Array.isArray(saved) ? saved.filter((k) => typeof k === "string") : [];
};
/** @param {{ store: string, keys: string[] }} params */
const addKeys = ({ store, keys }) => {
  const saved = getKeys(store);
  const added = keys.filter((k) => !saved.includes(k));
  if (added.length > 0) setShared(store, [...saved, ...added].slice(-KEEP_KEYS));
};

const isChecking = () => {
  const request = state.checkRequest;
  if (!request || Date.now() - request.at > CHECK_PENDING_MS) return false;
  return (state.status?.nextCheckAt ?? null) === request.nextCheckAt;
};

/** @param {string | null} iso */
const formatTime = (iso) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : null);

// One kind of event in plain words, with who made them: "2 new comments (jonas)", "approved by priya".
/** @param {{ kind: import("./service/watch.mjs").EventKind, list: WatchEvent[] }} params */
function describeKind({ kind, list }) {
  const names = [...new Set(list.map((e) => e.author ?? "").filter(Boolean))].join(", ");
  const by = names ? ` by ${names}` : "";
  const count = list.length;
  switch (kind) {
    case "newComment": return `${count === 1 ? "new comment" : `${count} new comments`}${names ? ` (${names})` : ""}`;
    case "newReview": return `${count === 1 ? "review" : `${count} reviews`}${by}`;
    case "changesRequested": return `changes requested${by}`;
    case "approved": return `approved${by}`;
    case "ciFailed": return "checks failing";
    case "ciRecovered": return "checks passing again";
    case "conflicts": return "merge conflicts";
    case "merged": return `merged${by}`;
    case "closed": return "closed";
    case "reviewRequested": return `review requested${by}`;
    case "stateChanged": return `moved to ${list[list.length - 1]?.text ?? "another state"}${by}`;
    case "descriptionChanged": return `description changed${by}`;
    case "assigned": return `assigned to you${by}`;
    default: {
      /** @type {never} */
      const unknownKind = kind;
      return unknownKind;
    }
  }
}

// An alert's events in plain words, a kind at a time in the order they first came.
/** @param {WatchEvent[]} events */
const describeEvents = (events) => {
  const kinds = [...new Set(events.map((e) => e.kind))];
  return kinds.map((kind) => describeKind({ kind, list: events.filter((e) => e.kind === kind) })).join(", ");
};

export class HomeView {
  /**
   * @param {{ hub: any }} params hub: the panel, for its skeleton, its list scroll, the GitHub tab's
   *   skills and running a skill on a PR the way the GitHub tab does.
   */
  constructor({ hub }) {
    this.hub = hub;
  }

  // Every panel tick: keep the heartbeat fresh, read the watcher's files now and then, toast new
  // alerts, and hand the watcher the GitHub tab's skills when they changed.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    const now = Date.now();
    if (state.config?.isOn && now - state.heartbeatAt > HEARTBEAT_MS) {
      state.heartbeatAt = now;
      void touchHeartbeat();
    }
    if (state.config?.isOn && !isDemo()) this.writeSkills();
    const every = isShown ? READ_SHOWN_MS : READ_HIDDEN_MS;
    if (state.isReading || now - state.readAt <= every) return;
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

  writeSkills() {
    const lists = getSkillLists(this.hub.getSettingsSkills());
    const text = JSON.stringify(lists);
    if (text === state.skillsWritten) return;
    state.skillsWritten = text;
    void saveBrainSkillLists(lists).then((r) => {
      // Not saved: try again on the next tick.
      if (r.status !== "success") state.skillsWritten = "";
    });
  }

  async read() {
    const [config, status, file, picks] = await Promise.all([loadBrainConfig(), loadBrainStatus(), loadBrainAlerts(), loadBrainPicks()]);
    Object.assign(state, { config, status, alerts: file.alerts, checkedAt: file.checkedAt, picks });
    if (!isDemo()) this.toastNew();
  }

  // A toast per new needs-you alert (held while in a meeting). The very first read only remembers what is there.
  toastNew() {
    if (!Array.isArray(shared(STORE.toasted))) {
      setShared(STORE.toasted, state.alerts.map(dismissKey).slice(-KEEP_KEYS));
      return;
    }
    const fresh = getUntoasted({ alerts: state.alerts, toasted: getKeys(STORE.toasted) });
    addKeys({ store: STORE.toasted, keys: fresh.map(dismissKey) });
    for (const a of fresh) {
      this.hub.calendarView.notifyOrHold({
        title: `${a.ref} · ${a.verdict?.reason ?? a.title}`,
        body: a.title,
        level: a.verdict?.urgency === "now" ? "warning" : "info",
        action: { name: "gh44-omnia.home" },
      });
    }
  }

  // Every alert the watcher keeps, also the ones that don't need you: what the standup sums up.
  allAlerts() {
    return state.alerts;
  }

  // What Home lists: the alerts and the Slack messages that need you, now and today, newest first;
  // the meetings about to start lead Now.
  /** @returns {{ now: HomeEntry[], today: HomeEntry[] }} */
  getShown() {
    const alerts = getShownAlerts({ alerts: state.alerts, dismissed: readDismissals(shared(STORE.dismissed)) });
    const slack = this.hub.slackView.forHome();
    /** @param {{ alerts: Alert[], items: import("./service/watch-slack.mjs").SlackItem[] }} params @returns {HomeEntry[]} */
    const merge = ({ alerts: list, items }) => [
      ...list.map((alert) => ({ kind: /** @type {const} */ ("alert"), at: alert.changedAt, alert })),
      ...items.map((item) => ({ kind: /** @type {const} */ ("slack"), at: item.at, item })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    /** @type {HomeEntry[]} */
    const soon = this.hub.calendarView.forHome().map((event) => ({ kind: /** @type {const} */ ("calendar"), at: event.start, event }));
    return { now: [...soon, ...merge({ alerts: alerts.now, items: slack.now })], today: merge({ alerts: alerts.today, items: slack.today }) };
  }

  // The tab's badge: how many need you now.
  /** @returns {number | null} */
  nowCount() {
    if (!state.config?.isOn) return null;
    return this.getShown().now.length || null;
  }

  // What the GitHub and Linear tabs read while the watcher is on: the model's picks for their rows
  // and the alerts Home shows, now first. Nothing while it is off.
  /** @returns {{ isOn: boolean, picks: Record<string, import("../row-action.js").ModelPick>, alerts: Alert[] }} */
  forTabs() {
    if (!state.config?.isOn) return { isOn: false, picks: {}, alerts: [] };
    const shown = getShownAlerts({ alerts: state.alerts, dismissed: readDismissals(shared(STORE.dismissed)) });
    return { isOn: true, picks: state.picks, alerts: [...shown.now, ...shown.today] };
  }

  // ---------- view ----------

  /** @param {{ openSettings: (cx: import("gpui-kit").Context) => void }} params */
  render({ openSettings }) {
    const config = state.config;
    if (!config) return this.hub.skeleton();
    if (!config.isOn && !state.status?.isRunning) {
      this.hub.visible.home = [];
      return this.offState(openSettings);
    }
    const shown = this.getShown();
    /** @type {{ id: string, url: string, element: any, primary: (cx: import("gpui-kit").Context) => void, actions: string[], openDetails: () => void, start: () => void, index: number }[]} */
    const rows = [];
    /** @type {any[]} */
    const elements = [];
    for (const group of [{ id: "now", label: "Now", items: shown.now }, { id: "today", label: "Today", items: shown.today }]) {
      if (group.items.length === 0) continue;
      elements.push(this.hub.listHeader({ id: `home-${group.id}`, label: group.label, count: group.items.length }));
      if (this.hub.isGroupCollapsed(`home-${group.id}`)) continue;
      for (const entry of group.items) {
        const row = this.entryRow(entry);
        rows.push({ ...row, index: elements.length });
        elements.push(row.element);
      }
    }
    this.hub.visible.home = rows;
    const isEmpty = shown.now.length === 0 && shown.today.length === 0;
    return v_flex().flex_1().min_h(0)
      .child(this.header(shown))
      .child(v_flex().id("home-list").flex_1().min_h(0).pt(4).pb(4).overflow_y_scrollbar().track_scroll(this.hub.scroll)
        .on_mouse_down("left", () => this.hub.handle.focus())
        .children(isEmpty ? [this.emptyState()] : elements));
  }

  /** @param {HomeEntry} entry */
  entryRow(entry) {
    switch (entry.kind) {
      case "alert": return this.alertRow(entry.alert);
      case "slack": return this.hub.slackView.homeRow(entry.item);
      case "calendar": return this.hub.calendarView.homeRow(entry.event);
      default: {
        /** @type {never} */
        const unknownKind = entry;
        return unknownKind;
      }
    }
  }

  // Tuesday, 1 December · 1 now · 2 today, then [↻ Check now] and when the last check ran.
  /** @param {{ now: HomeEntry[], today: HomeEntry[] }} shown */
  header(shown) {
    const t = theme();
    const date = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    const lastCheck = formatTime(state.status?.lastCheckAt ?? state.checkedAt);
    const isRunning = Boolean(state.status?.isRunning);
    const lastError = isRunning ? state.status?.lastError ?? null : null;
    /** @returns {string} */
    const getCheckLine = () => {
      if (lastError) return `Last check failed: ${lastError.message}`;
      if (!isRunning) return "The watcher is starting…";
      return lastCheck ? `Checked ${lastCheck}` : "First check running…";
    };
    return v_flex().flex_none().px(GUTTER).pt(12).pb(10).gap(4).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().truncate().text_size(15).font_semibold().text_color(t.foreground).child(date))
          .child(h_flex().gap(6).items_center().text_size(12)
            .child(div().text_color(shown.now.length > 0 ? palette(t).ai : t.muted).child(`${shown.now.length} now`))
            .child(div().text_color(t.dim).child("·"))
            .child(div().text_color(t.muted).child(`${shown.today.length} today`))))
        .when(isRunning, (el) => el.child(button({
          id: "home-check-now", label: isChecking() ? "Checking…" : "Check now", variant: isChecking() ? "busy" : "normal",
          onClick: (cx) => this.handleCheckNow(cx),
        }))))
      .child(div().text_size(11.5).text_color(lastError ? palette(t).warning : t.dim).truncate().child(getCheckLine()));
  }

  /** @param {import("gpui-kit").Context} cx */
  handleCheckNow(cx) {
    if (isChecking() || isDemo()) return;
    state.checkRequest = { at: Date.now(), nextCheckAt: state.status?.nextCheckAt ?? null };
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await requestCheckNow();
      if (r.status === "success") return;
      state.checkRequest = null;
      notify({ title: "Could not ask for a check", body: r.message, level: "warning" });
      cx.notify();
    });
  }

  // One alert: its holder, "#1291 title" over the AI's reason, "since 09:12: 2 new comments · GitHub ↗"
  // (a Linear issue: "WEB-431 title", "Linear ↗"), then the main button (the AI's skill, else open)
  // and × to dismiss it until the item changes.
  /** @param {Alert} alert */
  alertRow(alert) {
    const t = theme();
    const colors = palette(t);
    const id = `home-${alert.id}`;
    const isSelected = this.hub.selected.home === id;
    const isNow = alert.verdict?.urgency === "now";
    const since = formatTime(alert.since);
    /** @type {import("../main.js").HomeAction} */
    const action = this.hub.getHomeAction({ alert, skill: alert.verdict?.skill ?? null });
    const look = getActionLook({ action, alert });
    const isFilled = action.kind === "skill";
    /** @param {import("gpui-kit").Context} cx */
    const runMain = (cx) => this.hub.runHomeAction({ alert, action, cx });
    /** @param {import("gpui-kit").Context} cx */
    const handleDismiss = (cx) => {
      setShared(STORE.dismissed, [...readDismissals(shared(STORE.dismissed)), toDismissal(alert)].slice(-KEEP_KEYS));
      cx.notify();
    };
    const placeLink = div().id(`${id}-place`).flex_none().text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .tooltip(alert.repo).on_click((_e, cx) => { cx.stop_propagation(); this.hub.showAlertRow({ alert, cx }); })
      .child(ALERT_PLACE[alert.kind].link);
    const element = h_flex().id(`row-${id}`).flex_none().mx(GUTTER - 4).mb(3).min_h(ROW_MIN_HEIGHT).rounded(4).overflow_hidden()
      .bg(t.popover).border(1).border_color(isSelected ? t.input : t.border)
      .on_click((_e, cx) => { this.hub.selected.home = id; this.hub.handle.focus(); cx.notify(); })
      .child(div().w(HOLDER_WIDTH).flex_none().self_stretch().flex().items_center().justify_center()
        .bg(isNow ? colors.ai : t.raised).tooltip(isNow ? "Needs you now" : "Needs you today")
        .child(svg(icon("sparkle")).size(HOLDER_GLYPH_SIZE).text_color(isNow ? t.background : colors.ai)))
      .child(v_flex().flex_1().min_w(0).px(10).py(6).gap(2).justify_center()
        .child(h_flex().min_w(0).gap(6).items_center().text_size(13.5)
          .child(div().flex_none().font_family(MONO_FONT).text_color(t.muted).child(alert.ref))
          .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(alert.title)))
        .when(Boolean(alert.verdict?.reason), (el) => el.child(div().truncate().text_size(12).text_color(colors.ai).child(alert.verdict?.reason ?? "")))
        .child(h_flex().min_w(0).gap(6).items_center().text_size(11.5)
          .child(div().min_w(0).truncate().text_color(t.dim).child(`${since ? `since ${since}: ` : ""}${describeEvents(alert.events)}`))
          .child(div().flex_none().text_color(t.dim).child("·"))
          .child(placeLink)))
      .child(h_flex().flex_none().self_stretch().px(8).gap(4).items_center().border_l(1).border_color(t.border)
        .child(h_flex().id(`${id}-run`).h(SPLIT_BUTTON_HEIGHT).px(8).gap(5).items_center().rounded(6).cursor_pointer()
          .bg(isFilled ? t.accent : t.raised).text_color(isFilled ? t.accent_foreground : t.foreground).text_size(12).font_medium()
          .hover((s) => s.opacity(0.85)).tooltip(look.tip)
          .on_click((_e, cx) => { cx.stop_propagation(); runMain(cx); })
          .child(svg(icon(look.icon)).size(11))
          .child(look.label))
        .child(div().id(`${id}-dismiss`).size(DISMISS_SIZE).flex().items_center().justify_center().rounded(5).cursor_pointer()
          .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Dismiss until it changes")
          .on_click((_e, cx) => { cx.stop_propagation(); handleDismiss(cx); })
          .child(svg(icon("x")).size(12))));
    return {
      id, url: alert.url, element, primary: runMain, actions: /** @type {string[]} */ ([]), openDetails: () => {}, start: () => {},
    };
  }

  emptyState() {
    const t = theme();
    const lastCheck = formatTime(state.status?.lastCheckAt ?? state.checkedAt);
    return v_flex().id("home-empty").flex_1().pt(48).px(24).gap(10).items_center()
      .child(div().size(BADGE_SIZE).rounded(BADGE_SIZE).flex().items_center().justify_center()
        .bg(t.surface).border(1).border_color(t.border)
        .child(svg(icon("check")).size(24).text_color(palette(t).success)))
      .child(div().text_size(18).font_bold().text_color(t.foreground).child("Nothing needs you"))
      .child(div().text_size(12).text_color(t.dim).text_center().child(lastCheck ? `Last check ${lastCheck}` : "The first check is running."));
  }

  /** @param {(cx: import("gpui-kit").Context) => void} openSettings */
  offState(openSettings) {
    const t = theme();
    return v_flex().id("home-off").flex_1().min_h(0).px(24).gap(10).items_center().justify_center()
      .child(div().size(BADGE_SIZE).rounded(BADGE_SIZE).flex().items_center().justify_center()
        .bg(t.surface).border(1).border_color(t.border)
        .child(svg(icon("sparkle")).size(24).text_color(palette(t).ai)))
      .child(div().text_size(18).font_bold().text_color(t.foreground).child("Home"))
      .child(div().text_size(12).text_color(t.dim).text_center().child("Switch on Watch my work in ⚙ General › AI, and Home shows the PRs, Linear issues, Slack messages and meetings that need you."))
      .child(button({ id: "home-open-settings", label: "Open settings", variant: "primary", onClick: openSettings }));
  }
}
