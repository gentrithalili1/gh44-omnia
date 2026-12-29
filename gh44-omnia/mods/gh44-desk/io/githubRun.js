// Starting an agent on a PR from the GitHub panel tab: Claude with `/<skill> <PR url>` in the
// background, in the PR's worktree, which is opened or made when there is none. Only a review of someone
// else's PR runs in the repo's main checkout, as it just reads (io/githubWorktree.js). The
// agent gets the link.pr label (model/githubList.js PR_LABEL), which puts its PR under Agents on it, and
// a Desk tab that does not take the stage. Demo mode adds an agent to the demo world only. Thin.
import { run, agents, panes, spaces, terminals } from "herdr";
import { getPullRequestRepo } from "../lib/omnia/github.js";
import { toMessage } from "../lib/omnia/guards.js";
import { PR_LABEL } from "../model/githubList.js";
import { getChoiceLabel } from "../model/githubTypes.js";
import { findRepo, getReviewProblemText, getStartedText } from "../model/githubRepos.js";
import { NAME_LABEL, getDemoStartTerminal, getStartNonce } from "../model/newWork.js";
import { getMember } from "../model/world.js";
import { openTeam } from "../model/tabs.js";
import { keepShared } from "./buildShared.js";
import { askGithubWork, bumpGithub } from "./githubLoad.js";
import { preparePrFolder, prepareReviewFolder } from "./githubWorktree.js";
import { setLabels } from "./hc.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { showToast } from "./toasts.js";

/** @typedef {import("../model/githubTypes.js").GithubPr} GithubPr */

// Its tab, then its first report. A first Claude in a folder may take long to report.
const TAB_EVERY_MS = 100;
const TAB_MS = 30_000;
const FIND_EVERY_MS = 400;
const FIND_MS = 120_000;
const BEAT_MS = 1_000;
const BEAT_LOST_MS = 10_000;
// All of a start, git's work for a large repo included.
const START_MS = 900_000;
// Omnia's own label on every Claude (bin/omnia-rules), set before Claude can: Desk lists the tab as an agent at once.
const AGENT_LABELS = { "revive.agent": "claude" };
// As io/newWork.js numbers the agents it adds to the demo world.
const DEMO_ADDRESS_PREFIX = "t9";

// PRs whose agent is on its way, by url: a second click starts nothing. A click only puts the start here;
// the tab row takes it (askGithubWork) and says it still runs every BEAT_MS, so one that nobody took, or
// that ended with its view, soon counts no more. agent: from when its tab is open until Claude reports.
/** @typedef {{ request: PrStart, isTaken: boolean, at: number, beatAt: number, step: import("../model/githubRepos.js").StartStep, agent: import("../model/githubList.js").GithubAgent | null }} Start */
const { starts } = keepShared("githubRun2", () => ({ starts: /** @type {Map<string, Start>} */ (new Map()) }));
/** @param {string} url @returns {Start | null} */
export const getStart = (url) => {
  const start = starts.get(url);
  return start && Date.now() - start.beatAt < BEAT_LOST_MS ? start : null;
};
/** @param {string} url */
export const isStarting = (url) => getStart(url) !== null;

// A Desk tab for the new agent beside the shown one.
/** @param {string} id */
const addBackgroundTab = (id) => {
  const active = readStore("active");
  writeStore({ name: "tabs", value: openTeam({ tabs: readStore("tabs"), active, root: id }).tabs });
};

// The open terminal of a tab by its name, with its space: a new tab, or one a start that was cut off left
// without the PR's label.
/** @param {{ name: string, isOurs: (tab: string, terminal: { address: string, cwd: string | null }) => boolean }} params */
const findTab = ({ name, isOurs }) => {
  const shown = /** @type {any[]} */ (panes() ?? []);
  for (const space of /** @type {any[]} */ (spaces() ?? [])) {
    for (const tab of (space.tabs ?? []).filter((/** @type {any} */ t) => t.name === name)) {
      const pane = shown.find((p) => p.tab === tab.id && p.terminal);
      if (pane && isOurs(tab.id, { address: pane.terminal, cwd: pane.cwd ?? null })) return { address: String(pane.terminal), space: String(space.id) };
    }
  }
  return null;
};

// An agent runs there, not the shell one left when it ended, and no PR is on it.
/** @param {string} address */
const isUnlinkedAgent = (address) => {
  const terminal = /** @type {any[]} */ (terminals() ?? []).find((t) => t.address === address);
  return Boolean(terminal?.program?.agent) && !terminal.labels?.[PR_LABEL];
};

/** @typedef {{ pr: GithubPr, skill: string, isReview: boolean, name: string, repos: import("../model/githubRepos.js").GithubRepo[], activeSpace: string | null }} PrStart */

/** @param {{ pr: GithubPr, skill: string, place: import("./githubWorktree.js").PrFolder }} params */
const sayStarted = ({ pr, skill, place }) => showToast({ text: getStartedText({ ...place, skill, number: pr.number, branch: pr.branch }) });

// Opens the tab and gives its terminal.
/** @param {PrStart & { cx: any, place: import("./githubWorktree.js").PrFolder }} params */
const openTab = async ({ pr, skill, name, place, cx }) => {
  const { space, folder, machine, undo } = place;
  const known = new Set(/** @type {any[]} */ (spaces() ?? []).flatMap((s) => (s.tabs ?? []).map((/** @type {any} */ t) => t.id)));
  const start = { folder, argv: ["claude"], task: `/${skill} ${pr.url}`, focus: false };
  try {
    if (space) run("tab.new", { ...start, space, name });
    else run("space.new", { ...start, tab: name, ...(machine ? { machine } : {}) });
  } catch (error) {
    await undo();
    throw error;
  }
  sayStarted({ pr, skill, place });
  for (const until = Date.now() + TAB_MS; Date.now() < until;) {
    const tab = findTab({ name, isOurs: (id) => !known.has(id) });
    if (tab) return tab;
    await cx.sleep(TAB_EVERY_MS);
  }
  throw new Error("its tab did not open");
};

/** @param {PrStart & { cx: any, start: Start }} params */
const startLive = async (params) => {
  const { pr, skill, isReview, name, repos, start, cx } = params;
  const repo = findRepo({ repos, repo: getPullRequestRepo(pr.url) });
  if (!repo) throw new Error(`open a space in ${getPullRequestRepo(pr.url) ?? "its repo"} first`);
  /** @param {import("../model/githubRepos.js").StartStep} step */
  const onStep = (step) => {
    start.step = step;
    bumpGithub();
  };
  const place = await (isReview ? prepareReviewFolder({ pr, skill, repo, cx }) : preparePrFolder({ pr, repo, cx, onStep }));
  // It took too long and was given up, or another one runs: this one opens nothing.
  if (starts.get(pr.url) !== start) {
    await place.undo();
    return;
  }
  onStep("starting");
  // Desk may have reloaded between a tab and its label: that tab is this start's.
  const left = findTab({ name, isOurs: (_id, t) => t.cwd === place.folder && isUnlinkedAgent(t.address) });
  if (left) sayStarted({ pr, skill, place });
  const { address, space } = left ?? await openTab({ ...params, place });
  if (place.update) updateBehind({ pr, update: place.update, cx });

  const labels = { ...AGENT_LABELS, [PR_LABEL]: pr.url, [NAME_LABEL]: name };
  await setLabels({ terminal: address, labels });
  for (const until = Date.now() + TAB_MS; Date.now() < until && !getMember({ world: readWorld(), id: address });) await cx.sleep(TAB_EVERY_MS);
  start.agent = { id: address, name, state: "working", since: Date.now(), space };
  addBackgroundTab(address);
  bumpGithub();
  for (const until = Date.now() + FIND_MS; Date.now() < until;) {
    // It reports by itself now, or its tab was closed.
    if (/** @type {any[]} */ (agents() ?? []).some((a) => a.address === address) || !/** @type {any[]} */ (panes() ?? []).some((p) => p.terminal === address)) return;
    await cx.sleep(FIND_EVERY_MS);
  }
  throw new Error("Claude did not report. Look at its tab");
};

// The latest code, behind the running review: what went wrong is only said.
/** @param {{ pr: GithubPr, update: () => Promise<import("./githubWorktree.js").LatestProblems>, cx: any }} params */
const updateBehind = ({ pr, update, cx }) => cx.spawn(async () => {
  const text = getReviewProblemText({ number: pr.number, ...await update().catch((error) => ({ fetchProblem: toMessage(error), filesProblem: null })) });
  if (text) showToast({ text });
});

/** @param {PrStart} params */
const startDemo = ({ pr, skill, name, activeSpace }) => {
  const started = /** @type {any[]} */ (readStore("nwDemo") ?? []);
  const address = `${DEMO_ADDRESS_PREFIX}${started.length}`;
  const now = Date.now();
  const space = activeSpace ?? readWorld().spaces[0]?.id ?? "";
  const terminal = getDemoStartTerminal({
    address, nonce: getStartNonce({ now, salt: pr.number }), name, space, lead: null, now,
    plan: { kind: "tab", space, name, task: `/${skill} ${pr.url}`, labels: { [PR_LABEL]: pr.url, [NAME_LABEL]: name } },
  });
  writeStore({ name: "nwDemo", value: [...started, terminal] });
  if (getMember({ world: readWorld(), id: address })) addBackgroundTab(address);
  showToast({ text: `Demo: runs /${skill} on #${pr.number} in a background tab` });
};

// One start per PR at a time. Only asked for here: the dialog it may come from closes now.
/** @param {Omit<PrStart, "name">} params */
export const startPrAgent = (params) => {
  const { pr, skill, isReview } = params;
  if (isStarting(pr.url)) return;
  const request = { ...params, name: `#${pr.number} ${getChoiceLabel(skill)}` };
  if (isDemo()) {
    startDemo(request);
    return;
  }
  const now = Date.now();
  starts.set(pr.url, { request, isTaken: false, at: now, beatAt: now, step: isReview ? "starting" : "fetching", agent: null });
  bumpGithub();
  askGithubWork();
};

/** @param {{ request: PrStart, reason: string }} params */
const sayFailed = ({ request: { pr, skill }, reason }) => showToast({ text: `Could not run /${skill} on #${pr.number}: ${reason}` });

/** @param {string} url @param {Start} start */
const endStart = (url, start) => {
  if (starts.get(url) !== start) return;
  starts.delete(url);
  bumpGithub();
};

/** @param {{ url: string, start: Start, cx: any }} params */
const beat = async ({ url, start, cx }) => {
  while (starts.get(url) === start) {
    start.beatAt = Date.now();
    if (start.beatAt - start.at > START_MS) {
      endStart(url, start);
      if (!start.agent) sayFailed({ request: start.request, reason: "it took too long. Start it again" });
      return;
    }
    await cx.sleep(BEAT_MS);
  }
};

// The tab row's: runs each start asked for as its own task. A failure shows as a toast.
/** @param {{ cx: any }} params */
export const runQueuedPrStarts = ({ cx }) => {
  for (const [url, start] of [...starts]) {
    if (start.isTaken || !getStart(url)) continue;
    start.isTaken = true;
    cx.spawn((/** @type {any} */ cx) => beat({ url, start, cx }));
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        await startLive({ ...start.request, start, cx });
      } catch (error) {
        if (starts.get(url) === start) sayFailed({ request: start.request, reason: toMessage(error) });
      } finally {
        endStart(url, start);
      }
    });
  }
};

// Starts that ended with the view that ran them, or that nobody took: their rows can start again.
export const dropLostStarts = () => {
  for (const [url, start] of [...starts]) {
    if (getStart(url)) continue;
    endStart(url, start);
    if (!start.agent) sayFailed({ request: start.request, reason: "it was cut off. Start it again" });
  }
};
