// The Assist tab: what to do next on my own work (brain/assist.js), one row per action with its
// button and ×, the merged worktrees' clean-up last. Reads the Brain service's files now and then,
// and toasts an action the first time it shows.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, shared, setShared, notify } from "herdr";
import { icon, palette, GUTTER } from "../ui.js";
import { button, holderStrip, statusLine } from "../controls.js";
import { focusAgent } from "../actions.js";
import { formatAgo } from "../ai/client.js";
import { getAssistActions, getShownAssistActions, getNewAssistActions, getSeenKeys, getPullRequestRun, getTicketRun } from "./assist.js";
import { getPicks, getSkillLists } from "./picks.js";
import { loadBrainConfig, loadBrainStatus, loadBrainFiles, requestCheckNow, saveBrainSkillLists, findAgentFor, isDemo } from "../data.js";

/** @typedef {import("./assist.js").AssistAction} AssistAction */
/** @typedef {import("./assist.js").KnownWorktrees} KnownWorktrees */
/** @typedef {import("./assist.js").MergedWorktree} MergedWorktree */
/** @typedef {import("./service/watch-linear.mjs").IssueSnapshotItem} IssueSnapshotItem */
/** @typedef {{ ref: string, label: string, branch: string | null, main?: string, folderName?: string, worktree?: string, space?: string }} AssistTarget */
/**
 * @typedef {{ agentLabel: string, branch: string | null } & (
 *   | { kind: "skill", target: AssistTarget, skill: string, label: string }
 *   | { kind: "open", url: string, label: string }
 * )} AssistRun
 */
/**
 * What the view needs from the panel: the known worktrees (null until the shown repo's are loaded),
 * the clean-up banner, the shown repo and its worktrees, and starting a skill.
 * @typedef {{
 *   getKnownWorktrees: () => KnownWorktrees | null,
 *   getRowSkills: () => import("../settings.js").Skills,
 *   cleanupBanner: (params: { merged: MergedWorktree[], onDismiss: () => void }) => any,
 *   getShownRepo: () => string | null,
 *   getRepoWorktrees: () => { path: string, branch: string }[],
 *   findSpaceIn: (folder: string) => string | null,
 *   ticketBranch: (issue: { identifier: string, branch: string | null }) => string,
 *   repoMain: () => string | null,
 *   isPreparing: (label: string) => boolean,
 *   startSkill: (params: { skill: string, target: AssistTarget, isWorktree: boolean }) => void,
 *   openSettings: (cx: import("gpui-kit").Context) => void,
 *   message: (params: { title: string, body?: string, action?: { label: string, onClick: (cx: import("gpui-kit").Context) => void } }) => any,
 *   skeleton: () => any,
 *   focusPanel: () => void,
 * }} AssistHost
 */

const STORE = {
  // The dismiss keys × kept: an action stays hidden until it changes.
  dismissed: "hub.assist.dismissed",
  // The toast keys already toasted; missing until the first read.
  seen: "hub.assist.seen",
};
// Files are read this often while the tab shows, and this often in the background (for toasts).
const READ_SHOWN_MS = 3_000;
const READ_HIDDEN_MS = 15_000;
// A Check now shows as checking until the next check lands, or this long at most.
const CHECK_WAIT_MS = 180_000;
const MAX_DISMISSED = 500;
const ADDRESS_REVIEW_SKILL = "gh44-address-review";
const RESOLVE_CONFLICTS_SKILL = "gh44-resolve-conflicts";
const PLAN_SKILL = "gh44-plan";
const OPEN_PR = "Open PR";
const NO_WORKTREES = { merged: [], branches: [] };

// Kept at module scope, so a new panel copy shows the last read at once.
const state = {
  /** @type {import("./config.js").BrainConfig | null} */
  config: null,
  /** @type {import("./client.js").BrainStatus | null} */
  status: null,
  /** @type {import("./client.js").BrainFiles | null} */
  files: null,
  readAt: 0,
  isReading: false,
  /** @type {number | null} */
  checkAskedAt: null,
  // The skill lists last written to brain/skills.json, as JSON.
  skillsWritten: "",
};

/** @param {string} store @returns {string[]} */
const readKeys = (store) => {
  const saved = shared(store);
  return Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : [];
};

const isChecking = () => {
  const askedAt = state.checkAskedAt;
  if (askedAt === null || Date.now() - askedAt > CHECK_WAIT_MS) return false;
  return !(Date.parse(state.status?.lastCheckAt ?? "") >= askedAt);
};

// The row's title and its page.
/** @param {AssistAction} action @returns {{ title: string, url: string | null }} */
const describeAction = (action) => {
  switch (action.kind) {
    case "resolveConflicts":
    case "addressReview":
    case "readyToMerge":
      return { title: `#${action.pr.number} ${action.pr.title}`, url: action.pr.url };
    case "startTicket": return { title: `${action.issue.identifier} ${action.issue.title}`, url: action.issue.url };
    case "cleanup": return { title: "Clean up merged worktrees", url: null };
    default: {
      /** @type {never} */
      const unknownAction = action;
      return unknownAction;
    }
  }
};

export class AssistView {
  /** @param {{ host: AssistHost }} params */
  constructor({ host }) {
    this.host = host;
  }

  // Every panel tick: read the files now and then and toast new actions.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    if (state.config?.isOn && !isDemo()) this.writeSkillLists();
    const now = Date.now();
    if (state.isReading || now - state.readAt < (isShown ? READ_SHOWN_MS : READ_HIDDEN_MS)) return;
    state.isReading = true;
    state.readAt = now;
    cx.spawn(async (cx) => {
      try {
        const [config, status, files] = await Promise.all([loadBrainConfig(), loadBrainStatus(), loadBrainFiles()]);
        Object.assign(state, { config, status, files });
        if (!isDemo()) this.toastNewActions();
      } finally {
        state.isReading = false;
        cx.notify();
      }
    });
  }

  // The service picks row skills from the tabs' runnable skills: written when they change.
  writeSkillLists() {
    const lists = getSkillLists(this.host.getRowSkills());
    const text = JSON.stringify(lists);
    if (text === state.skillsWritten) return;
    state.skillsWritten = text;
    void saveBrainSkillLists(lists).then((r) => {
      // Not saved: tried again on the next tick.
      if (r.status !== "success") state.skillsWritten = "";
    });
  }

  // The model's skill per GitHub PR and Linear issue url, for the rows; none while Brain is off.
  /** @returns {Record<string, import("../row-action.js").ModelPick>} */
  getPicks() {
    return state.config?.isOn && state.files ? getPicks(state.files) : {};
  }

  // The actions now; null before the first read.
  /** @param {KnownWorktrees} worktrees */
  getActions(worktrees) {
    if (!state.files) return null;
    return getAssistActions({ ...state.files, worktrees, isWatching: Boolean(state.config?.isOn) });
  }

  // A toast per action not seen before. The first read only remembers what is there, and nothing
  // toasts until the shown repo's worktrees are known (else every ticket would look unstarted).
  toastNewActions() {
    const worktrees = this.host.getKnownWorktrees();
    const actions = worktrees ? this.getActions(worktrees) : null;
    if (!actions) return;
    const saved = shared(STORE.seen);
    const seenKeys = readKeys(STORE.seen);
    setShared(STORE.seen, getSeenKeys({ actions, seenKeys }));
    if (!Array.isArray(saved)) return;
    const dismissed = readKeys(STORE.dismissed);
    for (const action of getShownAssistActions({ actions: getNewAssistActions({ actions, seenKeys }), dismissed })) {
      notify({ title: describeAction(action).title, body: action.reason, level: "info", action: { name: "gh44-omnia.assist" } });
    }
  }

  // The header tab's count: the actions × has not hidden.
  /** @returns {number | null} */
  shownCount() {
    const actions = this.getActions(this.host.getKnownWorktrees() ?? NO_WORKTREES);
    return actions ? getShownAssistActions({ actions, dismissed: readKeys(STORE.dismissed) }).length : null;
  }

  // ---------- view ----------

  render() {
    const t = theme();
    const worktrees = this.host.getKnownWorktrees() ?? NO_WORKTREES;
    const actions = this.getActions(worktrees);
    if (!actions || !state.config) return this.host.skeleton();
    const shown = getShownAssistActions({ actions, dismissed: readKeys(STORE.dismissed) });
    const rows = shown.map((action) => this.entry(action));
    // Off: the merged worktrees still show, with the way to turn watching on under them.
    const isOn = state.config.isOn;
    return v_flex().flex_1().min_h(0)
      .child(v_flex().flex_none().px(GUTTER).pt(12).pb(10).border_b(1).border_color(t.border).child(this.statusBar()))
      .child(v_flex().id("assist-list").flex_1().min_h(0).pt(8).pb(4).gap(3).overflow_y_scrollbar()
        .on_mouse_down("left", () => this.host.focusPanel())
        .children(rows)
        .when(!isOn, (el) => el.child(this.offState()))
        .when(isOn && rows.length === 0, (el) => el.child(this.host.message({ title: "Nothing needs you", body: "Your PRs and tickets have no next step right now." }))));
  }

  offState() {
    return this.host.message({
      title: "Watch my work is off",
      body: "Turn it on to see what your PRs and tickets need next.",
      action: { label: "Open settings", onClick: (cx) => this.host.openSettings(cx) },
    });
  }

  // ● Watching your work · checked 4m ago · [Check now]
  statusBar() {
    const status = state.status;
    const isOn = Boolean(state.config?.isOn);
    const isRunning = Boolean(status?.isRunning);
    const ago = formatAgo(status?.lastCheckAt ?? null);
    /** @returns {{ tone: import("../controls.js").StatusTone, text: string }} */
    const getLine = () => {
      if (!isOn) return { tone: "off", text: "Not watching your work" };
      if (!isRunning) return { tone: "off", text: "Watching your work, the service is starting…" };
      if (status?.lastError) return { tone: "warning", text: `Last check failed: ${status.lastError.message}` };
      if (isChecking()) return { tone: "checking", text: "Checking your work…" };
      return { tone: "connected", text: `Watching your work${ago ? ` · checked ${ago}` : ""}` };
    };
    const action = isOn && isRunning
      ? button({ id: "assist-check-now", label: isChecking() ? "Checking…" : "Check now", variant: isChecking() ? "busy" : "normal", onClick: (cx) => this.handleCheckNow(cx) })
      : button({ id: "assist-open-settings", label: "Settings", onClick: (cx) => this.host.openSettings(cx) });
    return statusLine({ id: "assist-status", ...getLine(), action });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleCheckNow(cx) {
    if (isChecking()) return;
    state.checkAskedAt = Date.now();
    cx.spawn(async (cx) => {
      const r = await requestCheckNow();
      if (r.status === "success") return;
      state.checkAskedAt = null;
      notify({ title: "Could not ask for a check", body: r.message, level: "warning" });
      cx.notify();
    });
  }

  /** @param {AssistAction} action */
  handleDismiss(action) {
    const dismissed = readKeys(STORE.dismissed);
    setShared(STORE.dismissed, [...new Set([...dismissed, ...action.dismissKeys])].slice(-MAX_DISMISSED));
  }

  // One row: the sparkle holder, the item and the reason in violet, the button and ×.
  /** @param {AssistAction} action */
  entry(action) {
    if (action.kind === "cleanup") return this.host.cleanupBanner({ merged: action.worktrees, onDismiss: () => this.handleDismiss(action) });
    const t = theme();
    const { title, url } = describeAction(action);
    const dismiss = div().id(`assist-dismiss-${action.id}`).flex_none().size(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Hide until it changes")
      .on_click((_e, cx) => { cx.stop_propagation(); this.handleDismiss(action); cx.notify(); })
      .child(svg(icon("x")).size(13));
    return div().mx(GUTTER - 4).child(holderStrip({
      id: `assist-${action.id}`, tone: "ai", iconName: "sparkle", tip: "Assist",
      body: v_flex().gap(2)
        .child(div().truncate().text_size(13.5).font_medium().text_color(t.foreground).child(title))
        .child(div().truncate().text_size(11.5).text_color(palette(t).ai).child(action.reason)),
      trailing: h_flex().gap(6).items_center().child(this.primaryButton(action)).child(dismiss),
      onClick: url ? (cx) => cx.open_url(url) : null,
    }));
  }

  // The action's button: its agent when one works on the item, else what getRun says: the skill
  // where it may run, or the PR or ticket page.
  /** @param {Exclude<AssistAction, { kind: "cleanup" }>} action */
  primaryButton(action) {
    const id = `assist-run-${action.id}`;
    const run = this.getRun(action);
    const agent = findAgentFor({ label: run.agentLabel, branch: run.branch });
    if (agent) return button({ id, label: "Go to agent", onClick: () => focusAgent(agent) });
    switch (run.kind) {
      case "open": {
        const { url } = run;
        return button({ id, label: run.label, variant: "primary", onClick: (cx) => cx.open_url(url) });
      }
      case "skill": {
        if (this.host.isPreparing(run.target.label)) return button({ id, label: "Preparing…", variant: "busy" });
        const { skill, target } = run;
        return button({ id, label: run.label, variant: "primary", onClick: () => this.host.startSkill({ skill, target, isWorktree: true }) });
      }
      default: {
        /** @type {never} */
        const unknownRun = run;
        return unknownRun;
      }
    }
  }

  // What an action's button does: a PR's skill in its worktree of the shown repo (assist.js
  // getPullRequestRun), a ticket's plan in a new worktree of the shown repo (getTicketRun); else
  // it opens the PR or ticket. agentLabel and branch: how its agent is found.
  /** @param {Exclude<AssistAction, { kind: "cleanup" }>} action @returns {AssistRun} */
  getRun(action) {
    switch (action.kind) {
      case "readyToMerge": {
        const { pr } = action;
        return { kind: "open", url: pr.url, label: OPEN_PR, agentLabel: `#${pr.number}`, branch: pr.branch };
      }
      case "resolveConflicts":
      case "addressReview": {
        const { pr } = action;
        const label = `#${pr.number}`;
        const place = getPullRequestRun({ pr, shownRepo: this.host.getShownRepo(), repoWorktrees: this.host.getRepoWorktrees() });
        if (place.kind === "open") return { kind: "open", url: pr.url, label: OPEN_PR, agentLabel: label, branch: pr.branch };
        const space = this.host.findSpaceIn(place.worktree);
        const target = { ref: pr.url, label, branch: pr.branch, worktree: place.worktree, ...(space ? { space } : {}) };
        return action.kind === "resolveConflicts"
          ? { kind: "skill", target, skill: RESOLVE_CONFLICTS_SKILL, label: "Resolve conflicts", agentLabel: label, branch: pr.branch }
          : { kind: "skill", target, skill: ADDRESS_REVIEW_SKILL, label: "Address review", agentLabel: label, branch: pr.branch };
      }
      case "startTicket": {
        const { issue } = action;
        const branch = this.host.ticketBranch(issue);
        const place = getTicketRun({ issue, repoMain: this.host.repoMain(), repoBranches: this.host.getRepoWorktrees().map((w) => w.branch) });
        if (place.kind === "open") return { kind: "open", url: issue.url, label: "Open ticket", agentLabel: issue.identifier, branch };
        return {
          kind: "skill", target: { ref: issue.identifier, label: issue.identifier, branch, folderName: issue.identifier, main: place.main },
          skill: PLAN_SKILL, label: "Start and plan", agentLabel: issue.identifier, branch,
        };
      }
      default: {
        /** @type {never} */
        const unknownAction = action;
        return unknownAction;
      }
    }
  }
}
