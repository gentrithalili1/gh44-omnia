// The Overview tab (id: context): what the focused agent is doing and every link it works with.
// On top, a header (tab and branch) and a headline: the goal, from haiku over the last prompts and
// activity, made when the tab opens on the agent and its task changed, else a line made without AI. It
// stays still while the agent works: its status shows in the sidebar and in Steps.
// Then its links, found from its own data (its link.* labels, its Claude transcript, its branch): its
// PRs and ticket are the GitHub and Linear tabs' rows (main.js pullRequestEntry, issueEntry), whose
// actions run in the agent; docs and Slack threads are rows in the same look. Then the detail: the
// steps since your last prompt (its notes and described calls, from its transcript), the prompts you wrote (a click scrolls the
// agent's terminal to one) and ✦ Summary, which runs haiku only on a click and is saved per agent.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, notify } from "herdr";
import { familyIcon, isOmniaIconsShown } from "../crewIcon.js";
import { icon, palette, themeColors, MONO_FONT, GUTTER } from "../ui.js";
import { formatClock, formatElapsed } from "../row-action.js";
import {
  findLinks, needsQuickCheck, toAgentMarkdown, toGatherInput, getSummaryKey, canStartGather, formatAgo, NO_TRANSCRIPT,
  needsSlackRead, getSlackThreadKeyOfUrl, getSlackThreadTitle, getLinkRowActions, toCatchUpPrompt,
  toHeadlineInput, getHeadlineHash, getHeadlineFallback, toSummaryText, countPullRequestsToFix, toPromptNeedle, countLaterSamePrompts, toTypedPrompt,
  toSteps, getStepElapsedMs, formatStepTime,
} from "./state.js";
import {
  readFocusedTab, readLinkLabels, loadTranscript, forgetTranscript, loadLinkedTicket, loadLinkedPullRequest, openLink, loadGather, runGather, pasteIntoAgent,
  loadSlackCache, saveSlackRead, readSlackThread, loadHeadline, runHeadline, scrollToPrompt, readReducedMotion,
} from "../data.js";

/** @typedef {import("./state.js").AgentLinks} AgentLinks */
/** @typedef {import("./state.js").LinkKind} LinkKind */
/** @typedef {import("./client.js").FocusedTab} FocusedTab */
/** @typedef {import("./state.js").AgentTranscript} AgentTranscript */
/** @typedef {import("./state.js").Gather} Gather */
/** @typedef {import("./state.js").LinkedTicketResult} LinkedTicketResult */
/** @typedef {import("./state.js").LinkedPullRequestResult} LinkedPullRequestResult */
/** @typedef {import("./state.js").LinkRowAction} LinkRowAction */
/** @typedef {import("herdr").AgentInfo} AgentInfo */
/** @typedef {import("./state.js").HeadlinePullRequest} HeadlinePullRequest */
/** @typedef {import("./state.js").PullRequestState} PullRequestState */
// A row as the panel keeps it for the keyboard, the menu and the details (main.js handleKey).
/**
 * @typedef {{ id: string, url: string, element: any, primary: (cx: import("gpui-kit").Context) => void, actions: string[],
 *   openDetails: () => void, start: (params: { skill: string, cx: import("gpui-kit").Context }) => void,
 *   runAction?: (params: { action: LinkRowAction, cx: import("gpui-kit").Context }) => void }} OverviewRow
 */
// A link row's holder: its tone, glyph and tip.
// family: its Omnia icon (crew.js), shown in its place with Omnia icons on.
/** @typedef {{ tone: string, icon: string, tip: string, family?: import("../crew.js").FamilyKind }} Holder */

// The Send to agent footer is off for now; true brings it back.
const IS_SEND_SHOWN = false;
// The transcript is looked at again after this; it is read only when it grew.
// Often, so a new prompt and each step show soon; it is read only when it grew.
const TRANSCRIPT_CHECK_MS = 3000;
// The ✦ while a summary runs: its glyphs in turn, with a pulse.
const SPARKLE = "✦";
const SPARKLE_FRAMES = ["✦", "✧", "✶", "✧"];
const SPARKLE_FRAME_MS = 180;
const SPARKLE_PULSE = { from: 0.45, to: 1, period: 900 };
const SKELETON_WIDTHS = /** @type {const} */ (["96%", "88%", "70%"]);
// After a failed headline run, the next one waits this long.
const HEADLINE_RETRY_MS = 5 * 60_000;
// The prompts list shows this many until "Show all".
const PROMPTS_SHOWN = 8;
// How long the summary's copy button shows its check.
const COPIED_MS = 1500;
const MAX_PROMPT_TIP = 600;
const BRANCH_MAX_WIDTH = 190;
// The first headline's loading look: a bar the size of the goal line, a glint sweeping it.
const HEADLINE_BARS = /** @type {const} */ ([{ width: "94%", period: 1500 }]);
const HEADLINE_BAR_HEIGHT = 12;
const GLINT_WIDTH = 96;
const GLINT_SWEEP = { from: -GLINT_WIDTH, to: 460 };
const GLINT_OPACITY = 0.22;
// Steps: the section's name, the spinner on the running step (the panel's own), and a blocked step's ! pulse.
const STEPS_TITLE = "Steps";
const SPINNER_ICON = "mods/workspace-chrome/spinner.svg";
const SPINNER_PERIOD_MS = 900;
const BLOCKED_PULSE = { from: 0.45, to: 1, period: 1600 };
// A done step's tint behind its check.
const DONE_TINT = 0.18;
const STEP_MARK = 14;
// The line through the marks: the list's left padding, and the line's offset and width in it.
const STEP_INDENT = 22;
const STEP_LINE = { left: 6, width: 1.5, inset: 9 };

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
  // The kinds of link whose section is folded; all open by default.
  /** @type {Set<LinkKind>} */
  foldedSections: new Set(),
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
  // Saved headlines by key; undefined: not read yet. One run at a time, for the focused agent only.
  /** @type {Record<string, import("./state.js").Headline | null>} */
  headlines: {},
  /** @type {Set<string>} */
  headlinesLoading: new Set(),
  /** @type {string | null} */
  headlineRunning: null,
  // Per key: whether a run is due (the Overview opened on it), and when a run last failed.
  /** @type {Set<string>} */
  headlinesDue: new Set(),
  /** @type {Record<string, number>} */
  headlineFailedAt: {},
  // The summary just copied, by key, so its button shows a check for COPIED_MS.
  /** @type {string | null} */
  copiedSummary: null,
  // The Prompts section: folded by default; all prompts or the newest PROMPTS_SHOWN.
  isPromptsOpen: false,
  // The Steps section: open by default; all its steps shown for the prompt at this time ("Show n earlier").
  isStepsFolded: false,
  /** @type {number | null} */
  allStepsPromptAt: null,
  isShowingAllPrompts: false,
  // The OS's Reduce Motion: null until read, once. While unknown, nothing moves.
  /** @type {boolean | null} */
  isReducedMotion: null,
  isReducedMotionLoading: false,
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
    case "ticket": return { iconName: "linear", title: "Ticket", family: /** @type {const} */ ("ticket") };
    case "pr": return { iconName: "github", title: "Pull requests", family: /** @type {const} */ ("pr-open") };
    case "slack": return { iconName: "slack", title: "Slack threads", family: /** @type {const} */ ("thread") };
    case "doc": return { iconName: "doc", title: "Docs", family: /** @type {const} */ ("link") };
    default: {
      /** @type {never} */
      const unknownKind = kind;
      return unknownKind;
    }
  }
};

/** @param {AgentLinks} links */
const hasAnyLink = (links) => Boolean(links.ticket) || links.pullRequests.length + links.slackThreads.length + links.docs.length > 0;

const LOADING = "loading…";
// A link row's button shows no agent status: only a PR's or ticket's case runs in the agent.
/** @type {import("../row-action.js").RowStatus | null} */
const NO_STATUS = null;
// Nor a skill: its button and menu run its own actions.
/** @type {string | null} */
const NO_SKILL = null;
/** @type {Record<"merged" | "closed", Holder>} */
const ENDED_PULL_REQUEST = {
  merged: { tone: "neutral", icon: "check", tip: "Merged", family: "pr-merged" }, closed: { tone: "neutral", icon: "x", tip: "Closed", family: "pr-closed" },
};

// An Overview row's id: the same while its PR or ticket loads and once it has, so the selection stays.
/** @param {string} id */
const toRowId = (id) => `context-${id}`;

// Why a PR or ticket did not load, for its row.
/** @param {{ kind: "ticket" | "pr", error: import("./state.js").SourceError }} params */
const getLoadErrorText = ({ kind, error }) => {
  switch (error.reason) {
    case "auth": return kind === "ticket" ? "Add your Linear key in ⚙ › Linear to see the ticket" : "gh is not logged in: run gh auth login";
    case "notFound": return kind === "ticket" ? "Ticket not found" : "GitHub has no PR at this link";
    case "failed": return error.message || "Could not load it";
    default: {
      /** @type {never} */
      const unknownReason = error.reason;
      return unknownReason;
    }
  }
};

// GitHub's review decision in the headline's words.
/** @param {string | null | undefined} decision @returns {HeadlinePullRequest["review"]} */
const toReview = (decision) => {
  if (decision === "APPROVED") return "approved";
  return decision === "CHANGES_REQUESTED" ? "changes" : null;
};

// A machine's name from a remote address ("box/t3" is on "box").
/** @param {string} address */
const getMachine = (address) => address.split("/")[0];

/** @param {{ hasSummary: boolean, hasLinks: boolean }} params */
const getSendNote = ({ hasSummary, hasLinks }) => {
  if (!hasSummary) return "links only";
  return hasLinks ? "summary + links" : "summary only";
};

export class ContextView {
  // hub: the panel (main.js), whose rows, strips and lists the tab shares.
  /** @param {{ hub: import("../main.js").default }} params */
  constructor({ hub }) {
    this.hub = hub;
    /** @type {{ key: string, transcript: import("./state.js").Transcript, links: AgentLinks } | null} */
    this.linksMemo = null;
    // The ⚙ "Overview headline with AI" setting, as the last tick read it: off shows the line made without AI.
    this.isHeadlineOn = true;
    // The agent's key the last shown tick followed; another (or none) means the Overview opened on it.
    /** @type {string | null} */
    this.headlineFollowed = null;
  }

  // The focused agent and its links. Found again only when its transcript, labels or branch change.
  /** @returns {{ focusedTab: FocusedTab | null, address: string | null, links: AgentLinks | null, transcript: AgentTranscript, summaryKey: string | null }} */
  focusedLinks() {
    const focusedTab = readFocusedTab();
    const address = focusedTab?.terminal ?? null;
    if (!focusedTab || !address) return { focusedTab, address, links: null, transcript: NO_TRANSCRIPT, summaryKey: null };
    const labels = readLinkLabels(address);
    const transcript = state.transcripts[address] ?? NO_TRANSCRIPT;
    const pullRequests = this.hub.contextPullRequests();
    const key = JSON.stringify([address, labels, focusedTab.branch, pullRequests.map((p) => [p.url, p.title])]);
    if (this.linksMemo?.key !== key || this.linksMemo.transcript !== transcript) {
      this.linksMemo = { key, transcript, links: findLinks({ labels, ...transcript, branch: focusedTab.branch, pullRequests }) };
    }
    const links = this.linksMemo.links;
    return { focusedTab, address, links, transcript, summaryKey: getSummaryKey({ sessionId: transcript.sessionId, address }) };
  }

  // Every panel tick while the tab shows: the transcript when due, and each link's details unless fresh.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean, isHeadlineOn: boolean }} params */
  tick({ cx, isShown, isHeadlineOn }) {
    // Shown again later: the Overview opens on its agent anew (a headline moment).
    if (!isShown || !isHeadlineOn) this.headlineFollowed = null;
    if (!isShown) return;
    this.isHeadlineOn = isHeadlineOn;
    if (state.isReducedMotion === null && !state.isReducedMotionLoading) {
      state.isReducedMotionLoading = true;
      cx.spawn(async (cx) => {
        state.isReducedMotion = await readReducedMotion();
        cx.notify();
      });
    }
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
      this.fetchOnce({ cx, key: id, load: async () => { state.tickets[id] = await loadLinkedTicket({ id }); } });
    }
    for (const pr of links.pullRequests) {
      this.fetchOnce({ cx, key: pr.url, load: async () => { state.pullRequests[pr.url] = await loadLinkedPullRequest({ url: pr.url }); } });
    }
    this.readSlackThreads({ cx, links, transcript: state.transcripts[address] ?? NO_TRANSCRIPT });
    if (isHeadlineOn) this.tickHeadline({ cx });
  }

  // The headline: the saved one read once, then a haiku run only when the Overview opens on this agent
  // and the input's hash changed since the saved one. Opening re-reads the transcript first, so the
  // run sees the last reply. Only an agent with a transcript gets one; one run at a time; after a
  // failure, an open within HEADLINE_RETRY_MS does not run again.
  /** @param {{ cx: import("gpui-kit").Context }} params */
  tickHeadline({ cx }) {
    const { focusedTab, address, links, transcript, summaryKey: key } = this.focusedLinks();
    const isOpened = this.headlineFollowed !== key;
    this.headlineFollowed = key;
    if (!address || !key) return;
    if (isOpened) {
      state.headlinesDue.add(key);
      delete state.transcriptsCheckedAt[address];
    }
    if (!focusedTab?.agent || !links || transcript.sessionId === null) return;
    if (state.headlines[key] === undefined) {
      if (state.headlinesLoading.has(key)) return;
      state.headlinesLoading.add(key);
      cx.spawn(async (cx) => {
        try {
          state.headlines[key] = await loadHeadline(key);
        } catch {
          // Unreadable: no headline yet; the next run writes it again.
          state.headlines[key] = null;
        } finally {
          state.headlinesLoading.delete(key);
          cx.notify();
        }
      });
      return;
    }
    // Due, nothing else running, the transcript read since the open, and no failure just now.
    if (!state.headlinesDue.has(key) || state.headlineRunning || state.transcriptsCheckedAt[address] === undefined) return;
    if (Date.now() - (state.headlineFailedAt[key] ?? 0) < HEADLINE_RETRY_MS) return;
    state.headlinesDue.delete(key);
    const input = this.headlineInput({ focusedTab, links, transcript });
    const inputHash = getHeadlineHash(input);
    if (state.headlines[key]?.inputHash === inputHash) return;
    state.headlineRunning = key;
    cx.spawn(async (cx) => {
      try {
        const r = await runHeadline({ key, inputHash, input });
        if (r.status === "success") state.headlines[key] = r.headline;
        else state.headlineFailedAt[key] = Date.now();
      } finally {
        state.headlineRunning = null;
        cx.notify();
      }
    });
  }

  // The headline's input for the focused agent: branch, ticket, last prompts and activity, PRs.
  /** @param {{ focusedTab: FocusedTab, links: AgentLinks, transcript: AgentTranscript }} params */
  headlineInput({ focusedTab, links, transcript }) {
    const issue = links.ticket ? this.freshIssue(links.ticket.id) : null;
    const ticket = links.ticket ? (issue ? `${issue.identifier}: ${issue.title}` : links.ticket.id) : null;
    return toHeadlineInput({ branch: focusedTab.branch, ticket, transcript, pullRequests: this.headlinePullRequests(links) });
  }

  // A PR as fresh as the panel knows it: the Overview's own fetch, or a GitHub list's copy when that
  // list loaded later (so CI and review match the GitHub tab). state: null until either is known.
  /** @param {string} url @returns {{ pr: import("../main.js").PullRequestItem | null, state: PullRequestState | null }} */
  freshPullRequest(url) {
    const details = state.pullRequests[url];
    const loaded = details?.status === "success" ? details : null;
    const listed = this.hub.findListedPullRequest(url);
    if (listed && (!loaded || listed.at > (state.checks[url]?.checkedAt ?? 0))) {
      return { pr: listed.item, state: listed.item.isDraft ? "draft" : "open" };
    }
    return { pr: loaded?.pr ?? null, state: loaded?.state ?? null };
  }

  // A ticket as fresh as the panel knows it, as freshPullRequest picks a PR.
  /** @param {string} id */
  freshIssue(id) {
    const details = state.tickets[id];
    const loaded = details?.status === "success" ? details.issue : null;
    const listed = this.hub.findListedIssue(id);
    if (listed && (!loaded || listed.at > (state.checks[id]?.checkedAt ?? 0))) return listed.item;
    return loaded;
  }

  // The linked PRs whose state is known, for the headline and the tab's badge.
  /** @param {AgentLinks} links @returns {HeadlinePullRequest[]} */
  headlinePullRequests(links) {
    return links.pullRequests.flatMap((link) => {
      const { pr, state: prState } = this.freshPullRequest(link.url);
      if (!pr || !prState) return [];
      return [{ ref: `#${link.number}`, state: prState, ci: pr.ci, review: toReview(pr.decision), hasConflicts: pr.hasConflicts }];
    });
  }

  // The tab's badge: the focused agent's PRs that need fixing (failing CI, changes requested, conflicts).
  attentionCount() {
    const { links } = this.focusedLinks();
    return links ? countPullRequestsToFix(this.headlinePullRequests(links)) : 0;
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
    const { summaryKey } = this.focusedLinks();
    if (summaryKey) {
      state.headlinesDue.add(summaryKey);
      delete state.headlineFailedAt[summaryKey];
    }
  }

  // A prompt's row: the agent's chat pages up to it. When it is not on screen
  // or not in the history, the prompt is copied instead.
  /** @param {{ cx: import("gpui-kit").Context, agent: AgentInfo | null, prompts: string[], index: number }} params */
  handleOpenPrompt({ cx, agent, prompts, index }) {
    const prompt = prompts[index] ?? "";
    const typed = toTypedPrompt(prompt) ?? prompt;
    cx.spawn(async (cx) => {
      const r = agent
        ? await scrollToPrompt({ terminal: agent.address, needle: toPromptNeedle(typed), skip: countLaterSamePrompts({ prompts, index }), sleep: (ms) => cx.sleep(ms) })
        : null;
      if (r?.status === "success") return;
      cx.write_to_clipboard(typed);
      const title = r?.reason === "noView" ? "The agent's terminal is not on screen" : "That prompt is no longer in the agent's chat";
      notify({ title, body: "Copied the prompt instead.", level: "info" });
    });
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

  /** @param {LinkKind} kind */
  handleToggleSection(kind) {
    if (state.foldedSections.has(kind)) state.foldedSections.delete(kind);
    else state.foldedSections.add(kind);
  }

  // Status first: the header (tab, branch) and the headline, fixed above the list. Then Steps
  // and Prompts, then the links, a head per kind over its rows (all direct children of the list, so the
  // keyboard can scroll to a row), then ✦ Summary. Only sections with data show; with no tab, or
  // a tab with neither an agent nor links, one quiet line.
  render() {
    const { focusedTab, address, links, transcript, summaryKey } = this.focusedLinks();
    this.hub.visible.context = [];
    if (!focusedTab || !address || !links || !summaryKey) return this.empty("No tab to follow");
    const runIn = focusedTab.agent;
    const hasLinks = hasAnyLink(links);
    if (!runIn && !hasLinks) {
      return this.empty(`No agent in ${focusedTab.tabName}`);
    }
    const isRemote = address.includes("/");
    const hasTranscript = transcript.sessionId !== null;
    const slackThreads = getSlackThreads({ links, transcript });
    /** @type {{ kind: LinkKind, rows: OverviewRow[] }[]} */
    const sections = [
      { kind: "pr", rows: links.pullRequests.map((link) => this.pullRequestRow({ link, runIn })) },
      { kind: "ticket", rows: links.ticket ? [this.ticketRow({ ticket: links.ticket, runIn })] : [] },
      { kind: "doc", rows: links.docs.map((doc) => this.linkRow({
        kind: "doc", id: doc.url, url: doc.url, title: doc.title, ref: "doc", facts: [], holder: { tone: "neutral", icon: "doc", tip: "Doc", family: "link" }, runIn,
      })) },
      { kind: "slack", rows: links.slackThreads.map((thread) => this.linkRow({
        kind: "slack", id: thread.url, url: thread.url, title: getSlackThreadTitle(slackThreads[thread.url]), ref: "thread",
        facts: [formatClock({ at: thread.at, now: Date.now() })], holder: { tone: "neutral", icon: "slack", tip: "Slack thread", family: "thread" }, runIn,
      })) },
    ];
    /** @type {any[]} */
    const children = [];
    /** @type {(OverviewRow & { index: number })[]} */
    const selectable = [];
    // Steps first, right above Prompts: the agent's plan of work as it goes.
    if (runIn) children.push(...this.stepsSection({ agent: runIn, transcript }));
    // Prompt rows are list rows too: ↑↓ reach them and Enter scrolls the agent to one.
    const prompts = this.promptsSection({ agent: runIn, transcript });
    if (prompts.head) children.push(prompts.head);
    for (const row of prompts.rows) {
      selectable.push({ ...row, index: children.length });
      children.push(row.element);
    }
    // Links under the prompts: a head per kind over its rows.
    for (const section of sections.filter((s) => s.rows.length > 0)) {
      const isFolded = state.foldedSections.has(section.kind);
      const head = getSectionHead(section.kind);
      children.push(this.sectionHead({
        id: `context-${section.kind}`, ...head, count: section.rows.length, isFolded, onToggle: () => this.handleToggleSection(section.kind),
      }));
      if (isFolded) continue;
      for (const row of section.rows) {
        selectable.push({ ...row, index: children.length });
        children.push(row.element);
      }
    }
    if (hasTranscript) children.push(this.summarySection({ key: summaryKey, links, transcript }));
    this.hub.visible.context = selectable;
    const gather = state.gathers[summaryKey] ?? null;
    return v_flex().id("context").flex_1().min_h(0)
      .child(this.header({ focusedTab, address, links, transcript, summaryKey, isRemote }))
      .child(v_flex().id("context-body").flex_1().min_h(0).pt(4).pb(16).overflow_y_scrollbar().track_scroll(this.hub.scroll)
        .on_mouse_down("left", () => this.hub.handle.focus())
        .children(children))
      .when(IS_SEND_SHOWN && (hasLinks || Boolean(gather)), (el) => el.child(this.sendFooter({ focusedTab, links, gather, hasLinks })));
  }

  // The header: the tab and branch on one line, then the headline: the goal. No status cue and no
  // per-turn progress: it changes only when the task does. A remote agent says its machine.
  /**
   * @param {{ focusedTab: FocusedTab, address: string, links: AgentLinks, transcript: AgentTranscript, summaryKey: string, isRemote: boolean }} params
   */
  header({ focusedTab, address, links, transcript, summaryKey, isRemote }) {
    const t = theme();
    const headline = this.isHeadlineOn ? state.headlines[summaryKey] ?? null : null;
    const lines = headline ?? getHeadlineFallback(this.headlineInput({ focusedTab, links, transcript }));
    const isRunning = state.headlineRunning === summaryKey;
    // Only the first headline is shown loading; a refresh swaps the lines quietly.
    const isFirstRun = isRunning && !headline;
    const canMove = state.isReducedMotion === false;
    const statusLine = h_flex().id("context-status").gap(8).items_center().min_w(0)
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(focusedTab.tabName))
      .when(Boolean(focusedTab.branch), (el) => el.child(h_flex().id("context-branch").flex_none().max_w(BRANCH_MAX_WIDTH).gap(4).items_center()
        .text_color(t.dim).tooltip(focusedTab.branch ?? "")
        .child(svg(icon("branch")).size(11).flex_none())
        .child(div().min_w(0).truncate().font_family(MONO_FONT).text_size(11).child(focusedTab.branch ?? ""))));
    return v_flex().id("context-header").flex_none().px(GUTTER).pt(12).pb(12).gap(6).border_b(1).border_color(t.border)
      .child(statusLine)
      .when(isFirstRun, (el) => el.child(this.headlineLoading({ canMove })))
      .when(!isFirstRun && lines !== null, (el) => el.child(div().id("context-headline")
        .text_size(14.5).line_height(1.4).font_medium().text_color(t.foreground).child(lines?.goal ?? "")))
      .when(isRemote, (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(`On ${getMachine(address)}`)));
  }

  // The first headline loading: a bar where the goal will be, an accent glint sweeping it. With Reduce
  // Motion on, the bar stands still.
  /** @param {{ canMove: boolean }} params */
  headlineLoading({ canMove }) {
    const t = theme();
    return v_flex().id("context-headline-loading").gap(8).py(4)
      .children(HEADLINE_BARS.map((bar, i) => div().id(`context-headline-bar-${i}`).relative().overflow_hidden().h(HEADLINE_BAR_HEIGHT).w(bar.width).rounded(4).bg(t.raised)
        .when(canMove, (el) => el.child(div().absolute().top(0).h_full().w(GLINT_WIDTH).rounded(4).bg(t.accent).opacity(GLINT_OPACITY)
          .loop("left", { ...GLINT_SWEEP, period: bar.period, easing: "ease-in-out" })))));
  }

  // Prompts: every prompt you wrote in this session, newest first, folded by default. A row (click or
  // Enter) scrolls the agent's chat to that prompt; the last row shows the older ones.
  /** @param {{ agent: AgentInfo | null, transcript: AgentTranscript }} params @returns {{ head: any, rows: OverviewRow[] }} */
  promptsSection({ agent, transcript }) {
    const { prompts, promptTimes } = transcript;
    // Yours only: notes from other agents (hc) and Claude Code's own messages are left out.
    const newestFirst = prompts.map((_, i) => prompts.length - 1 - i).filter((i) => toTypedPrompt(prompts[i]) !== null);
    if (newestFirst.length === 0) return { head: null, rows: [] };
    const head = this.sectionHead({
      id: "context-prompts", iconName: "prompt", title: "Prompts", count: newestFirst.length, isFolded: !state.isPromptsOpen,
      onToggle: () => { state.isPromptsOpen = !state.isPromptsOpen; },
    });
    if (!state.isPromptsOpen) return { head, rows: [] };
    const now = Date.now();
    const shown = state.isShowingAllPrompts ? newestFirst : newestFirst.slice(0, PROMPTS_SHOWN);
    const rows = shown.map((index) => this.promptRow({ agent, prompts, index, at: promptTimes[index] ?? null, now }));
    const hidden = newestFirst.length - shown.length;
    return { head, rows: hidden > 0 ? [...rows, this.showAllPrompts(hidden)] : rows };
  }

  // Steps: your last prompt, then what the agent did since, in order, on a line, each with its mark and
  // time: ✓ done, a spinner on the newest while it works, a pulsing alert while it needs you. Older steps
  // fold behind "Show n earlier", like Prompts. Without a prompt, one quiet line. With Reduce Motion on,
  // nothing moves.
  /** @param {{ agent: AgentInfo, transcript: AgentTranscript }} params @returns {any[]} */
  stepsSection({ agent, transcript }) {
    const t = themeColors();
    const { work } = transcript;
    const isShowingAll = state.allStepsPromptAt !== null && state.allStepsPromptAt === work.promptAt;
    const { prompt, steps, hidden } = toSteps({ work, agentStatus: agent.status, isShowingAll });
    const head = this.sectionHead({
      id: "context-steps", iconName: "checkbox-checked", title: STEPS_TITLE, count: steps.length + hidden > 0 ? steps.length + hidden : "",
      isFolded: state.isStepsFolded, onToggle: () => { state.isStepsFolded = !state.isStepsFolded; },
    });
    if (state.isStepsFolded) return [head];
    if (!prompt) {
      return [head, div().id("context-steps-empty").flex_none().px(GUTTER).py(2).text_size(12.5).text_color(t.dim).child("Nothing running")];
    }
    const canMove = state.isReducedMotion === false;
    const now = Date.now();
    const rows = [
      this.stepPromptRow(prompt),
      ...(hidden > 0 ? [this.showEarlierSteps({ hidden, promptAt: work.promptAt })] : []),
      ...steps.map((step, index) => this.stepRow({ step, index, now, canMove })),
    ];
    const list = v_flex().id("context-steps-list").relative().flex_none().mx(GUTTER).pl(STEP_INDENT)
      .when(rows.length > 1, (el) => el.child(div().absolute().left(STEP_LINE.left).top(STEP_LINE.inset).bottom(STEP_LINE.inset).w(STEP_LINE.width).bg(t.border)))
      .children(rows);
    return [head, list];
  }

  // The list's first row: the prompt the steps answer, quiet, with the Prompts section's mark.
  /** @param {string} prompt */
  stepPromptRow(prompt) {
    const t = themeColors();
    return h_flex().id("context-step-prompt").relative().flex_none().py(3).items_start().tooltip(prompt)
      .child(div().absolute().left(-STEP_INDENT).top(4).size(STEP_MARK).flex().items_center().justify_center().rounded(STEP_MARK)
        .bg(t.background).border(1.5).border_color(t.border)
        .child(svg(icon("prompt")).size(8).text_color(t.muted)))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).line_height(1.4).text_color(t.muted).child(prompt));
  }

  // The older steps, folded: a click shows them all until the next prompt.
  /** @param {{ hidden: number, promptAt: number | null }} params */
  showEarlierSteps({ hidden, promptAt }) {
    const t = themeColors();
    return div().id("context-steps-earlier").flex_none().py(3).text_size(12).text_color(t.muted).cursor_pointer()
      .hover((el) => el.text_color(t.foreground))
      .on_click((_e, cx) => { state.allStepsPromptAt = promptAt; cx.notify(); })
      .child(`Show ${hidden} earlier`);
  }

  /** @param {{ step: import("./state.js").Step, index: number, now: number, canMove: boolean }} params */
  stepRow({ step, index, now, canMove }) {
    const t = themeColors();
    const elapsed = getStepElapsedMs({ step, now });
    const isCurrent = step.status === "doing" || step.status === "blocked";
    const titleColor = isCurrent ? t.foreground : t.muted;
    return h_flex().id(`context-step-${index}`).relative().flex_none().py(3).gap(8).items_start()
      .child(div().absolute().left(-STEP_INDENT).top(4).child(this.stepMark({ status: step.status, canMove })))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(12.5).line_height(1.4).text_color(titleColor).when(isCurrent, (el) => el.font_medium())
          .child(step.count > 1 ? `${step.title} ×${step.count}` : step.title))
        .when(Boolean(step.why), (el) => el.child(div().text_size(11.5).line_height(1.4).text_color(palette(t).warning).child(step.why))))
      .when(elapsed !== null, (el) => el.child(div().flex_none().pt(1).font_family(MONO_FONT).text_size(11)
        .text_color(step.status === "doing" ? t.accent : t.dim).child(formatStepTime(elapsed ?? 0))));
  }

  // A step's mark, on the panel's background so it covers the line.
  /** @param {{ status: import("./state.js").StepStatus, canMove: boolean }} params */
  stepMark({ status, canMove }) {
    const t = themeColors();
    const box = div().size(STEP_MARK).flex().items_center().justify_center().rounded(STEP_MARK).bg(t.background);
    switch (status) {
      case "todo": return box.border(1.5).border_color(t.dim).tooltip("To do");
      case "doing": {
        const spinner = svg(SPINNER_ICON).size(STEP_MARK).text_color(t.accent);
        return box.tooltip("Running").child(canMove ? spinner.spin(SPINNER_PERIOD_MS) : spinner);
      }
      // A soft tint of the success color behind the check: a node on the line, quieter than a solid disc.
      case "done": return box.relative().tooltip("Done")
        .child(div().absolute().top(0).left(0).size(STEP_MARK).rounded(STEP_MARK).bg(palette(t).success).opacity(DONE_TINT))
        .child(svg(icon("check")).size(9).text_color(palette(t).success));
      case "blocked": {
        const mark = box.border(1.5).border_color(palette(t).warning).tooltip("Needs you").child(svg(icon("alert")).size(10).text_color(palette(t).warning));
        return canMove ? mark.loop("opacity", BLOCKED_PULSE) : mark;
      }
      default: {
        /** @type {never} */
        const unknownStatus = status;
        return unknownStatus;
      }
    }
  }

  // A list row of the Prompts section: selected like the other rows, run by Enter or a click.
  /** @param {{ id: string, element: (isSelected: boolean) => any, run: (cx: import("gpui-kit").Context) => void }} params @returns {OverviewRow} */
  promptListRow({ id, element, run }) {
    const isSelected = this.hub.selected.context === id;
    return { id, url: "", element: element(isSelected), primary: run, actions: [], openDetails: () => {}, start: () => {} };
  }

  /** @param {{ agent: AgentInfo | null, prompts: string[], index: number, at: string | null, now: number }} params */
  promptRow({ agent, prompts, index, at, now }) {
    const t = theme();
    const id = `context-prompt-${index}`;
    const prompt = toTypedPrompt(prompts[index] ?? "") ?? "";
    const firstLine = prompt.split("\n").find((line) => line.trim()) ?? prompt;
    const age = at && Number.isFinite(Date.parse(at)) ? formatElapsed(now - Date.parse(at)) : "";
    const tip = prompt.length > MAX_PROMPT_TIP ? `${prompt.slice(0, MAX_PROMPT_TIP)}…` : prompt;
    /** @param {import("gpui-kit").Context} cx */
    const run = (cx) => this.handleOpenPrompt({ cx, agent, prompts, index });
    return this.promptListRow({
      id, run,
      element: (isSelected) => h_flex().id(id).flex_none().mx(GUTTER - 4).px(4).py(5).gap(10).items_baseline().rounded(4).cursor_pointer()
        .when(isSelected, (el) => el.bg(t.selected))
        .hover((el) => el.bg(isSelected ? t.selected : t.hover))
        .tooltip(`${tip}\n\n${agent ? "Click or Enter: scroll the agent to it" : "Click or Enter: copy it"}`)
        .on_click((_e, cx) => { this.hub.selected.context = id; run(cx); cx.notify(); })
        .child(div().flex_none().w(28).text_right().font_family(MONO_FONT).text_size(11).text_color(t.dim).child(age))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(firstLine)),
    });
  }

  /** @param {number} hidden */
  showAllPrompts(hidden) {
    const t = theme();
    const id = "context-prompts-all";
    /** @param {import("gpui-kit").Context} cx */
    const run = (cx) => { state.isShowingAllPrompts = true; cx.notify(); };
    return this.promptListRow({
      id, run,
      element: (isSelected) => div().id(id).flex_none().mx(GUTTER - 4).pl(42).py(4).rounded(4).text_size(12).text_color(isSelected ? t.foreground : t.muted).cursor_pointer()
        .when(isSelected, (el) => el.bg(t.selected))
        .hover((el) => el.text_color(t.foreground))
        .on_click((_e, cx) => { this.hub.selected.context = id; run(cx); })
        .child(`Show ${hidden} older`),
    });
  }

  // The ticket: the Linear tab's row once known (loaded here, else from the Linear list, whichever is
  // newer), its actions run in the agent. Without an agent, or before it is known, a link row that opens it.
  /** @param {{ ticket: import("./state.js").TicketRef, runIn: AgentInfo | null }} params @returns {OverviewRow} */
  ticketRow({ ticket, runIn }) {
    const details = state.tickets[ticket.id];
    const issue = this.freshIssue(ticket.id);
    if (issue && runIn) return this.hub.issueEntry({ issue, showAssignee: true, isOverview: true, runIn, rowId: toRowId(ticket.id) });
    if (issue) {
      return this.linkRow({
        kind: "ticket", id: ticket.id, url: issue.url, title: issue.title, ref: issue.identifier, facts: [issue.state], runIn,
        holder: { tone: "neutral", icon: "linear", tip: issue.state, family: "ticket" },
      });
    }
    const error = details?.status === "error" ? getLoadErrorText({ kind: "ticket", error: details }) : null;
    return this.linkRow({
      kind: "ticket", id: ticket.id, url: ticket.url, title: ticket.id, ref: ticket.id, runIn, isLoading: error === null,
      facts: [error ?? LOADING], holder: { tone: "neutral", icon: "linear", tip: "Ticket", family: "ticket" },
    });
  }

  // A PR: the GitHub tab's row while it is open (loaded here, else from a GitHub list, whichever is
  // newer), its actions run in the agent. Else a link row that opens it: with no agent, or saying it
  // was merged or closed, or why it did not load.
  /** @param {{ link: import("./state.js").PullRequestLink, runIn: AgentInfo | null }} params @returns {OverviewRow} */
  pullRequestRow({ link, runIn }) {
    const details = state.pullRequests[link.url];
    const { pr, state: prState } = this.freshPullRequest(link.url);
    const ended = prState === "merged" || prState === "closed" ? prState : null;
    const group = pr && !ended ? this.hub.pullRequestGroupOf(pr) : null;
    if (pr && group && runIn) return this.hub.pullRequestEntry({ pr, group, isOverview: true, runIn, rowId: toRowId(link.url) });
    const fact = ended ?? group?.label ?? (details?.status === "error" ? getLoadErrorText({ kind: "pr", error: details }) : LOADING);
    /** @returns {Holder} */
    const getHolder = () => {
      if (ended) return ENDED_PULL_REQUEST[ended];
      return group ? { tone: group.tone, icon: "github", tip: group.label, family: "pr-open" } : { tone: "neutral", icon: "github", tip: "Pull request", family: "pr-open" };
    };
    return this.linkRow({
      kind: "pr", id: link.url, url: link.url, title: pr?.title ?? `${link.repo} #${link.number}`, ref: `#${link.number}`, facts: [fact], runIn, holder: getHolder(),
    });
  }

  // A link with no case here (a Slack thread, a doc, a merged or closed PR, one that did not load, or a
  // PR or ticket in a tab without an agent): a strip
  // in the rows' look. Its button catches up in the agent (a Slack thread) or opens the page in its
  // app; ▾ opens it or copies the link. It has no details. With no url yet (a bare ticket ID that
  // loads or did not load) its button waits, dimmed, and it has no ▾.
  /**
   * @param {{ kind: LinkKind, id: string, url: string | null, title: string, ref: string, facts: string[], holder: Holder,
   *   runIn: AgentInfo | null, isLoading?: boolean }} params
   * @returns {OverviewRow}
   */
  linkRow({ kind, id, url, title, ref, facts, holder, runIn, isLoading = false }) {
    const { main, sections } = getLinkRowActions({ kind, hasAgent: Boolean(runIn) });
    const rowId = toRowId(id);
    /** @param {{ action: LinkRowAction, cx: import("gpui-kit").Context }} params */
    const runAction = ({ action, cx }) => {
      if (!url) return;
      switch (action) {
        case "catchUp":
          if (runIn) this.hub.sendToAgent({ agent: runIn, text: toCatchUpPrompt(url), what: "catch up", cx });
          return;
        case "open":
          this.handleOpen({ cx, url });
          return;
        case "copy":
          cx.write_to_clipboard(url);
          notify({ title: "Copied the link", body: url, level: "info" });
          return;
        default: {
          /** @type {never} */
          const unknownAction = action;
          return unknownAction;
        }
      }
    };
    /** @param {import("gpui-kit").Context} cx */
    const run = (cx) => runAction({ action: main.id, cx });
    const isWaiting = url === null;
    const waitTip = isLoading ? "Loading…" : facts.join(" · ");
    const primary = {
      ...main, kind: /** @type {const} */ ("link"), isLoading: isWaiting && isLoading, isDisabled: isWaiting,
      tip: isWaiting ? waitTip : main.tip, status: NO_STATUS, url, skill: NO_SKILL, run,
    };
    // No skills: the menu is only its own actions (main.js skillRows), run by the panel on this row.
    /** @type {string[]} */
    const skills = [];
    const menu = isWaiting ? null : { skills, sections, tab: "context", listTab: "context", rowId };
    const element = this.hub.strip({
      id: rowId, holder, title, primary, menu, openDetails: () => {},
      meta: this.hub.metaLine({ id: rowId, refs: [{ text: ref, url, tip: url ? `${holder.tip} · Open` : holder.tip, onOpen: (cx) => { if (url) this.handleOpen({ cx, url }); } }], facts }),
    });
    return { id: rowId, url: url ?? "", element, primary: run, actions: [], openDetails: () => {}, start: () => {}, runAction };
  }

  // ✦ in accent; while a summary or headline runs, its glyphs cycle with a pulse.
  /** @param {{ isRunning: boolean, size?: number }} params */
  sparkle({ isRunning, size = 13 }) {
    const t = theme();
    const glyph = div().flex_none().text_size(size).text_color(t.accent).child(SPARKLE);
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
    const section = v_flex().id("context-summary").flex_none().px(GUTTER).pt(14).pb(6).gap(8).child(header);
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
      .child(h_flex().gap(6).items_center()
        .child(this.gatherButton({ label: "Again", isDisabled, onGather }))
        .child(this.copySummaryButton({ key, gather })));
  }

  // An icon button that copies the summary's text; a check stands in for COPIED_MS after a copy.
  /** @param {{ key: string, gather: Gather }} params */
  copySummaryButton({ key, gather }) {
    const t = theme();
    const isCopied = state.copiedSummary === key;
    return div().id("context-summary-copy").flex_none().size(26).flex().items_center().justify_center().rounded(6).cursor_pointer()
      .border(1).border_color(t.input).bg(t.raised).text_color(isCopied ? palette(t).success : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(isCopied ? "Summary copied" : "Copy summary").tooltip(isCopied ? "Copied" : "Copy summary")
      .on_click((_e, cx) => this.handleCopySummary({ cx, key, gather }))
      .child(svg(icon(isCopied ? "check" : "copy")).size(13));
  }

  /** @param {{ cx: import("gpui-kit").Context, key: string, gather: Gather }} params */
  handleCopySummary({ cx, key, gather }) {
    cx.stop_propagation();
    cx.write_to_clipboard(toSummaryText(gather));
    state.copiedSummary = key;
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(COPIED_MS);
      if (state.copiedSummary === key) state.copiedSummary = null;
      cx.notify();
    });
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

  // A section's head: its icon, name and count over its rows; a click folds them.
  /** @param {{ id: string, iconName: string, family?: import("../crew.js").FamilyKind, title: string, count: number | string, isFolded: boolean, onToggle: () => void }} params */
  sectionHead({ id, iconName, family, title, count, isFolded, onToggle }) {
    const t = theme();
    return h_flex().id(id).flex_none().px(GUTTER).pt(14).pb(6).gap(6).items_center().text_size(11).font_semibold().text_color(t.muted)
      .cursor_pointer().hover((el) => el.text_color(t.foreground))
      .on_click((_e, cx) => { onToggle(); cx.notify(); })
      .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(10))
      .child(family && isOmniaIconsShown() ? familyIcon(t, { kind: family, tier: "header" }) : svg(icon(iconName)).size(12))
      .child(title.toUpperCase())
      .child(div().font_family(MONO_FONT).font_normal().text_color(t.dim).child(String(count)));
  }

  // The whole tab when there is nothing to follow: one quiet line.
  /** @param {string} text */
  empty(text) {
    const t = theme();
    return v_flex().id("context-empty").flex_1().min_h(0).px(GUTTER).items_center().justify_center()
      .child(div().text_size(12.5).text_color(t.dim).text_center().child(text));
  }
}
