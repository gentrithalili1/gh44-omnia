// The Overview tab (id: context): the focused agent's ticket, with what Linear and GitHub hold about it. The quick
// check runs by itself when the focused ticket changes, and is kept QUICK_CHECK_MS per ticket.
// Slack has no free check: it shows locked until the AI gather, which runs only on a click of ✦.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, notify } from "herdr";
import { icon, palette, MONO_FONT, GUTTER } from "../ui.js";
import { getContextTicketId, getQuickCheckKey, needsQuickCheck, formatAgo, toTicketContext, canStartGather, getNewSinceGather, toAgentMarkdown, POINT_KINDS, POINT_HEADINGS } from "./state.js";
import { readFocusedTab, loadQuickCheck, loadGather, runGather, pasteIntoAgent } from "../data.js";

/** @typedef {import("./state.js").TicketContext} TicketContext */
/** @typedef {ReturnType<typeof div>} Element */

const BADGE_SIZE = 56;
const SHORT_SHA = 7;
// A row's one-line text is cut here; the row shows it truncated anyway.
const MAX_ROW_TEXT = 200;
// The ✦ while a gather runs: its glyphs in turn, with a pulse.
const SPARKLE = "✦";
const SPARKLE_FRAMES = ["✦", "✧", "✶", "✧"];
const SPARKLE_FRAME_MS = 180;
const SPARKLE_PULSE = { from: 0.45, to: 1, period: 900 };
const SKELETON_WIDTHS = /** @type {const} */ (["96%", "88%", "70%"]);

// Kept at module scope, so a new panel copy shows the last checks at once.
const state = {
  // Quick checks by getQuickCheckKey (ticket and agent folder).
  /** @type {Record<string, TicketContext>} */
  checks: {},
  /** @type {Set<string>} */
  loading: new Set(),
  // Saved gathers by ticket; undefined: not read yet.
  /** @type {Record<string, import("./state.js").Gather | null>} */
  gathers: {},
  /** @type {Set<string>} */
  gathersLoading: new Set(),
  // The ticket whose gather runs now: one at a time.
  /** @type {string | null} */
  running: null,
  // The last gather's failure, by ticket.
  /** @type {Record<string, string>} */
  gatherErrors: {},
};

/** @param {string} text */
const toOneLine = (text) => text.replace(/\s+/g, " ").trim().slice(0, MAX_ROW_TEXT);

export class ContextView {
  /** @param {{ hub: any, getPullRequests: () => import("./state.js").PullRequestRef[] }} params */
  constructor({ hub, getPullRequests }) {
    this.hub = hub;
    this.getPullRequests = getPullRequests;
  }

  // The focused agent, its ticket ID (null: no ticket) and the key its quick check is kept under.
  focusedTicket() {
    const focusedTab = readFocusedTab();
    const id = focusedTab ? getContextTicketId({ tabName: focusedTab.tabName, branch: focusedTab.branch, pullRequests: this.getPullRequests() }) : null;
    const checkKey = id ? getQuickCheckKey({ id, folder: focusedTab?.folder ?? null }) : null;
    return { focusedTab, id, checkKey };
  }

  // Every panel tick while the tab shows: the focused ticket's quick check, unless a fresh one is kept.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    if (!isShown) return;
    const { focusedTab, id, checkKey } = this.focusedTicket();
    if (!id || !checkKey) return;
    // The saved gather is only read here; a gather itself runs on a click alone.
    if (state.gathers[id] === undefined && !state.gathersLoading.has(id)) {
      state.gathersLoading.add(id);
      cx.spawn(async (cx) => {
        try {
          state.gathers[id] = await loadGather(id);
        } catch {
          // An unreadable file reads as no gather, so it is not read again every tick.
          state.gathers[id] = null;
        } finally {
          state.gathersLoading.delete(id);
          cx.notify();
        }
      });
    }
    if (!needsQuickCheck({ checks: state.checks, key: checkKey, now: Date.now(), loading: state.loading })) return;
    state.loading.add(checkKey);
    cx.spawn(async (cx) => {
      try {
        state.checks[checkKey] = await loadQuickCheck({ id, folder: focusedTab?.folder ?? null });
      } catch (error) {
        // Kept like a check, so it is not tried again every tick.
        const message = error instanceof Error ? error.message : String(error);
        state.checks[checkKey] = toTicketContext({ id, linear: { status: "error", reason: "failed", message }, github: { status: "error", reason: "failed", message }, checkedAt: Date.now() });
      } finally {
        state.loading.delete(checkKey);
        cx.notify();
      }
    });
  }

  // ✦: one gather of the shown ticket in its agent's folder. A click while any gather runs does nothing.
  /** @param {{ cx: import("gpui-kit").Context, context: TicketContext }} params */
  handleGather({ cx, context }) {
    const { focusedTab } = this.focusedTicket();
    if (!canStartGather({ running: state.running })) return;
    if (!focusedTab?.folder) {
      state.gatherErrors[context.id] = "This agent runs in no folder to gather in.";
      return;
    }
    const id = context.id;
    const folder = focusedTab.folder;
    state.running = id;
    delete state.gatherErrors[id];
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await runGather({ context, folder });
        if (r.status === "success") state.gathers[id] = r.gather;
        else {
          state.gatherErrors[id] = r.message;
          notify({ title: `Could not gather ${id}`, body: r.message, level: "warning" });
        }
      } finally {
        state.running = null;
        cx.notify();
      }
    });
  }

  // The header's ↻: the shown ticket is checked again on the next tick.
  refresh() {
    const { checkKey } = this.focusedTicket();
    if (checkKey) delete state.checks[checkKey];
  }

  render() {
    const { id, checkKey } = this.focusedTicket();
    if (!id || !checkKey) return this.empty();
    const context = state.checks[checkKey];
    const isChecking = state.loading.has(checkKey);
    if (!context) return v_flex().id("context").flex_1().min_h(0).child(this.ticketHeader({ id, context: null, isChecking })).child(this.hub.skeleton());
    const gather = state.gathers[id] ?? null;
    return v_flex().id("context").flex_1().min_h(0)
      .child(this.ticketHeader({ id, context, gather, isChecking }))
      .child(v_flex().id("context-body").flex_1().min_h(0).px(GUTTER).pt(12).pb(16).gap(14).overflow_y_scrollbar()
        .child(this.summaryCard({ context, gather }))
        .child(this.linearSection(context))
        .child(this.githubSection(context))
        .child(this.slackSection(gather)))
      .child(this.sendFooter({ context, gather }));
  }

  // Send to agent: the summary and links (only the links before a gather) pasted into the agent.
  /** @param {{ context: TicketContext, gather: import("./state.js").Gather | null }} params */
  sendFooter({ context, gather }) {
    const t = theme();
    const isRunning = state.running === context.id;
    return h_flex().id("context-footer").flex_none().px(GUTTER).py(10).gap(10).items_center().border_t(1).border_color(t.border).bg(t.surface)
      .child(h_flex().id("context-send").flex_1().h(30).gap(8).items_center().justify_center().rounded(6).text_size(12.5).font_medium()
        .bg(t.accent).text_color(t.accent_foreground)
        .when(isRunning, (el) => el.opacity(0.5))
        .when(!isRunning, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click((_e, cx) => this.handleSend({ cx, context, gather })))
        .child(svg(icon("send")).size(13))
        .child(gather ? "Send to agent" : "Send links to agent"))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(gather ? "summary + links" : "no summary yet"));
  }

  // Copies the markdown, focuses the agent's terminal and pastes it there. Enter stays with the person.
  /** @param {{ cx: import("gpui-kit").Context, context: TicketContext, gather: import("./state.js").Gather | null }} params */
  handleSend({ cx, context, gather }) {
    const { focusedTab } = this.focusedTicket();
    cx.write_to_clipboard(toAgentMarkdown({ context, gather }));
    if (!focusedTab || !pasteIntoAgent(focusedTab)) {
      notify({ title: `Copied the ${context.id} context`, body: "Paste it where you need it.", level: "info" });
      return;
    }
    notify({ title: `Pasted into ${focusedTab.tabName}`, body: "Press Enter there to send.", level: "success" });
  }

  // ✦ in accent; while a gather runs, its glyphs cycle with a pulse.
  /** @param {{ isRunning: boolean, size?: number }} params */
  sparkle({ isRunning, size = 13 }) {
    const t = theme();
    const glyph = div().flex_none().text_size(size).text_color(t.accent).child(SPARKLE);
    return isRunning ? glyph.frames(SPARKLE_FRAMES, SPARKLE_FRAME_MS).loop("opacity", SPARKLE_PULSE) : glyph;
  }

  // The AI summary: a way to start it, the run, or its summary, points and next step.
  /** @param {{ context: TicketContext, gather: import("./state.js").Gather | null }} params */
  summaryCard({ context, gather }) {
    const t = theme();
    const isRunning = state.running === context.id;
    const isOtherRunning = state.running !== null && !isRunning;
    const error = state.gatherErrors[context.id] ?? null;
    const card = v_flex().id("context-summary").flex_none().p(12).gap(10).rounded(8).bg(t.surface).border(1).border_color(t.border);
    const label = h_flex().gap(6).items_center().text_size(11).font_semibold().text_color(t.muted)
      .child(this.sparkle({ isRunning })).child(isRunning ? "GATHERING" : "AI SUMMARY");
    if (isRunning) {
      return card
        .child(h_flex().gap(8).items_center().child(label).child(div().flex_1()).child(div().text_size(11).text_color(t.dim).child("Reading Linear, GitHub and Slack…")))
        .children(SKELETON_WIDTHS.map((width, i) => div().id(`context-summary-skeleton-${i}`).h(10).w(width).rounded(4).bg(t.raised).loop("opacity", SPARKLE_PULSE)));
    }
    const errorLine = error ? div().text_size(12).text_color(palette(t).danger).child(error) : null;
    if (!gather) {
      return card
        .child(label)
        .child(div().text_size(12.5).text_color(t.dim).child("Reads Linear, GitHub and Slack, then sums it up. Runs only when you ask."))
        .when(Boolean(errorLine), (el) => el.child(errorLine ?? div()))
        .child(h_flex().child(this.gatherButton({ context, label: "Gather", isDisabled: isOtherRunning })));
    }
    const newCount = getNewSinceGather({ counts: context.counts, gather });
    return card
      .child(h_flex().gap(8).items_center().child(label).child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(`gathered ${formatAgo({ at: gather.gatheredAt, now: Date.now() })}`))
        .child(this.gatherButton({ context, label: null, isDisabled: isOtherRunning })))
      .when(newCount > 0, (el) => el.child(h_flex().id("context-stale").gap(6).items_center().text_size(11.5).text_color(t.muted)
        .tooltip("Linear and GitHub have more items than the last gather saw. Slack is not counted.")
        .child(div().size(7).rounded(4).bg(t.accent))
        .child(`${newCount} new since last gather`)))
      .child(div().text_size(12.5).line_height(1.5).text_color(t.foreground).child(gather.summary))
      .when(Boolean(errorLine), (el) => el.child(errorLine ?? div()))
      .children(POINT_KINDS.map((kind) => this.pointGroup({ kind, points: gather.points.filter((p) => p.kind === kind) })).filter((group) => group !== null))
      .when(Boolean(gather.nextStep), (el) => el.child(v_flex().id("context-next-step").gap(3).px(10).py(8).rounded(6).bg(t.background).border(1).border_color(t.border)
        .child(div().text_size(11).text_color(t.muted).child("Suggested next step"))
        .child(div().text_size(12.5).text_color(t.foreground).child(gather.nextStep))));
  }

  // [✦ Gather], or a bare ✦ once gathered (gather again). Disabled while another ticket gathers.
  /** @param {{ context: TicketContext, label: string | null, isDisabled: boolean }} params */
  gatherButton({ context, label, isDisabled }) {
    const t = theme();
    const tip = isDisabled ? `Another gather runs (${state.running ?? ""})` : label ? "Gather with the AI: Linear, GitHub and Slack" : "Gather again";
    return h_flex().id("context-gather").flex_none().h(26).px(label ? 10 : 7).gap(6).items_center().rounded(6).border(1).border_color(t.input).bg(t.raised)
      .text_size(12).font_medium().text_color(t.foreground).tooltip(tip)
      .when(isDisabled, (el) => el.opacity(0.5))
      .when(!isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); this.handleGather({ cx, context }); cx.notify(); }))
      .child(this.sparkle({ isRunning: false }))
      .when(Boolean(label), (el) => el.child(label ?? ""));
  }

  // Decided, Open or Risk: a colored mark and title over its points, each with its source chip.
  /** @param {{ kind: import("./state.js").PointKind, points: import("./state.js").GatherPoint[] }} params */
  pointGroup({ kind, points }) {
    if (points.length === 0) return null;
    const t = theme();
    const colors = palette(t);
    /** @type {Record<import("./state.js").PointKind, string>} */
    const tone = { decided: colors.success, open: colors.warning, risk: colors.danger };
    return v_flex().id(`context-points-${kind}`).gap(4)
      .child(h_flex().gap(6).items_center().text_size(11).font_semibold().text_color(t.muted)
        .child(div().size(7).rounded(4).bg(tone[kind])).child(POINT_HEADINGS[kind].toUpperCase()))
      .children(points.map((point, i) => h_flex().id(`context-point-${kind}-${i}`).gap(8).items_start().pl(13)
        .child(div().flex_1().min_w(0).text_size(12.5).text_color(t.foreground).child(point.text))
        .when(Boolean(point.source), (el) => el.child(this.sourceChip({ id: `${kind}-${i}`, source: point.source })))));
  }

  // A point's source: its icon and label, opening its link.
  /** @param {{ id: string, source: import("./state.js").SourceRef | null }} params */
  sourceChip({ id, source }) {
    const t = theme();
    if (!source) return div();
    const url = source.url;
    return h_flex().id(`context-source-${id}`).flex_none().max_w(140).px(6).py(1).gap(4).items_center().rounded(4).bg(t.raised)
      .text_size(11).text_color(t.muted).tooltip(url ?? source.label)
      .when(Boolean(url), (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); if (url) cx.open_url(url); }))
      .child(svg(icon(source.kind)).size(10).flex_none())
      .child(div().truncate().child(source.label));
  }

  // ID · state, the title, and a count tile per source.
  /** @param {{ id: string, context: TicketContext | null, gather?: import("./state.js").Gather | null, isChecking: boolean }} params */
  ticketHeader({ id, context, gather = null, isChecking }) {
    const t = theme();
    return v_flex().id("context-header").flex_none().px(GUTTER).pt(12).pb(12).gap(8).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center().text_size(11.5).text_color(t.muted)
        .child(div().id("context-id").font_family(MONO_FONT).text_color(t.foreground).when(Boolean(context?.url), (el) => el.cursor_pointer().hover((s) => s.text_color(t.accent))
          .on_click((_e, cx) => { if (context?.url) cx.open_url(context.url); })).child(id))
        .when(Boolean(context?.state), (el) => el.child(div().px(6).py(1).rounded(4).bg(t.raised).text_color(t.foreground).child(context?.state ?? "")))
        .child(div().flex_1())
        .when(isChecking, (el) => el.child(div().text_size(11).text_color(t.dim).child("Checking…")))
        .when(!isChecking && Boolean(context), (el) => el.child(div().text_size(11).text_color(t.dim).child(`checked ${formatAgo({ at: new Date(context?.checkedAt ?? 0).toISOString(), now: Date.now() })}`))))
      .child(div().text_size(14.5).font_semibold().text_color(context?.title ? t.foreground : t.dim).child(context?.title ?? (context ? "No title from Linear" : "Checking the ticket…")))
      .child(h_flex().gap(6)
        .child(this.countTile({ id: "linear", iconName: "linear", label: "Linear", count: context?.counts.linear ?? null }))
        .child(this.countTile({ id: "github", iconName: "github", label: "GitHub", count: context?.counts.github ?? null }))
        .child(this.countTile({ id: "slack", iconName: "slack", label: "Slack", count: gather ? gather.links.filter((l) => l.kind === "slack").length : null, isLocked: !gather })));
  }

  /** @param {{ id: string, iconName: string, label: string, count: number | null, isLocked?: boolean }} params */
  countTile({ id, iconName, label, count, isLocked = false }) {
    const t = theme();
    return v_flex().id(`context-tile-${id}`).flex_1().min_w(0).px(10).py(8).gap(2).rounded(6).bg(t.surface).border(1).border_color(t.border)
      .tooltip(isLocked ? "Found by the AI gather" : `${label} items about this ticket`)
      .child(div().font_family(MONO_FONT).text_size(16).font_semibold().text_color(count === null ? t.dim : t.foreground)
        .child(isLocked ? svg(icon("lock")).size(14).text_color(t.dim) : div().child(count === null ? "–" : String(count))))
      .child(h_flex().gap(5).items_center().text_size(11).text_color(t.muted).child(svg(icon(iconName)).size(11)).child(label));
  }

  // One source: its name and count over its rows, or why it has none.
  /** @param {{ id: string, iconName: string, title: string, count: number | null, rows: Element[], note?: string | null }} params */
  section({ id, iconName, title, count, rows, note = null }) {
    const t = theme();
    return v_flex().id(`context-${id}`).flex_none().gap(4)
      .child(h_flex().gap(6).items_center().pb(2).text_size(11).font_semibold().text_color(t.muted)
        .child(svg(icon(iconName)).size(12))
        .child(title.toUpperCase())
        .when(count !== null, (el) => el.child(div().font_family(MONO_FONT).font_normal().text_color(t.dim).child(String(count)))))
      .when(Boolean(note), (el) => el.child(div().px(10).py(8).rounded(6).bg(t.surface).border(1).border_color(t.border).text_size(12).text_color(t.dim).child(note ?? "")))
      .children(rows);
  }

  // A row: a short key, the text, and a line under it; a click opens its link.
  /** @param {{ id: string, keyText: string, text: string, sub: string, url: string | null }} params */
  row({ id, keyText, text, sub, url }) {
    const t = theme();
    return h_flex().id(`context-row-${id}`).flex_none().px(10).py(8).gap(10).items_start().rounded(6).bg(t.surface).border(1).border_color(t.border)
      .when(Boolean(url), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { if (url) cx.open_url(url); }))
      .child(div().w(64).flex_none().truncate().font_family(MONO_FONT).text_size(11.5).text_color(t.muted).child(keyText))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().text_size(12.5).text_color(t.foreground).child(toOneLine(text)))
        .when(Boolean(sub), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(sub))));
  }

  /** @param {TicketContext} context */
  linearSection(context) {
    const linear = context.linear;
    if (linear.status === "error") return this.section({ id: "linear", iconName: "linear", title: "Linear", count: null, rows: [], note: linear.message });
    const now = Date.now();
    const rows = [
      ...(linear.parent ? [this.row({ id: `parent-${linear.parent.id}`, keyText: linear.parent.id, text: linear.parent.title, sub: `Parent · ${linear.parent.state}`, url: linear.parent.url })] : []),
      ...linear.related.map((r) => this.row({ id: `related-${r.id}`, keyText: r.id, text: r.title, sub: `Related · ${r.state}`, url: r.url })),
      ...linear.comments.map((c) => this.row({ id: `comment-${c.id}`, keyText: "comment", text: c.body, sub: `${c.author} · ${formatAgo({ at: c.createdAt, now })}`, url: c.url || null })),
      ...linear.attachments.map((a, i) => this.row({ id: `attachment-${i}`, keyText: "link", text: a.title, sub: "Attachment", url: a.url })),
    ];
    return this.section({ id: "linear", iconName: "linear", title: "Linear", count: linear.count, rows, note: rows.length ? null : "No comments, links or related tickets yet." });
  }

  /** @param {TicketContext} context */
  githubSection(context) {
    const github = context.github;
    if (github.status === "error") return this.section({ id: "github", iconName: "github", title: "GitHub", count: null, rows: [], note: github.message });
    const now = Date.now();
    const rows = [
      ...github.pullRequests.map((p) => this.row({ id: `pr-${p.number}`, keyText: `#${p.number}`, text: p.title, sub: `PR · ${p.isDraft ? "draft" : p.state.toLowerCase()}`, url: p.url })),
      ...github.issues.map((i) => this.row({ id: `issue-${i.number}`, keyText: `#${i.number}`, text: i.title, sub: `Issue · ${i.state.toLowerCase()}`, url: i.url })),
      ...github.commits.map((c) => this.row({ id: `commit-${c.sha}`, keyText: c.sha.slice(0, SHORT_SHA), text: c.subject, sub: `Commit · ${formatAgo({ at: c.date, now })}`, url: null })),
      ...github.branches.map((b) => this.row({ id: `branch-${b}`, keyText: "branch", text: b, sub: "Remote branch", url: null })),
    ];
    return this.section({ id: "github", iconName: "github", title: "GitHub", count: github.count, rows, note: rows.length ? null : "No PRs, issues, commits or branches name this ticket in this repo." });
  }

  /** @param {import("./state.js").Gather | null} gather */
  slackSection(gather) {
    const t = theme();
    if (gather) {
      const links = gather.links.filter((l) => l.kind === "slack");
      return this.section({
        id: "slack", iconName: "slack", title: "Slack", count: links.length,
        rows: links.map((l, i) => this.row({ id: `slack-${i}`, keyText: "thread", text: l.label, sub: "Found by the AI gather", url: l.url })),
        note: links.length ? null : "The AI gather found nothing in Slack.",
      });
    }
    return this.section({
      id: "slack", iconName: "slack", title: "Slack", count: null,
      rows: [h_flex().id("context-slack-locked").flex_none().px(10).py(8).gap(8).items_center().rounded(6).bg(t.surface).border(1).border_color(t.border)
        .text_size(12).text_color(t.dim).child(svg(icon("lock")).size(12)).child("Found by the AI gather")],
    });
  }

  empty() {
    const t = theme();
    return v_flex().id("context-empty").flex_1().min_h(0).px(24).gap(10).items_center().justify_center()
      .child(div().size(BADGE_SIZE).rounded(BADGE_SIZE).flex().items_center().justify_center().bg(t.surface).border(1).border_color(t.border)
        .child(svg(icon("context")).size(24).text_color(t.accent)))
      .child(div().text_size(16).font_bold().text_color(t.foreground).child("This agent has no ticket"))
      .child(div().text_size(12).text_color(t.dim).text_center()
        .child("Overview follows the focused agent. Start one from a Linear or GitHub row, or put a ticket ID like WEB-412 in its tab name."));
  }
}
