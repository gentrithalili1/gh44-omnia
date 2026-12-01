// The Slack tab: what the Brain watcher kept from Slack (mentions, DMs, messages about my work),
// grouped by what they mean, each with the action the model picked. It reads the files the watcher
// writes (slack.json, knowledge.json), toasts new messages that need me, and hands Home its Slack rows.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState } from "gpui-base";
import { theme, shared, setShared, notify, run, spaces } from "herdr";
import { icon, palette, GUTTER, MONO_FONT, HOLDER_WIDTH, SPLIT_BUTTON_HEIGHT } from "../ui.js";
import { button } from "../controls.js";
import { shortSkill } from "../settings.js";
import { readDismissals, toDismissal, dismissKey, getUntoasted, getSkillLists } from "../brain/alerts.js";
import { getSlackSummary } from "../brain/summary.js";
import { REPLY_ACTION, TELL_AGENT_ACTION, OPEN_ACTION } from "../brain/service/slack-verdict.mjs";
import { SLACK_VIEWS, filterSlackItems, groupSlackItems, getSlackNeedsYou, readSlackView, pickLinkForSkill, readSlackEntry, getSlackMenu, getThreadText } from "./messages.js";
import { focusAgent } from "../actions.js";
import { hasSlackToken, loadSlackItems, loadKnowledge, copyText, findAgentFor, isDemo } from "../data.js";

/** @typedef {import("../brain/service/watch-slack.mjs").SlackItem} SlackItem */
/** @typedef {import("../brain/service/watch-slack.mjs").SlackLink} SlackLink */
/** @typedef {import("../brain/knowledge.js").SlackFact} SlackFact */
// What a Slack row's button does: the linked item's Home action (its skill, its agent, or open it),
// a skill on the thread alone, a drafted reply, the fact handed to the agent on the linked item, or
// the message in Slack.
/**
 * @typedef {{ kind: "item", link: SlackLink, home: import("../main.js").HomeAction, skill: string }
 *   | { kind: "skill", skill: string }
 *   | { kind: "reply" }
 *   | { kind: "tellAgent", link: SlackLink, agent: NonNullable<ReturnType<typeof findAgentFor>> }
 *   | { kind: "open" }} SlackAction
 */

export const SLACK_FILTERS_STORE = "hub.slack.filters";
export const SLACK_DEFAULTS = { view: "mine" };
const STORE = {
  // Messages closed with ×, by version: a new reply or an edit brings one back. Home shares it.
  dismissed: "hub.slack.dismissals",
  // Messages already toasted, by version. Unset: the first read only remembers what is there.
  toasted: "hub.slack.toasted",
  // FYI was collapsed once, as it starts.
  fyiCollapsed: "hub.slack.fyiCollapsed",
};
const READ_SHOWN_MS = 3_000;
const READ_HIDDEN_MS = 15_000;
const KEEP_KEYS = 500;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const AVATAR_SIZE = 24;
const DISMISS_SIZE = 22;
const ROW_MIN_HEIGHT = 64;
const HOLDER_GLYPH_SIZE = 13;
// The message text shows this many lines.
const TEXT_LINE_HEIGHT = 17;
const TEXT_LINES = 2;
// FYI starts collapsed, once; after that it stays as you leave it.
const COLLAPSED_GROUP = "slack-fyi";
const REPLY_TASK = "Draft a reply I can paste in Slack. Do not send anything.";
const ASK_TASK = "Read this Slack thread and wait for my questions. Don't change any code.";

// Kept at module scope, so a new panel copy shows the last read at once.
const state = {
  hasToken: false,
  /** @type {SlackItem[]} */
  items: [],
  /** @type {import("../brain/knowledge.js").Knowledge} */
  knowledge: {},
  /** @type {string | null} */
  lastError: null,
  readAt: 0,
  isReading: false,
};

// A Slack token is saved: the Slack tab may show.
export const isSlackConnected = () => state.hasToken;

const getDismissed = () => readDismissals(shared(STORE.dismissed));

/** @param {string} store @returns {string[]} */
const getKeys = (store) => {
  const saved = shared(store);
  return Array.isArray(saved) ? saved.filter((k) => typeof k === "string") : [];
};

// "now", "4m", "2h", "3d".
/** @param {string} iso */
const formatAge = (iso) => {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < MINUTE_MS) return "now";
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)}m`;
  return ms < DAY_MS ? `${Math.floor(ms / HOUR_MS)}h` : `${Math.floor(ms / DAY_MS)}d`;
};

/** @param {SlackItem} item */
const placeOf = (item) => (item.isDm ? "DM" : `#${item.channelName}`);

/** @param {SlackLink} link */
const toAlertLike = (link) => ({ kind: link.kind, url: link.url, repo: link.repo, ref: link.ref });

// The agent already on a linked item: in a tab named after it ("WEB-427 implement", "#1279 debug").
/** @param {SlackLink} link */
const findLinkAgent = (link) => findAgentFor({ label: link.ref, branch: null });

// What the button shows for what it does.
/** @param {SlackAction} action @returns {{ label: string, icon: string, tip: string, isFilled: boolean }} */
function getActionLook(action) {
  switch (action.kind) {
    case "item": {
      const home = action.home;
      if (home.kind === "agent") return { label: "agent", icon: "resume", tip: `Go to the agent on ${action.link.ref}`, isFilled: false };
      if (home.kind === "skill") return { label: shortSkill(home.skill), icon: "play", tip: `Run ${home.skill} on ${action.link.ref}`, isFilled: true };
      return { label: "open", icon: "link", tip: `Open ${action.link.ref}`, isFilled: false };
    }
    case "skill": return { label: shortSkill(action.skill), icon: "play", tip: `Run ${action.skill} on this thread in a new tab`, isFilled: true };
    case "reply": return { label: "reply", icon: "play", tip: "Draft a reply in a new Claude tab; nothing is sent", isFilled: true };
    case "tellAgent": return { label: "tell agent", icon: "resume", tip: `Copy the fact for the agent on ${action.link.ref} and go to it`, isFilled: true };
    case "open": return { label: "open", icon: "link", tip: "Open in Slack", isFilled: false };
    default: {
      /** @type {never} */
      const unknownKind = action;
      return unknownKind;
    }
  }
}

export class SlackView {
  /** @param {{ hub: any }} params hub: the panel, for its search box, list helpers and the linked items' actions. */
  constructor({ hub }) {
    this.hub = hub;
    this.search = InputState.new({ placeholder: "Search messages, people or #channels" });
    this.search.on("change", (_e, cx) => cx.notify());
    this.search.on("focus", (_e, cx) => { hub.isSearchFocused = true; cx.notify(); });
    this.search.on("blur", (_e, cx) => { hub.isSearchFocused = false; cx.notify(); });
  }

  // Every panel tick: read the watcher's Slack files now and then, and toast new messages that need you.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    const now = Date.now();
    if (shared(STORE.fyiCollapsed) !== true) {
      setShared(STORE.fyiCollapsed, true);
      if (!this.hub.isGroupCollapsed(COLLAPSED_GROUP)) this.hub.toggleGroup(COLLAPSED_GROUP);
    }
    if (state.isReading || now - state.readAt <= (isShown ? READ_SHOWN_MS : READ_HIDDEN_MS)) return;
    state.isReading = true;
    state.readAt = now;
    cx.spawn(async (cx) => {
      try {
        const [hasToken, file, knowledge] = await Promise.all([hasSlackToken(), loadSlackItems(), loadKnowledge()]);
        Object.assign(state, { hasToken, items: hasToken ? Object.values(file.items) : [], lastError: file.lastError, knowledge });
        if (!isDemo()) this.toastNew();
      } finally {
        state.isReading = false;
        cx.notify();
      }
    });
  }

  // Read the files again on the next tick: the token was saved or removed.
  refresh() {
    state.readAt = 0;
  }

  // A toast per new needs-you message version. The very first read only remembers what is there.
  toastNew() {
    if (!Array.isArray(shared(STORE.toasted))) {
      setShared(STORE.toasted, state.items.map(dismissKey).slice(-KEEP_KEYS));
      return;
    }
    const fresh = getUntoasted({ alerts: state.items, toasted: getKeys(STORE.toasted) });
    if (fresh.length === 0) return;
    setShared(STORE.toasted, [...getKeys(STORE.toasted), ...fresh.map(dismissKey)].slice(-KEEP_KEYS));
    for (const item of fresh) {
      notify({
        title: `${item.author} · ${placeOf(item)} · ${item.verdict?.reason ?? ""}`,
        body: item.text,
        level: item.verdict?.urgency === "now" ? "warning" : "info",
        action: { name: "gh44-omnia.slack" },
      });
    }
  }

  // What Home shows of Slack: the messages that need you now and today.
  forHome() {
    if (!state.hasToken) return { now: [], today: [] };
    return getSlackNeedsYou({ items: state.items, dismissed: getDismissed() });
  }

  // The tab's badge: messages that need you now or today.
  /** @returns {number | null} */
  badgeCount() {
    const shown = this.forHome();
    return shown.now.length + shown.today.length || null;
  }

  // The facts Slack added about a PR or issue, for its row's details.
  /** @param {string} url @returns {SlackFact[]} */
  factsFor(url) {
    return state.hasToken ? state.knowledge[url] ?? [] : [];
  }

  // ---------- actions ----------

  // What a row's button does, by the model's action and what runs now: a linked item's skill goes the
  // way Home runs it; tellAgent needs an agent on the linked item, else it opens the message.
  /** @param {SlackItem} item @returns {SlackAction} */
  getAction(item) {
    const action = item.verdict?.action ?? OPEN_ACTION;
    switch (action) {
      case REPLY_ACTION: return { kind: "reply" };
      case OPEN_ACTION: return { kind: "open" };
      case TELL_AGENT_ACTION: {
        const link = item.links.find((l) => findLinkAgent(l));
        const agent = link ? findLinkAgent(link) : null;
        return link && agent ? { kind: "tellAgent", link, agent } : { kind: "open" };
      }
      default: return this.getSkillAction({ skill: action, link: pickLinkForSkill({ links: item.links, skill: action, skills: this.getSkillLists() }) });
    }
  }

  // A skill on a linked item runs the way Home runs it there; without one, on the thread alone.
  /** @param {{ skill: string, link: SlackLink | null }} params @returns {SlackAction} */
  getSkillAction({ skill, link }) {
    if (!link) return { kind: "skill", skill };
    return { kind: "item", link, skill, home: this.hub.getHomeAction({ alert: toAlertLike(link), skill }) };
  }

  getSkillLists() {
    return getSkillLists(this.hub.getSettingsSkills());
  }

  // What a ▾ menu entry picked (messages.js toSlackEntry) does on this row.
  /** @param {{ item: SlackItem, entry: string }} params @returns {SlackAction | null} */
  getEntryAction({ item, entry }) {
    const picked = readSlackEntry(entry);
    if (!picked) return null;
    switch (picked.kind) {
      case "reply": return { kind: "reply" };
      case "tellAgent": {
        const link = item.links.find((l) => l.url === picked.url);
        const agent = link ? findLinkAgent(link) : null;
        return link && agent ? { kind: "tellAgent", link, agent } : null;
      }
      case "skill": return this.getSkillAction({ skill: picked.skill, link: item.links.find((l) => l.url === picked.url) ?? null });
      default: {
        /** @type {never} */
        const unknownKind = picked;
        return unknownKind;
      }
    }
  }

  // The row's ▾ menu, as the panel opens it; its entries come back through the row's start.
  /** @param {{ item: SlackItem, tab: "slack" | "home", rowId: string }} params */
  menuFor({ item, tab, rowId }) {
    const agentUrls = item.links.filter((l) => findLinkAgent(l)).map((l) => l.url);
    return { tab, rowId, skills: [], sections: getSlackMenu({ item, skills: this.getSkillLists(), agentUrls }) };
  }

  /** @param {{ item: SlackItem, action: SlackAction, cx: import("gpui-kit").Context }} params */
  runAction({ item, action, cx }) {
    switch (action.kind) {
      case "item":
        if (action.home.kind === "open") cx.open_url(action.link.url);
        else this.hub.runHomeAction({ alert: toAlertLike(action.link), action: action.home, cx });
        return;
      case "skill":
        this.startOnThread({ item, name: shortSkill(action.skill), prompt: `/${action.skill} ${getThreadText(item)}` });
        return;
      case "reply":
        this.startOnThread({ item, name: "reply", prompt: `${getThreadText(item)}\n\n${REPLY_TASK}` });
        return;
      case "tellAgent":
        void this.tellAgent({ item, agent: action.agent });
        return;
      case "open":
        if (item.permalink) cx.open_url(item.permalink);
        return;
      default: {
        /** @type {never} */
        const unknownKind = action;
        return unknownKind;
      }
    }
  }

  // A new Claude tab with the thread: in the space of the agent on a linked item, else the shown one.
  /** @param {{ item: SlackItem, name: string, prompt: string }} params */
  startOnThread({ item, name, prompt }) {
    if (isDemo()) return;
    const link = item.links.find((l) => findLinkAgent(l));
    const agent = link ? findLinkAgent(link) : null;
    const space = spaces().find((s) => (agent ? s.id === agent.space : s.active));
    const task = name === "ask" ? `${getThreadText(item)}\n\n${ASK_TASK}` : prompt;
    run("tab.new", { name: `${item.author} ${name}`, space: space?.id, argv: ["claude", task], focus: true, ...(space?.folder ? { folder: space.folder } : {}) });
  }

  // Herdr has no call to type into another pane: the fact and its link go to the clipboard, and the agent shows.
  /** @param {{ item: SlackItem, agent: NonNullable<ReturnType<typeof findAgentFor>> }} params */
  async tellAgent({ item, agent }) {
    const text = [item.verdict?.knowledge ?? `${item.author} in ${placeOf(item)}: ${item.text}`, item.permalink ?? ""].filter(Boolean).join("\n");
    const r = isDemo() ? { status: "success" } : await copyText(text);
    if (r.status !== "success") {
      notify({ title: "Could not copy for the agent", body: "message" in r ? r.message : undefined, level: "warning" });
      return;
    }
    focusAgent(agent);
    notify({ title: "Copied for the agent", body: "Paste it into the agent's prompt.", level: "info" });
  }

  /** @param {{ item: SlackItem, cx: import("gpui-kit").Context }} params */
  handleDismiss({ item, cx }) {
    setShared(STORE.dismissed, [...getDismissed(), toDismissal(item)].slice(-KEEP_KEYS));
    cx.notify();
  }

  // ---------- view ----------

  /** @param {{ openSettings: (cx: import("gpui-kit").Context) => void, isWatching: boolean }} params */
  render({ openSettings, isWatching }) {
    const t = theme();
    if (!isWatching) {
      this.hub.visible.slack = [];
      return this.offState(openSettings);
    }
    const filters = { ...SLACK_DEFAULTS, .../** @type {Record<string, unknown>} */ (shared(SLACK_FILTERS_STORE) ?? {}) };
    const view = readSlackView(filters.view);
    const shown = filterSlackItems({ items: state.items, view, search: this.search.value(), dismissed: getDismissed() });
    const summary = getSlackSummary({ items: shown });
    /** @type {{ id: string, url: string, element: any, primary: (cx: import("gpui-kit").Context) => void, actions: string[], openDetails: () => void, start: () => void, index: number }[]} */
    const rows = [];
    /** @type {any[]} */
    const elements = [];
    for (const group of groupSlackItems(shown)) {
      const headerId = `slack-${group.id}`;
      elements.push(this.hub.listHeader({ id: headerId, label: group.label, count: group.items.length }));
      if (this.hub.isGroupCollapsed(headerId)) continue;
      for (const item of group.items) {
        const row = this.row(item);
        rows.push({ ...row, index: elements.length });
        elements.push(row.element);
      }
    }
    this.hub.visible.slack = rows;
    const scopeDef = { title: "Show", field: "view", isMulti: false, options: SLACK_VIEWS.map((v) => ({ value: v.id, label: v.label })) };
    return v_flex().flex_1().min_h(0)
      .child(v_flex().flex_none().px(GUTTER).pt(12).pb(12).gap(6).border_b(1).border_color(t.border)
        .child(this.hub.searchRow({ store: SLACK_FILTERS_STORE, scopeDef, state: this.search, defs: [] }))
        .when(state.lastError !== null, (el) => el.child(div().text_size(11.5).text_color(palette(t).warning).child(state.lastError ?? ""))))
      .when(summary !== null, (el) => el.child(this.hub.summaryLine({ id: "slack-summary", text: summary ?? "" })))
      .child(v_flex().id("slack-list").flex_1().min_h(0).pt(4).pb(4).overflow_y_scrollbar().track_scroll(this.hub.scroll)
        .on_mouse_down("left", () => this.hub.handle.focus())
        .children(elements.length > 0 ? elements : [this.hub.message({ title: "Nothing here", body: "No Slack messages for this view yet." })]));
  }

  // One message: the author's initial, "anna-k · #team-web · 4m · no mention", the text on two lines,
  // the linked items as chips, the model's reason in violet, then the button and × to dismiss.
  /** @param {SlackItem} item */
  row(item) {
    const t = theme();
    const colors = palette(t);
    const id = `slack-${item.id}`;
    const isSelected = this.hub.selected.slack === id;
    const action = this.getAction(item);
    const look = getActionLook(action);
    /** @param {import("gpui-kit").Context} cx */
    const runMain = (cx) => this.runAction({ item, action, cx });
    const meta = [item.author, placeOf(item), formatAge(item.at), ...(item.why === "linked" ? ["no mention"] : [])].join(" · ");
    const element = h_flex().id(`row-${id}`).flex_none().mx(GUTTER - 4).mb(3).min_h(ROW_MIN_HEIGHT).rounded(4).overflow_hidden()
      .bg(t.popover).border(1).border_color(isSelected ? t.input : t.border)
      .on_click((_e, cx) => { this.hub.selected.slack = id; this.hub.handle.focus(); cx.notify(); })
      .child(div().w(HOLDER_WIDTH + 8).flex_none().pt(8).flex().justify_center()
        .child(div().size(AVATAR_SIZE).rounded(AVATAR_SIZE).flex().items_center().justify_center().bg(t.raised)
          .text_size(11.5).font_semibold().text_color(item.isBot ? t.muted : t.foreground).child((item.author[0] ?? "?").toUpperCase())))
      .child(v_flex().flex_1().min_w(0).py(6).pr(8).gap(3)
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(meta))
        .child(div().text_size(12.5).line_height(TEXT_LINE_HEIGHT).max_h(TEXT_LINE_HEIGHT * TEXT_LINES).overflow_hidden().whitespace_normal().text_color(t.foreground).child(item.text))
        .when(item.links.length > 0, (el) => el.child(h_flex().gap(4).children(item.links.map((link) => this.linkChip({ id, link })))))
        .when(Boolean(item.verdict?.reason), (el) => el.child(div().truncate().text_size(12).text_color(colors.ai).child(item.verdict?.reason ?? ""))))
      .child(this.buttons({ id, look, runMain, menu: this.menuFor({ item, tab: "slack", rowId: id }), onDismiss: (cx) => this.handleDismiss({ item, cx }) }));
    return { id, url: item.permalink ?? "", element, primary: runMain, actions: /** @type {string[]} */ ([]), openDetails: () => {}, start: this.startEntry(item) };
  }

  // A ▾ menu entry picked on this row (main.js hands it to the row's start).
  /** @param {SlackItem} item */
  startEntry(item) {
    /** @param {{ skill: string, cx: import("gpui-kit").Context }} params */
    return ({ skill: entry, cx }) => {
      const action = this.getEntryAction({ item, entry });
      if (action) this.runAction({ item, action, cx });
    };
  }

  // [▶ action | ▾] [×]: the split button like a GitHub row's, ▾ opens the row's menu.
  /** @param {{ id: string, look: ReturnType<typeof getActionLook>, runMain: (cx: import("gpui-kit").Context) => void, menu: Record<string, unknown>, onDismiss: (cx: import("gpui-kit").Context) => void }} params */
  buttons({ id, look, runMain, menu, onDismiss }) {
    const t = theme();
    return h_flex().flex_none().self_stretch().px(8).gap(4).items_center().border_l(1).border_color(t.border)
      .child(h_flex().id(`${id}-split`).h(SPLIT_BUTTON_HEIGHT).items_center().rounded(6).overflow_hidden()
        .bg(look.isFilled ? t.accent : t.raised).text_color(look.isFilled ? t.accent_foreground : t.foreground).text_size(12).font_medium()
        .child(h_flex().id(`${id}-run`).h_full().pl(8).pr(6).gap(5).items_center().cursor_pointer()
          .hover((s) => s.opacity(0.85)).tooltip(look.tip)
          .on_click((_e, cx) => { cx.stop_propagation(); runMain(cx); })
          .child(svg(icon(look.icon)).size(11))
          .child(look.label))
        .child(div().w(1).h_full().flex_none().bg(t.border))
        .child(div().id(`${id}-more`).h_full().px(4).flex().items_center().cursor_pointer().hover((s) => s.opacity(0.85)).tooltip("More actions")
          .on_mouse_down("left", (e, cx) => this.hub.pressMenu(e, cx))
          .on_click((_e, cx) => { cx.stop_propagation(); this.hub.openRowMenu(menu); })
          .child(svg(icon("chevron")).size(12))))
      .child(div().id(`${id}-dismiss`).size(DISMISS_SIZE).flex().items_center().justify_center().rounded(5).cursor_pointer()
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Dismiss until it changes")
        .on_click((_e, cx) => { cx.stop_propagation(); onDismiss(cx); })
        .child(svg(icon("x")).size(12)));
  }

  // [#1279 ↗]: the PR's or issue's row on its tab, like Home's "GitHub ↗".
  /** @param {{ id: string, link: SlackLink }} params */
  linkChip({ id, link }) {
    const t = theme();
    return h_flex().id(`${id}-link-${link.ref}`).flex_none().h(18).px(6).gap(3).items_center().rounded(5).bg(t.raised)
      .font_family(MONO_FONT).text_size(11).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .tooltip(link.kind === "issue" ? "Show on the Linear tab" : "Show on the GitHub tab")
      .on_click((_e, cx) => { cx.stop_propagation(); this.hub.showAlertRow({ alert: toAlertLike(link), cx }); })
      .child(`${link.ref} ↗`);
  }

  // A Slack message on Home: like an alert, with "Slack ↗" to its row on the Slack tab.
  /** @param {SlackItem} item */
  homeRow(item) {
    const t = theme();
    const colors = palette(t);
    const id = `home-slack-${item.id}`;
    const isSelected = this.hub.selected.home === id;
    const isNow = item.verdict?.urgency === "now";
    const action = this.getAction(item);
    const look = getActionLook(action);
    /** @param {import("gpui-kit").Context} cx */
    const runMain = (cx) => this.runAction({ item, action, cx });
    const place = div().id(`${id}-place`).flex_none().text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .tooltip("Show on the Slack tab").on_click((_e, cx) => { cx.stop_propagation(); this.hub.showSlackRow({ id: `slack-${item.id}`, cx }); })
      .child("Slack ↗");
    const element = h_flex().id(`row-${id}`).flex_none().mx(GUTTER - 4).mb(3).min_h(ROW_MIN_HEIGHT).rounded(4).overflow_hidden()
      .bg(t.popover).border(1).border_color(isSelected ? t.input : t.border)
      .on_click((_e, cx) => { this.hub.selected.home = id; this.hub.handle.focus(); cx.notify(); })
      .child(div().w(HOLDER_WIDTH).flex_none().self_stretch().flex().items_center().justify_center()
        .bg(isNow ? colors.ai : t.raised).tooltip(isNow ? "Needs you now" : "Needs you today")
        .child(svg(icon("sparkle")).size(HOLDER_GLYPH_SIZE).text_color(isNow ? t.background : colors.ai)))
      .child(v_flex().flex_1().min_w(0).px(10).py(6).gap(2).justify_center()
        .child(h_flex().min_w(0).gap(6).items_center().text_size(13.5)
          .child(div().flex_none().text_color(t.muted).child(placeOf(item)))
          .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(item.text)))
        .when(Boolean(item.verdict?.reason), (el) => el.child(div().truncate().text_size(12).text_color(colors.ai).child(item.verdict?.reason ?? "")))
        .child(h_flex().min_w(0).gap(6).items_center().text_size(11.5)
          .child(div().min_w(0).truncate().text_color(t.dim).child(`${item.author} · ${formatAge(item.at)}`))
          .child(div().flex_none().text_color(t.dim).child("·"))
          .child(place)))
      .child(this.buttons({ id, look, runMain, menu: this.menuFor({ item, tab: "home", rowId: id }), onDismiss: (cx) => this.handleDismiss({ item, cx }) }));
    return { id, url: item.permalink ?? "", element, primary: runMain, actions: /** @type {string[]} */ ([]), openDetails: () => {}, start: this.startEntry(item) };
  }

  /** @param {(cx: import("gpui-kit").Context) => void} openSettings */
  offState(openSettings) {
    const t = theme();
    return v_flex().id("slack-off").flex_1().min_h(0).px(24).gap(10).items_center().justify_center()
      .child(div().size(56).rounded(56).flex().items_center().justify_center().bg(t.surface).border(1).border_color(t.border)
        .child(svg(icon("slack")).size(24).text_color(palette(t).ai)))
      .child(div().text_size(18).font_bold().text_color(t.foreground).child("Slack"))
      .child(div().text_size(12).text_color(t.dim).text_center().child("Switch on Watch my work in ⚙ General › AI, and the watcher reads your mentions, DMs and watched channels."))
      .child(button({ id: "slack-open-settings", label: "Open settings", variant: "primary", onClick: openSettings }));
  }
}
