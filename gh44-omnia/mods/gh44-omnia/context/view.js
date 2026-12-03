// The Overview tab (id: context): every link the focused agent works with, found the way Lasso
// finds them (its link.* labels, its Claude transcript, its branch). Free and instant: no AI and
// no search. Linear and gh fill in each ticket's and PR's state, kept QUICK_CHECK_MS per link.
// ✦ Summary, collapsed by default, runs haiku only on a click and is saved per agent.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, notify } from "herdr";
import { icon, palette, MONO_FONT, GUTTER } from "../ui.js";
import { formatClock } from "../row-action.js";
import {
  findLinks, toLinkSections, needsQuickCheck, toAgentMarkdown, toGatherInput, getSummaryKey, canStartGather, formatAgo, NO_TRANSCRIPT,
  needsSlackRead, getSlackThreadKeyOfUrl,
} from "./state.js";
import {
  readFocusedTab, readLinkLabels, loadTranscript, forgetTranscript, loadTicket, loadPullRequest, openLink, loadGather, runGather, pasteIntoAgent,
  loadSlackCache, saveSlackRead, readSlackThread,
} from "../data.js";

/** @typedef {import("./state.js").AgentLinks} AgentLinks */
/** @typedef {import("./state.js").LinkKind} LinkKind */
/** @typedef {import("./client.js").FocusedTab} FocusedTab */
/** @typedef {import("./state.js").AgentTranscript} AgentTranscript */
/** @typedef {import("./state.js").Gather} Gather */

const BADGE_SIZE = 56;
// The transcript is looked at again after this; it is read only when it grew.
const TRANSCRIPT_CHECK_MS = 10_000;
// The ✦ while a summary runs: its glyphs in turn, with a pulse.
const SPARKLE = "✦";
const SPARKLE_FRAMES = ["✦", "✧", "✶", "✧"];
const SPARKLE_FRAME_MS = 180;
const SPARKLE_PULSE = { from: 0.45, to: 1, period: 900 };
const SKELETON_WIDTHS = /** @type {const} */ (["96%", "88%", "70%"]);

// Kept at module scope, so a new panel copy shows the last answers at once.
const state = {
  // Each terminal's transcript links, by address, and when it was last looked at.
  /** @type {Record<string, AgentTranscript>} */
  transcripts: {},
  /** @type {Record<string, number>} */
  transcriptsCheckedAt: {},
  /** @type {Set<string>} */
  transcriptsLoading: new Set(),
  // Linear's answer per ticket ID and gh's per PR URL; checks holds when each was fetched.
  /** @type {import("./state.js").TicketDetails} */
  tickets: {},
  /** @type {import("./state.js").PullRequestDetailsByUrl} */
  pullRequests: {},
  /** @type {Record<string, { checkedAt: number }>} */
  checks: {},
  /** @type {Set<string>} */
  loading: new Set(),
  // Saved summaries by key (getSummaryKey); undefined: not read yet.
  /** @type {Record<string, Gather | null>} */
  gathers: {},
  /** @type {Set<string>} */
  gathersLoading: new Set(),
  // The keys whose ✦ Summary is expanded; collapsed by default.
  /** @type {Set<string>} */
  openSummaries: new Set(),
  // The key whose summary runs now: one at a time.
  /** @type {string | null} */
  running: null,
  // The last run's failure, by key.
  /** @type {Record<string, string>} */
  gatherErrors: {},
  // Saved Slack reads by thread URL; null: not loaded yet. One read runs at a time.
  /** @type {Record<string, import("./state.js").SlackReadEntry> | null} */
  slackCache: null,
  isSlackCacheLoading: false,
  /** @type {string | null} */
  slackReading: null,
};

// Each thread's first message: the agent's own read (free), with the saved read's channel, else the
// saved read.
/** @param {{ links: AgentLinks, transcript: AgentTranscript }} params @returns {import("./state.js").SlackThreadsByUrl} */
const getSlackThreads = ({ links, transcript }) => Object.fromEntries(links.slackThreads.flatMap((thread) => {
  const own = transcript.slackReads[getSlackThreadKeyOfUrl(thread.url) ?? ""];
  const saved = state.slackCache?.[thread.url];
  const read = saved?.status === "success" ? saved : null;
  if (own) return [[thread.url, { channel: read?.channel ?? null, author: own.author, text: own.text }]];
  return read ? [[thread.url, { channel: read.channel, author: read.author, text: read.text }]] : [];
}));

/** @param {LinkKind} kind */
const getSectionHead = (kind) => {
  switch (kind) {
    case "ticket": return { iconName: "linear", title: "Ticket" };
    case "pr": return { iconName: "github", title: "Pull requests" };
    case "slack": return { iconName: "slack", title: "Slack threads" };
    case "doc": return { iconName: "linear", title: "Docs" };
    default: {
      /** @type {never} */
      const unknownKind = kind;
      return unknownKind;
    }
  }
};

/** @param {{ hasSummary: boolean, hasLinks: boolean }} params */
const getSendNote = ({ hasSummary, hasLinks }) => {
  if (!hasSummary) return "links only";
  return hasLinks ? "summary + links" : "summary only";
};

export class ContextView {
  /** @param {{ getPullRequests: () => { branch: string, url: string, title: string }[] }} params */
  constructor({ getPullRequests }) {
    this.getPullRequests = getPullRequests;
    /** @type {{ key: string, transcript: import("./state.js").Transcript, links: AgentLinks } | null} */
    this.linksMemo = null;
  }

  // The focused agent and its links. Found again only when its transcript, labels or branch change.
  /** @returns {{ focusedTab: FocusedTab | null, address: string | null, links: AgentLinks | null, transcript: AgentTranscript, summaryKey: string | null }} */
  focusedLinks() {
    const focusedTab = readFocusedTab();
    const address = focusedTab?.terminal ?? null;
    if (!focusedTab || !address) return { focusedTab, address, links: null, transcript: NO_TRANSCRIPT, summaryKey: null };
    const labels = readLinkLabels(address);
    const transcript = state.transcripts[address] ?? NO_TRANSCRIPT;
    const pullRequests = this.getPullRequests();
    const key = JSON.stringify([address, labels, focusedTab.branch, pullRequests.map((p) => [p.url, p.title])]);
    if (this.linksMemo?.key !== key || this.linksMemo.transcript !== transcript) {
      this.linksMemo = { key, transcript, links: findLinks({ labels, ...transcript, branch: focusedTab.branch, pullRequests }) };
    }
    const links = this.linksMemo.links;
    return { focusedTab, address, links, transcript, summaryKey: getSummaryKey({ sessionId: transcript.sessionId, address }) };
  }

  // Every panel tick while the tab shows: the transcript when due, and each link's details unless fresh.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    if (!isShown) return;
    const { address, links, summaryKey } = this.focusedLinks();
    if (!address || !links) return;
    const now = Date.now();
    // The saved summary is only read here; a run starts on a click alone.
    if (summaryKey && state.gathers[summaryKey] === undefined && !state.gathersLoading.has(summaryKey)) {
      state.gathersLoading.add(summaryKey);
      cx.spawn(async (cx) => {
        try {
          state.gathers[summaryKey] = await loadGather(summaryKey);
        } catch {
          // An unreadable file reads as no summary, so it is not read again every tick.
          state.gathers[summaryKey] = null;
        } finally {
          state.gathersLoading.delete(summaryKey);
          cx.notify();
        }
      });
    }
    if (!state.transcriptsLoading.has(address) && now - (state.transcriptsCheckedAt[address] ?? 0) > TRANSCRIPT_CHECK_MS) {
      state.transcriptsLoading.add(address);
      cx.spawn(async (cx) => {
        try {
          state.transcripts[address] = await loadTranscript(address);
        } catch {
          // An unreadable transcript reads as none; it is looked at again after TRANSCRIPT_CHECK_MS.
          state.transcripts[address] = NO_TRANSCRIPT;
        } finally {
          state.transcriptsCheckedAt[address] = Date.now();
          state.transcriptsLoading.delete(address);
          cx.notify();
        }
      });
    }
    if (links.ticket) {
      const id = links.ticket.id;
      this.fetchOnce({ cx, key: id, load: async () => { state.tickets[id] = await loadTicket(id); } });
    }
    for (const pr of links.pullRequests) {
      this.fetchOnce({ cx, key: pr.url, load: async () => { state.pullRequests[pr.url] = await loadPullRequest(pr.url); } });
    }
    this.readSlackThreads({ cx, links, transcript: state.transcripts[address] ?? NO_TRANSCRIPT });
  }

  // The saved Slack reads once, then one read at a time of a thread neither the agent nor a saved
  // read covers. Never waits in the tick; the row shows "Slack thread" until it lands.
  /** @param {{ cx: import("gpui-kit").Context, links: AgentLinks, transcript: AgentTranscript }} params */
  readSlackThreads({ cx, links, transcript }) {
    if (links.slackThreads.length === 0) return;
    if (!state.slackCache) {
      if (state.isSlackCacheLoading) return;
      state.isSlackCacheLoading = true;
      cx.spawn(async (cx) => {
        try {
          state.slackCache = await loadSlackCache();
        } catch {
          // Unreadable: start empty; the next save replaces it.
          state.slackCache = {};
        } finally {
          state.isSlackCacheLoading = false;
          cx.notify();
        }
      });
      return;
    }
    const cache = state.slackCache;
    if (state.slackReading) return;
    const now = Date.now();
    const due = links.slackThreads.find((thread) => !transcript.slackReads[getSlackThreadKeyOfUrl(thread.url) ?? ""] && needsSlackRead({ entry: cache[thread.url], now }));
    if (!due) return;
    const url = due.url;
    state.slackReading = url;
    cx.spawn(async (cx) => {
      try {
        const entry = await readSlackThread(url);
        cache[url] = entry;
        state.slackCache = await saveSlackRead({ cache, url, entry });
      } catch (error) {
        // Kept in memory as read; the file is written again with the next read.
        notify({ title: "Could not save a Slack thread's read", body: error instanceof Error ? error.message : String(error), level: "warning" });
      } finally {
        state.slackReading = null;
        cx.notify();
      }
    });
  }

  // One fetch per key per QUICK_CHECK_MS; a failure is kept like an answer, so it is not tried every tick.
  /** @param {{ cx: import("gpui-kit").Context, key: string, load: () => Promise<void> }} params */
  fetchOnce({ cx, key, load }) {
    if (!needsQuickCheck({ checks: state.checks, key, now: Date.now(), loading: state.loading })) return;
    state.loading.add(key);
    cx.spawn(async (cx) => {
      try {
        await load();
      } catch (error) {
        notify({ title: "Overview could not load a link", body: error instanceof Error ? error.message : String(error), level: "warning" });
      } finally {
        state.checks[key] = { checkedAt: Date.now() };
        state.loading.delete(key);
        cx.notify();
      }
    });
  }

  // The header's ↻: the transcript (its session looked up again too) and every link are read again on the next tick.
  refresh() {
    const { address, links } = this.focusedLinks();
    if (address) {
      delete state.transcriptsCheckedAt[address];
      forgetTranscript(address);
    }
    if (links?.ticket) delete state.checks[links.ticket.id];
    for (const pr of links?.pullRequests ?? []) delete state.checks[pr.url];
  }

  // Opens a link in its app (Linear, Slack) or the browser.
  /** @param {{ cx: import("gpui-kit").Context, url: string }} params */
  handleOpen({ cx, url }) {
    cx.spawn(async () => {
      try {
        if (!(await openLink(url))) notify({ title: "Could not open the link", body: url, level: "warning" });
      } catch (error) {
        notify({ title: "Could not open the link", body: error instanceof Error ? error.message : String(error), level: "warning" });
      }
    });
  }

  // ✦: one summary run over the text the tab has. A click while any summary runs does nothing.
  /** @param {{ cx: import("gpui-kit").Context, key: string, links: AgentLinks, transcript: AgentTranscript }} params */
  handleGather({ cx, key, links, transcript }) {
    if (!canStartGather({ running: state.running })) return;
    const input = toGatherInput({ prompts: transcript.prompts, links, tickets: state.tickets, pullRequests: state.pullRequests, slackThreads: getSlackThreads({ links, transcript }) });
    state.running = key;
    delete state.gatherErrors[key];
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await runGather({ key, input });
        if (r.status === "success") state.gathers[key] = r.gather;
        else {
          state.gatherErrors[key] = r.message;
          notify({ title: "Could not summarize", body: r.message, level: "warning" });
        }
      } finally {
        state.running = null;
        cx.notify();
      }
    });
  }

  /** @param {string} key */
  handleToggleSummary(key) {
    if (state.openSummaries.has(key)) state.openSummaries.delete(key);
    else state.openSummaries.add(key);
  }

  // The links, under ✦ Summary. An agent with a transcript but no links still gets its summary,
  // above "No links yet"; with neither, only the empty state.
  render() {
    const { focusedTab, links, transcript, summaryKey } = this.focusedLinks();
    if (!focusedTab || !links || !summaryKey) return this.empty();
    const slackThreads = getSlackThreads({ links, transcript });
    const sections = toLinkSections({ links, tickets: state.tickets, pullRequests: state.pullRequests, slackThreads });
    const hasTranscript = transcript.sessionId !== null;
    if (sections.length === 0 && !hasTranscript) return this.empty();
    const gather = state.gathers[summaryKey] ?? null;
    const hasLinks = sections.length > 0;
    return v_flex().id("context").flex_1().min_h(0)
      .child(v_flex().id("context-body").flex_1().min_h(0).px(GUTTER).pt(12).pb(16).gap(14).overflow_y_scrollbar()
        .when(hasTranscript, (el) => el.child(this.summarySection({ key: summaryKey, links, transcript })))
        .when(hasLinks, (el) => el.children(sections.map((section) => this.section(section))))
        .when(!hasLinks, (el) => el.child(this.empty())))
      .when(hasLinks || Boolean(gather), (el) => el.child(this.sendFooter({ focusedTab, links, gather, hasLinks })));
  }

  // ✦ in accent; while a summary runs, its glyphs cycle with a pulse.
  /** @param {{ isRunning: boolean }} params */
  sparkle({ isRunning }) {
    const t = theme();
    const glyph = div().flex_none().text_size(13).text_color(t.accent).child(SPARKLE);
    return isRunning ? glyph.frames(SPARKLE_FRAMES, SPARKLE_FRAME_MS).loop("opacity", SPARKLE_PULSE) : glyph;
  }

  // ✦ Summary: a header that expands it; open, the saved summary or a ✦ button.
  /** @param {{ key: string, links: AgentLinks, transcript: AgentTranscript }} params */
  summarySection({ key, links, transcript }) {
    const t = theme();
    const isOpen = state.openSummaries.has(key);
    const isRunning = state.running === key;
    const gather = state.gathers[key] ?? null;
    const header = h_flex().id("context-summary-toggle").gap(6).items_center().cursor_pointer().text_size(11).font_semibold().text_color(t.muted)
      .hover((el) => el.text_color(t.foreground))
      .on_click((_e, cx) => { this.handleToggleSummary(key); cx.notify(); })
      .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(10))
      .child(this.sparkle({ isRunning }))
      .child("SUMMARY")
      .child(div().flex_1())
      .when(Boolean(gather) && !isRunning, (el) => el.child(div().font_normal().text_color(t.dim).child(`gathered ${formatAgo({ at: gather?.gatheredAt ?? "", now: Date.now() })}`)));
    const section = v_flex().id("context-summary").flex_none().gap(8).child(header);
    if (!isOpen) return section;
    return section.child(this.summaryBody({ key, gather, isRunning, onGather: (cx) => this.handleGather({ cx, key, links, transcript }) }));
  }

  // The open summary: running, saved (lines, next step, ✦ again) or none yet (✦ Summarize).
  /** @param {{ key: string, gather: Gather | null, isRunning: boolean, onGather: (cx: import("gpui-kit").Context) => void }} params */
  summaryBody({ key, gather, isRunning, onGather }) {
    const t = theme();
    const card = v_flex().id("context-summary-body").p(12).gap(8).rounded(8).bg(t.surface).border(1).border_color(t.border);
    if (isRunning) {
      return card
        .child(div().text_size(11).text_color(t.dim).child("Summarizing…"))
        .children(SKELETON_WIDTHS.map((width, i) => div().id(`context-summary-skeleton-${i}`).h(10).w(width).rounded(4).bg(t.raised).loop("opacity", SPARKLE_PULSE)));
    }
    const error = state.gatherErrors[key] ?? null;
    const isDisabled = !canStartGather({ running: state.running });
    /** @param {string} message */
    const toErrorLine = (message) => div().text_size(12).text_color(palette(t).danger).child(message);
    if (!gather) {
      return card
        .child(div().text_size(12.5).text_color(t.dim).child("3 lines and a next step from your prompts, the ticket, the PRs and the Slack threads' first messages. Runs only when you ask."))
        .when(Boolean(error), (el) => el.child(toErrorLine(error ?? "")))
        .child(h_flex().child(this.gatherButton({ label: "Summarize", isDisabled, onGather })));
    }
    return card
      .children(gather.summary.map((line, i) => div().id(`context-summary-line-${i}`).text_size(12.5).line_height(1.5).text_color(t.foreground).child(line)))
      .when(Boolean(gather.nextStep), (el) => el.child(v_flex().id("context-next-step").gap(3).px(10).py(8).rounded(6).bg(t.background).border(1).border_color(t.border)
        .child(div().text_size(11).text_color(t.muted).child("Next step"))
        .child(div().text_size(12.5).text_color(t.foreground).child(gather.nextStep))))
      .when(Boolean(error), (el) => el.child(toErrorLine(error ?? "")))
      .child(h_flex().child(this.gatherButton({ label: "Again", isDisabled, onGather })));
  }

  // [✦ label]. Disabled while another summary runs.
  /** @param {{ label: string, isDisabled: boolean, onGather: (cx: import("gpui-kit").Context) => void }} params */
  gatherButton({ label, isDisabled, onGather }) {
    const t = theme();
    return h_flex().id("context-gather").flex_none().h(26).px(10).gap(6).items_center().rounded(6).border(1).border_color(t.input).bg(t.raised)
      .text_size(12).font_medium().text_color(t.foreground).tooltip(isDisabled ? "Another summary runs" : "Summarize with haiku: no tools, only the text here")
      .when(isDisabled, (el) => el.opacity(0.5))
      .when(!isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); onGather(cx); cx.notify(); }))
      .child(this.sparkle({ isRunning: false }))
      .child(label);
  }

  // Send to agent: the summary (when there is one) and the links, pasted into the agent.
  /** @param {{ focusedTab: FocusedTab, links: AgentLinks, gather: Gather | null, hasLinks: boolean }} params */
  sendFooter({ focusedTab, links, gather, hasLinks }) {
    const t = theme();
    return h_flex().id("context-footer").flex_none().px(GUTTER).py(10).gap(10).items_center().border_t(1).border_color(t.border).bg(t.surface)
      .child(h_flex().id("context-send").flex_1().h(30).gap(8).items_center().justify_center().rounded(6).text_size(12.5).font_medium()
        .bg(t.accent).text_color(t.accent_foreground).cursor_pointer().hover((s) => s.opacity(0.85))
        .on_click((_e, cx) => this.handleSend({ cx, focusedTab, links, gather }))
        .child(svg(icon("send")).size(13))
        .child(gather ? "Send to agent" : "Send links to agent"))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(getSendNote({ hasSummary: Boolean(gather), hasLinks })));
  }

  // Copies the markdown, focuses the agent's terminal and pastes it there. Enter stays with the person.
  /** @param {{ cx: import("gpui-kit").Context, focusedTab: FocusedTab, links: AgentLinks, gather: Gather | null }} params */
  handleSend({ cx, focusedTab, links, gather }) {
    const { transcript } = this.focusedLinks();
    cx.write_to_clipboard(toAgentMarkdown({ links, tickets: state.tickets, gather, slackThreads: getSlackThreads({ links, transcript }) }));
    if (!pasteIntoAgent(focusedTab)) {
      notify({ title: "Copied the links", body: "Paste them where you need them.", level: "info" });
      return;
    }
    notify({ title: `Pasted into ${focusedTab.tabName}`, body: "Press Enter there to send.", level: "success" });
  }

  // One kind of link: its name and count over its rows.
  /** @param {import("./state.js").LinkSection} section */
  section({ kind, rows }) {
    const t = theme();
    const head = getSectionHead(kind);
    return v_flex().id(`context-${kind}`).flex_none().gap(4)
      .child(h_flex().gap(6).items_center().pb(2).text_size(11).font_semibold().text_color(t.muted)
        .child(svg(icon(head.iconName)).size(12))
        .child(head.title.toUpperCase())
        .child(div().font_family(MONO_FONT).font_normal().text_color(t.dim).child(String(rows.length))))
      .children(rows.map((row) => this.row(row)));
  }

  // A link: its key, its title, and a line under it; a click opens it in its app.
  /** @param {import("./state.js").LinkRow} row */
  row({ id, keyText, title, sub, url, at }) {
    const t = theme();
    const line = at === null ? sub : formatClock({ at, now: Date.now() });
    return h_flex().id(`context-row-${id}`).flex_none().px(10).py(8).gap(10).items_start().rounded(6).bg(t.surface).border(1).border_color(t.border)
      .when(Boolean(url), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(url ?? "").on_click((_e, cx) => { if (url) this.handleOpen({ cx, url }); }))
      .child(div().w(64).flex_none().truncate().font_family(MONO_FONT).text_size(11.5).text_color(t.muted).child(keyText))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().text_size(12.5).text_color(t.foreground).child(title))
        .when(Boolean(line), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(line))));
  }

  empty() {
    const t = theme();
    return v_flex().id("context-empty").flex_1().min_h(0).px(24).gap(10).items_center().justify_center()
      .child(div().size(BADGE_SIZE).rounded(BADGE_SIZE).flex().items_center().justify_center().bg(t.surface).border(1).border_color(t.border)
        .child(svg(icon("context")).size(24).text_color(t.accent)))
      .child(div().text_size(16).font_bold().text_color(t.foreground).child("No links yet"))
      .child(div().text_size(12).text_color(t.dim).text_center()
        .child("Overview follows the focused agent. It shows the ticket, PRs and Slack threads its prompts name, the PRs it opens, and links set with herdr-link."));
  }
}
