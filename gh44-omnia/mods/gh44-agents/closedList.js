// Recently closed (closed.js): the clock's list of closed Claude agents, Reopen, Remove from list and
// the close toast's Undo. Mixed into the Agents view (main.js).

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { terminals, panes, spaces, run, hc, notify, shared, setShared, openOverlay } from "herdr";
import { groupAgents, getCustomViewId } from "./groupAgents.js";
import { getParentOf, getTeamToStop } from "./leads.js";
import { SHARED_KEYS } from "./stores.js";
import {
  getClosedModel, getClosedSpaces, formatClosedAgo, readClosedCandidates, getReopenPlan, getReopenArgs, readReopenedAddress, getJustClosed, getLiveSession, isReopenBusy,
  getTeamSessions, getPendingTeam,
} from "./closed.js";
import {
  MONO_FONT, ROW_TEXT, ROW_LABEL_TEXT, icon, chromeIcon, UNDO_TOAST_MS, CLOSED_VIEW_KEY, CLOSED_HIDDEN_KEY, UNDO_CLOSE_COMMAND, crownColor, readModel, groupSpaces,
} from "./common.js";
import { getMenuBox } from "./menuBoxes.js";

// The clock's lit background and the band's, as hex alpha on the accent: 22% and 7%.
const CLOSED_LIT_ALPHA = "38";
const CLOSED_BAND_ALPHA = "12";
// Reopen: how long a reopened lead's pane gets to show (its tab is where its agents open), how
// often it is looked for, and how long a row says Resuming before it gives up waiting (ms).
const REOPEN_PANE_WAIT = { every: 250, for: 5_000 };
const RESUMING_MS = 30_000;
// How long Reopen remembers a session it started (ms): a slow resume isn't started twice.
const REOPEN_KEEP_MS = 600_000;
// Sessions removed from the closed list, at most this many (older ones are past the day anyway).
const CLOSED_HIDDEN_KEPT = 100;
// How long after a lead closes its agents' deaths count as its close (ms).
const LEAD_CLOSE_GRACE_MS = 5_000;
// Undo of a lead waits for its agents to finish (they die a moment after it), this long at most,
// looking this often (ms).
const TEAM_WAIT = { every: 500, for: 7_000 };
// How many closes stay undoable, the Undo toast's shortcut, and a closed agent's tip when its lead is closed too.
const UNDO_CLOSES_KEPT = 20;
const UNDO_CLOSE_SHORTCUT = "⌘Z";
const CHILD_OF_CLOSED_TIP = "Its lead is closed too. Reopen brings it back on its own; reopen the lead to keep the tree.";

export class ClosedListMethods {
  // ── Recently closed ──

  // One read at a time: the poll, a close, an Undo and the clock share the one in flight.
  // isFresh: a read that starts after this call, chained after the one in flight (a close needs one
  // that sees the session finished).
  /** @param {{ isFresh?: boolean }} [params] @returns {Promise<void>} */
  loadClosed({ isFresh = false } = {}) {
    if (isFresh && this.loading) {
      this.freshLoading ??= this.loading.then(() => this.loadClosed()).finally(() => { this.freshLoading = null; });
      return this.freshLoading;
    }
    this.loading ??= this.readClosedRecords().finally(() => { this.loading = null; });
    return this.loading;
  }

  // The finished Claude terminals with their labels: one hc get each, kept while hc lists them (a
  // finished terminal never changes, so it is never read again).
  async readClosedRecords() {
    let listed;
    try {
      listed = await hc(["ls", "--all", "--json"]);
    } catch {
      return; // hc is busy or restarting: the next poll asks again.
    }
    if (listed.code !== 0) return;
    const addresses = readClosedCandidates(listed.stdout);
    const wanted = new Set(addresses);
    for (const address of [...this.closedRecords.keys()]) if (!wanted.has(address)) this.closedRecords.delete(address);
    for (const address of addresses) {
      if (this.closedRecords.has(address)) continue;
      try {
        const got = await hc(["get", address, "--json"]);
        if (got.code === 0) this.closedRecords.set(address, JSON.parse(got.stdout));
      } catch {
        // Not read this time: the next poll tries it again.
      }
    }
  }

  // The closed list: closed.js over the live terminals (a session live again drops out) and the finished ones.
  readClosed() {
    const live = terminals().filter((k) => (k.state ?? "live") === "live");
    return getClosedModel({ terminals: [...live, ...this.closedRecords.values()], now: Date.now(), hidden: this.closedHidden });
  }

  /** @param {{ isOn: boolean, cx: import("gpui-kit").Context }} params */
  setClosedView({ isOn, cx }) {
    this.isClosedView = isOn;
    localStorage.setItem(CLOSED_VIEW_KEY, isOn ? "1" : "0");
    if (isOn) cx.spawn(async (cx) => { await this.loadClosed(); cx.notify(); });
    cx.notify();
  }

  // First in the header: the clock; lit while the closed list shows.
  /** @param {any} t */
  closedButton(t) {
    const isOn = this.isClosedView;
    const lit = `${t.accent}${CLOSED_LIT_ALPHA}`;
    return div().id("closed-button").size(22).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(isOn ? t.accent : t.dim).when(isOn, (e) => e.bg(lit))
      .cursor_pointer().hover((s) => (isOn ? s.bg(lit) : s.bg(t.hover).text_color(t.foreground)))
      .tooltip(isOn ? "Back to the agents" : "Recently closed")
      .on_click((_e, cx) => this.setClosedView({ isOn: !isOn, cx }))
      .child(svg(icon("clock")).size(14));
  }

  // Under the header while the closed list shows: what it is, in which view, and × back.
  /** @param {any} t @param {string} viewLabel */
  closedBand(t, viewLabel) {
    return h_flex().h(22).mx(6).mb(2).px(8).gap(6).flex_none().items_center().rounded(5).bg(`${t.accent}${CLOSED_BAND_ALPHA}`)
      .text_size(11).text_color(t.accent)
      .child(svg(icon("clock")).size(11).flex_none())
      .child(div().flex_1().min_w(0).truncate().child(`Recently closed · ${viewLabel}`))
      .child(div().id("closed-band-close").size(16).flex_none().flex().items_center().justify_center().rounded(4)
        .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Back to the agents")
        .on_click((_e, cx) => this.setClosedView({ isOn: false, cx }))
        .child(svg(icon("x")).size(10)));
  }

  /** @param {any} t */
  closedEmpty(t) {
    return v_flex().px(20).pt(24).gap(6).items_center()
      .child(svg(icon("clock")).size(18).text_color(t.unknown))
      .child(div().text_size(12).text_color(t.dim).child("No recently closed agents"))
      .child(div().text_size(11).text_color(t.unknown).text_center()
        .child("Closed Claude agents stay here for 24 hours, so a mistaken close is one click away."));
  }

  // The closed list's groups in the picked view; By status has Leads, then the rest as one group.
  /** @param {{ closed: ReturnType<Agents["readClosed"]>, layoutId: import("./groupAgents.js").AgentsLayout, machines: { id: string | null, name: string }[] }} params */
  closedGroups({ closed, layoutId, machines }) {
    const { groups } = groupAgents({
      agents: closed.agents.map((a) => ({ address: a.address, space: a.space, status: /** @type {const} */ ("idle"), pinned: false, tab: a.tab, tab_name: "" })),
      layout: getCustomViewId(layoutId) === null ? layoutId : "status", leads: closed.leads, machines,
      spaces: getClosedSpaces({ agents: closed.agents, spaces: groupSpaces() }),
    });
    return groups.map((g) => (g.kind === "status" ? { ...g, title: "Closed" } : g));
  }

  // A closed row's right end: its space (when out of its group) and when it closed; on hover,
  // Reopen ("Reopen all N" on a lead with agents); while it comes back, Resuming.
  /** @param {any} t @param {{ a: import("./closed.js").ClosedAgent, closed: any, now: number, isLead: boolean, hasSpace: boolean }} params */
  closedTrail(t, { a, closed, now, isLead, hasSpace }) {
    if ((this.resuming.get(a.address) ?? 0) > now) {
      return [h_flex().flex_none().ml(8).gap(5).items_center().text_size(11).text_color(t.working)
        .child(svg(chromeIcon("spinner")).size(10).text_color(t.working).spin(900))
        .child("Resuming")];
    }
    if (this.closedHover === a.address) {
      const count = this.reopenCount({ closed, address: a.address, isLead });
      return [h_flex().id(`reopen-${a.address}`).flex_none().ml(8).h(18).px(6).gap(4).items_center().rounded(4).bg(t.raised)
        .text_size(11).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
        .when(Boolean(a.lead), (e) => e.tooltip(CHILD_OF_CLOSED_TIP))
        .on_click((_e, cx) => { cx.stop_propagation(); this.startReopen({ address: a.address, scope: "all", cx }); })
        .child(svg(icon("retry")).size(11).flex_none())
        .child(count > 1 ? `Reopen all ${count}` : "Reopen")];
    }
    return [
      ...(hasSpace ? [this.spaceTag(t, a.space, a.spaceName, true)] : []),
      div().flex_none().ml(8).text_size(11).text_color(t.unknown).child(formatClosedAgo({ finishedAt: a.finishedAt, now })),
    ];
  }

  // A closed row's right-click menu; it gets what it shows, the list keeps the rest.
  /** @param {{ a: import("./closed.js").ClosedAgent, count: number }} params */
  openClosedMenu({ a, count }) {
    const box = getMenuBox({ rows: count > 1 ? 4 : 3, lines: 1 });
    openOverlay({ mod: "gh44-agents", kind: "popup", ...box, props: { closedMenu: { address: a.address, session: a.session, count } } });
  }

  // A reopened session shows again when it closes again, even if it was removed from the list.
  /** @param {string} session */
  unhideClosed(session) {
    if (!this.closedHidden.includes(session)) return;
    this.closedHidden = this.closedHidden.filter((s) => s !== session);
    localStorage.setItem(CLOSED_HIDDEN_KEY, JSON.stringify(this.closedHidden));
  }

  // Remove from list: hides its session here; the terminal stays in hc.
  /** @param {{ session: string, cx: import("gpui-kit").Context }} params */
  hideClosed({ session, cx }) {
    this.closedHidden = [...this.closedHidden.filter((s) => s !== session), session].slice(-CLOSED_HIDDEN_KEPT);
    localStorage.setItem(CLOSED_HIDDEN_KEY, JSON.stringify(this.closedHidden));
    cx.notify();
  }

  // ── Undo a close ──

  // Every live Claude agent that closed (the sidebar's Close, ⌘W, /exit) gets a toast with Undo.
  /** @param {import("gpui-kit").Context} cx */
  watchCloses(cx) {
    const all = terminals();
    // No terminals at all: hc is restarting, not every agent closing.
    if (all.length === 0) return;
    const model = this.model ?? readModel({ isCollapsed: false });
    const after = all.flatMap((k) => {
      const session = getLiveSession(k);
      const lead = getParentOf(k);
      return session ? [{ address: k.address, session, name: this.nameOf(model, k.address), lead, leadName: lead ? this.nameOf(model, lead) : null }] : [];
    });
    const before = this.seenAgents;
    this.seenAgents = after;
    if (!before) return;
    const now = Date.now();
    for (const [address, at] of this.closedAt) if (now - at > LEAD_CLOSE_GRACE_MS) this.closedAt.delete(address);
    const closed = getJustClosed({ before, after, recent: [...this.closedAt.keys()] });
    const live = new Set(after.map((a) => a.address));
    for (const a of before) if (!live.has(a.address)) this.closedAt.set(a.address, now);
    if (closed.length === 0) return;
    // Gone from the list isn't closed yet (an hc reconnect, a label change, Claude left for its
    // shell): only a session hc shows finished gets its toast.
    cx.spawn(async (cx) => {
      await this.loadClosed({ isFresh: true });
      const finished = new Set(this.readClosed().agents.map((a) => a.session));
      for (const a of closed) {
        if (!finished.has(a.session)) continue;
        this.toastClose({ a, team: getTeamSessions({ lead: a.address, seen: before }) });
        // A closed lead takes its agents with it; Undo brings the team back.
        for (const address of getTeamToStop({ lead: a.address, terminals: terminals() })) run("terminal.kill", { terminal: address });
      }
      cx.notify();
    });
  }

  // "Closed X", where it was, and Undo (⌘Z) for 8 seconds.
  // team: the sessions of the agents under it, which its Undo brings back with it.
  /** @param {{ a: import("./closed.js").SeenAgent, team: string[] }} params */
  toastClose({ a, team }) {
    this.closeSeq = (this.closeSeq ?? 0) + 1;
    const id = String(this.closeSeq);
    this.closes.set(id, { session: a.session, team, until: Date.now() + UNDO_TOAST_MS });
    if (this.closes.size > UNDO_CLOSES_KEPT) this.closes.delete(this.closes.keys().next().value ?? "");
    notify({
      title: `Closed ${a.name}`,
      body: a.leadName ? `Under ${a.leadName} · now in Recently closed` : "Now in Recently closed",
      level: "info",
      timeout: UNDO_TOAST_MS,
      action: { name: `gh44-agents.${UNDO_CLOSE_COMMAND}${id}`, args: { label: "Undo", shortcut: UNDO_CLOSE_SHORTCUT, session: a.session } },
    });
  }

  // A close toast's Undo: reopens it as Reopen does (a lead with its agents), once its record is read.
  /** @param {{ id: string, cx: import("gpui-kit").Context }} params */
  undoClose({ id, cx }) {
    const close = this.closes.get(id);
    if (!close) return;
    this.closes.delete(id);
    cx.spawn(async (cx) => {
      await this.loadClosed();
      // A lead comes back with its team: wait until its agents show finished too, or give up waiting.
      for (let waited = 0; waited < TEAM_WAIT.for; waited += TEAM_WAIT.every) {
        const finished = new Set(this.readClosed().agents.map((x) => x.session));
        if (getPendingTeam({ team: close.team, finished }).length === 0) break;
        await cx.sleep(TEAM_WAIT.every);
        await this.loadClosed();
      }
      const a = this.readClosed().agents.find((x) => x.session === close.session);
      if (!a) {
        notify({ title: "Could not undo the close", body: "Its session is not in Recently closed.", level: "warning" });
        return;
      }
      this.startReopen({ address: a.address, scope: "all", cx });
    });
  }

  // ⌘Z: undoes the newest close whose toast still shows, and takes the toast away; with none, the
  // key goes on to the focused terminal as if unbound.
  /** @param {import("gpui-kit").Context} cx */
  undoLastClose(cx) {
    const now = Date.now();
    const id = [...this.closes.entries()].reverse().find(([, c]) => c.until > now)?.[0];
    if (!id) {
      run("terminal.send_key", { keys: "cmd-z" });
      return;
    }
    const action = `gh44-agents.${UNDO_CLOSE_COMMAND}${id}`;
    const toasts = shared(SHARED_KEYS.toasts);
    if (Array.isArray(toasts)) setShared(SHARED_KEYS.toasts, toasts.filter((n) => n?.action?.name !== action));
    this.undoClose({ id, cx });
  }

  // How many Reopen brings back: a lead with everything under it, else one.
  /** @param {{ closed: any, address: string, isLead: boolean }} params */
  reopenCount({ closed, address, isLead }) {
    return isLead ? getReopenPlan({ model: closed.model, address, scope: "all", liveNames: [] }).length : 1;
  }

  // The pointer over a closed row: its Reopen shows.
  /** @param {string} address */
  closedHoverHandler(address) {
    return (/** @type {boolean} */ isHovered, /** @type {any} */ cx) => {
      if (isHovered) this.closedHover = address;
      else if (this.closedHover === address) this.closedHover = null;
      cx.notify();
    };
  }

  /** @param {{ address: string, scope: "all" | "one", cx: import("gpui-kit").Context }} params */
  startReopen({ address, scope, cx }) {
    cx.spawn(async (cx) => {
      const outcome = await this.reopenClosed({ address, scope, cx });
      switch (outcome.status) {
        case "done":
        case "gone":
          break;
        case "busy":
          notify({ title: `${outcome.name} is already coming back`, level: "info" });
          break;
        case "failed":
          notify({ title: `Could not reopen ${outcome.name}`, body: outcome.reason, level: "error" });
          break;
        default: {
          /** @type {never} */
          const unknownOutcome = outcome;
          return unknownOutcome;
        }
      }
      cx.notify();
    });
  }

  // Reopens a closed agent (scope all: a lead with its agents) as omnia-child opens a child: a pane
  // in its tab, claude --resume its session. Its agents open under the reopened lead, in the tab it
  // got (a gone tab opens a new space for the lead). Its row leaves once its session is live again.
  /** @param {{ address: string, scope: "all" | "one", cx: import("gpui-kit").Context }} params */
  async reopenClosed({ address, scope, cx }) {
    const closed = this.readClosed();
    const liveNames = terminals().filter((k) => (k.state ?? "live") === "live").map((k) => k.name).filter(Boolean);
    const plan = getReopenPlan({ model: closed, address, scope, liveNames });
    const nameOf = (/** @type {string} */ old) => closed.agents.find((a) => a.address === old)?.name ?? old;
    if (plan.length === 0) return /** @type {const} */ ({ status: "gone" });
    const finishedAt = (/** @type {string} */ old) => closed.agents.find((a) => a.address === old)?.finishedAt ?? 0;
    const liveSessions = new Set(terminals().map(getLiveSession).filter((x) => x !== null));
    // A start whose session is live is busy anyway (liveSessions); one older than REOPEN_KEEP_MS came back or failed.
    for (const [session, at] of this.reopenedAt) if (liveSessions.has(session) || Date.now() - at > REOPEN_KEEP_MS) this.reopenedAt.delete(session);
    const steps = plan.map((step) => ({ session: step.session, finishedAt: finishedAt(step.address) }));
    if (isReopenBusy({ steps, liveSessions, startedAt: this.reopenedAt })) return /** @type {const} */ ({ status: "busy", name: nameOf(address) });
    const until = Date.now() + RESUMING_MS;
    for (const step of plan) this.resuming.set(step.address, until);
    cx.notify();
    /** @type {Map<string, string>} the old address, the new one */
    const started = new Map();
    let leadPlacement = null;
    for (const step of plan) {
      const parent = step.parent ? started.get(step.parent) ?? null : null;
      const placement = step.parent && leadPlacement ? leadPlacement : { space: step.space, tab: step.tab };
      const failed = (/** @type {string} */ reason) => {
        for (const s of plan) if (!started.has(s.address)) this.resuming.delete(s.address);
        return /** @type {const} */ ({ status: "failed", name: nameOf(step.address), reason });
      };
      let opened;
      // Marked before it starts: a second Reopen meanwhile sees it busy.
      const startedAt = Date.now();
      this.reopenedAt.set(step.session, startedAt);
      const unmark = (/** @type {string} */ reason) => {
        if (this.reopenedAt.get(step.session) === startedAt) this.reopenedAt.delete(step.session);
        return failed(reason);
      };
      try {
        opened = await hc(getReopenArgs({ step, placement, parent }));
      } catch (error) {
        return unmark(String(error));
      }
      const newAddress = readReopenedAddress(opened.stdout);
      if (opened.code !== 0 || !newAddress) return unmark((opened.stderr || opened.stdout).trim().split("\n", 1)[0] || "hc run failed.");
      started.set(step.address, newAddress);
      this.unhideClosed(step.session);
      if (!step.parent && plan.length > 1) leadPlacement = (await this.placementOf({ address: newAddress, cx })) ?? placement;
    }
    return /** @type {const} */ ({ status: "done" });
  }

  // Where a just started terminal's pane is: its tab and space, once Herdr shows it; else its labels.
  /** @param {{ address: string, cx: import("gpui-kit").Context }} params @returns {Promise<{ space: string, tab: string } | null>} */
  async placementOf({ address, cx }) {
    for (let waited = 0; waited < REOPEN_PANE_WAIT.for; waited += REOPEN_PANE_WAIT.every) {
      const pane = panes().find((p) => p.terminal === address);
      const space = pane ? spaces().find((s) => s.tabs.some((tab) => tab.id === pane.tab)) : null;
      if (pane && space) return { space: space.id, tab: pane.tab };
      await cx.sleep(REOPEN_PANE_WAIT.every);
    }
    try {
      const got = await hc(["get", address, "--json"]);
      const labels = got.code === 0 ? JSON.parse(got.stdout)?.labels : null;
      return labels?.["herdr.space"] && labels?.["herdr.tab"] ? { space: labels["herdr.space"], tab: labels["herdr.tab"] } : null;
    } catch {
      return null; // Its agents open where they were instead.
    }
  }

  // A closed agent's row: a live row's look (icon, crown, its lead, its space) without a status,
  // and when it closed.
  /** @param {any} t @param {any} r @param {any} ctx */
  closedRow(t, r, { closed, now }) {
    const isLeadRow = r.kind === "lead";
    const address = isLeadRow ? r.lead.address : r.agent.address;
    const a = closed.byAddress.get(address);
    if (!a) return div();
    const foldKey = `fold:${address}`;
    const isFoldable = isLeadRow && r.children.length > 0;
    const isFolded = isFoldable && this.folded.has(foldKey);
    const leadName = isLeadRow ? null : (r.lead?.name ?? (a.liveLead ? closed.liveName(a.liveLead) : null));
    return this.rowBox(`row-${address}`, isFoldable).hover((s) => s.bg(t.hover))
      .on_hover(this.closedHoverHandler(address))
      .on_mouse_down("right", () => this.openClosedMenu({ a, count: this.reopenCount({ closed, address, isLead: isLeadRow }) }))
      .when(isFoldable, (e) => e.child(this.foldChevron(t, { address, foldKey, isFolded })))
      .child(this.agentIcon(t, { program: closed.program, isLead: isLeadRow, state: "closed" }))
      .child(h_flex().flex_1().min_w(0).items_center()
        .child(div().flex_initial().min_w(0).truncate().text_size(ROW_TEXT).text_color(t.muted).child(a.name))
        .when(isFolded, (e) => e.child(div().flex_none().ml(6).font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(r.children.length))))
        .when(Boolean(leadName), (e) => e.child(h_flex().flex_shrink(100).min_w(10).ml(6).gap(4).items_center().text_size(ROW_LABEL_TEXT).text_color(t.unknown)
          .child(svg(icon("crown")).size(10).flex_none().text_color(crownColor(t)))
          .child(div().min_w(0).truncate().child(leadName ?? "")))))
      .children(this.closedTrail(t, { a, closed, now, isLead: isLeadRow, hasSpace: r.isCross }));
  }

  // By lead, a closed lead as its group's header.
  /** @param {any} t @param {any} g @param {any} ctx */
  closedLeadHeader(t, g, { closed, now }) {
    const lead = g.lead;
    const a = closed.byAddress.get(lead.address);
    const isOpen = !this.folded.has(g.id);
    return h_flex().id(`lh-${lead.address}`).relative().h(28).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5)
      .text_size(ROW_TEXT).text_color(t.muted).hover((s) => s.bg(t.hover))
      .on_hover(this.closedHoverHandler(lead.address))
      .when(Boolean(a), (e) => e.on_mouse_down("right", () => a && this.openClosedMenu({ a, count: this.reopenCount({ closed, address: lead.address, isLead: true }) })))
      .child(div().id(`lh-fold-${lead.address}`).flex_none().rounded(4).text_color(t.unknown).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => this.toggleFold(g.id, cx))
        .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12)))
      .child(this.agentIcon(t, { program: closed.program, isLead: true, state: "closed" }))
      .child(div().flex_none().max_w(140).truncate().child(lead.name))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(g.count)))
      .child(div().flex_1())
      .when(Boolean(a), (e) => e.children(a ? this.closedTrail(t, { a, closed, now, isLead: true, hasSpace: true }) : []));
  }
}
