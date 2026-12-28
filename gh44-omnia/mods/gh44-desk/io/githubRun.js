// Starting an agent on a PR from the GitHub panel tab: Claude with `/<skill> <PR url>` in the
// background, in the PR's worktree, which is opened or made when there is none. Only a review of someone
// else's PR runs in the repo's main checkout, as it just reads (io/githubWorktree.js). The
// agent gets the link.pr label (model/githubList.js PR_LABEL), which puts its PR under Agents on it, and
// a Desk tab that does not take the stage. Demo mode adds an agent to the demo world only. Thin.
import { run, agents, terminals } from "herdr";
import { getPullRequestRepo } from "../lib/omnia/github.js";
import { toMessage } from "../lib/omnia/guards.js";
import { PR_LABEL } from "../model/githubList.js";
import { getChoiceLabel } from "../model/githubTypes.js";
import { findRepo, getStartedText } from "../model/githubRepos.js";
import { NAME_LABEL, getDemoStartTerminal, getStartNonce } from "../model/newWork.js";
import { getMember } from "../model/world.js";
import { openTeam } from "../model/tabs.js";
import { bumpGithub, getGithubCx } from "./githubLoad.js";
import { preparePrFolder, prepareReviewFolder } from "./githubWorktree.js";
import { setLabels } from "./hc.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { showToast } from "./toasts.js";

/** @typedef {import("../model/githubTypes.js").GithubPr} GithubPr */

const FIND_EVERY_MS = 400;
// A first Claude in a folder may take long to report.
const FIND_MS = 120_000;
// As io/newWork.js numbers the agents it adds to the demo world.
const DEMO_ADDRESS_PREFIX = "t9";

// PRs whose agent is on its way, by url, with the context that runs the start: their button says so, and
// a second click starts nothing. A start ends with its copy, so one of an earlier owner counts no more.
/** @type {Map<string, any>} */
const starting = new Map();
/** @param {string} url */
export const isStarting = (url) => starting.has(url) && starting.get(url) === getGithubCx(starting.get(url));

// A Desk tab for the new agent beside the shown one.
/** @param {string} id */
const addBackgroundTab = (id) => {
  const active = readStore("active");
  writeStore({ name: "tabs", value: openTeam({ tabs: readStore("tabs"), active, root: id }).tabs });
};

/** @typedef {{ pr: GithubPr, skill: string, isReview: boolean, name: string, repos: import("../model/githubRepos.js").GithubRepo[], activeSpace: string | null, cx: any }} PrStart */

/** @param {PrStart} params */
const startLive = async ({ pr, skill, isReview, name, repos, cx }) => {
  const repo = findRepo({ repos, repo: getPullRequestRepo(pr.url) });
  if (!repo) throw new Error(`open a space in ${getPullRequestRepo(pr.url) ?? "its repo"} first`);
  const { space, folder, machine, kind, unpushed, fetchProblem, filesProblem, undo } = await (isReview ? prepareReviewFolder({ pr, repo, cx }) : preparePrFolder({ pr, repo, cx }));
  const known = new Set(/** @type {any[]} */ (terminals() ?? []).map((t) => t.address));
  const start = { folder, argv: ["claude"], task: `/${skill} ${pr.url}`, focus: false };
  try {
    if (space) run("tab.new", { ...start, space, name });
    else run("space.new", { ...start, tab: name, ...(machine ? { machine } : {}) });
  } catch (error) {
    await undo();
    throw error;
  }
  showToast({ text: getStartedText({ kind, skill, number: pr.number, branch: pr.branch, unpushed, fetchProblem, filesProblem }) });
  const until = Date.now() + FIND_MS;
  while (Date.now() < until) {
    await cx.sleep(FIND_EVERY_MS);
    // By its tab's name, so two starts at once do not take each other's agent; a new space's id is not known.
    const agent = /** @type {any[]} */ (agents() ?? []).find((a) => !known.has(a.address) && (!space || a.space === space) && a.tab_name === name);
    if (!agent) continue;
    await setLabels({ terminal: agent.address, labels: { [PR_LABEL]: pr.url, [NAME_LABEL]: name } });
    addBackgroundTab(agent.address);
    return;
  }
  throw new Error("Claude did not report. Look at its tab");
};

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

// One start per PR at a time; a failure shows as a toast.
/** @param {Omit<PrStart, "name">} params */
export const startPrAgent = (params) => {
  const { pr, skill, cx } = params;
  if (isStarting(pr.url)) return;
  const name = `#${pr.number} ${getChoiceLabel(skill)}`;
  if (isDemo()) {
    startDemo({ ...params, name });
    return;
  }
  // The owner's context: the details dialog that asked for the start closes now.
  const runner = getGithubCx(cx);
  starting.set(pr.url, runner);
  bumpGithub();
  runner.spawn(async (/** @type {any} */ cx) => {
    try {
      await startLive({ ...params, name, cx });
    } catch (error) {
      showToast({ text: `Could not run /${skill} on #${pr.number}: ${toMessage(error)}` });
    } finally {
      if (starting.get(pr.url) === runner) starting.delete(pr.url);
      bumpGithub();
    }
  });
};
