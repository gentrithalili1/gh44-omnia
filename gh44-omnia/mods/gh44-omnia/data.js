// The panel's data loaders and settings writes: the real ones, or demo.js's made-up data while demo mode is on
// (`herdr-app do gh44-omnia.demo-on`, then ./reload.sh; `gh44-omnia.demo-off` to leave). For README screenshots.
import { shared, exec } from "herdr";
import * as github from "./github.js";
import * as linear from "./linear.js";
import * as oncall from "./oncall/client.js";
import * as actions from "./actions.js";
import * as context from "./context/client.js";
import { demo, demoSettings, demoContext, findDemoAgent, toDemoOncallConfig } from "./demo.js";

export const DEMO_STORE = "hub.demo";
export const isDemo = () => shared(DEMO_STORE) === true;

// The demo stand-in takes the same arguments; its result is made up, so it is not held to the real type.
/**
 * @template {(...args: any[]) => any} F
 * @param {F} real @param {(...args: Parameters<F>) => any} fake
 * @returns {(...args: Parameters<F>) => ReturnType<F>}
 */
const pick = (real, fake) => (...args) => (isDemo() ? fake(...args) : real(...args));

export const loadRepoId = pick(github.loadRepoId, demo.loadRepoId);
export const loadRepoName = pick(github.loadRepoName, demo.loadRepoName);
export const loadRepoLabels = pick(github.loadRepoLabels, demo.loadRepoLabels);
export const loadRepoUsers = pick(github.loadRepoUsers, demo.loadRepoUsers);
export const loadOrgTeams = pick(github.loadOrgTeams, demo.loadOrgTeams);
export const loadGithubLogin = pick(github.loadGithubLogin, demo.loadGithubLogin);
export const loadWorktrees = pick(github.loadWorktrees, demo.loadWorktrees);
export const loadMergedWorktrees = pick(github.loadMergedWorktrees, demo.loadMergedWorktrees);
export const loadPullRequests = pick(github.loadPullRequests, demo.loadPullRequests);
export const loadIssues = pick(linear.loadIssues, demo.loadIssues);
export const loadLinearMeta = pick(linear.loadLinearMeta, demo.loadLinearMeta);
export const loadDecisions = pick(oncall.loadDecisions, demo.loadDecisions);
export const loadServiceStatus = pick(oncall.loadServiceStatus, demo.loadServiceStatus);
export const hasTrackerToken = pick(oncall.hasTrackerToken, demo.hasTrackerToken);
export const loadOncallConfig = pick(oncall.loadOncallConfig, async () => toDemoOncallConfig(await oncall.loadOncallConfig()));
export const findAgentFor = pick(actions.findAgentFor, findDemoAgent);
export const readFocusedTab = pick(context.readFocusedTab, () => demoContext.toFocusedTab(context.readFocusedTab()));
export const readLinkLabels = pick(context.readLinkLabels, demoContext.readLinkLabels);
export const readStepsLabel = pick(context.readStepsLabel, demoContext.readStepsLabel);
export const loadTranscript = pick(context.loadTranscript, demoContext.loadTranscript);
export const forgetTranscript = pick(context.forgetTranscript, () => {});
export const loadLinkedTicket = pick(linear.loadIssue, demoContext.loadLinkedTicket);
export const loadLinkedPullRequest = pick(github.loadPullRequest, demoContext.loadLinkedPullRequest);
export const loadSlackCache = pick(context.loadSlackCache, demoContext.loadSlackCache);
// Demo mode saves nothing.
export const saveSlackRead = pick(context.saveSlackRead, async ({ cache, url, entry }) => ({ ...cache, [url]: entry }));
export const readSlackThread = pick(context.readSlackThread, demoContext.readSlackThread);
export const loadGather = pick(context.loadGather, demoContext.loadGather);
// The demo summary takes a few seconds, so the running state shows.
const DEMO_GATHER_SECONDS = "3";
export const runGather = pick(context.runGather, async () => {
  await exec("sleep", [DEMO_GATHER_SECONDS]);
  return demoContext.gather();
});
export const readReducedMotion = context.readReducedMotion;
// Demo mode: no saved headline, then a made-up one after a few seconds, so the first-run animation shows.
export const loadHeadline = pick(context.loadHeadline, demoContext.loadHeadline);
const DEMO_HEADLINE_SECONDS = "4";
export const runHeadline = pick(context.runHeadline, async (/** @type {{ key: string, inputHash: string }} */ { key, inputHash }) => {
  await exec("sleep", [DEMO_HEADLINE_SECONDS]);
  return demoContext.headline({ key, inputHash });
});
// Demo mode: a made-up day of headline runs.
export const loadHeadlineUsageToday = pick(context.loadHeadlineUsageToday, async () => ({ runs: 7, costUsd: 0.0089 }));
// Demo prompts are not in the terminal: the Overview copies the prompt instead.
export const scrollToPrompt = pick(context.scrollToPrompt, () => ({ status: /** @type {const} */ ("error"), reason: /** @type {const} */ ("notFound") }));
// Demo links are made up: nothing opens.
export const openLink = pick(context.openLink, async () => true);
// Demo mode copies only: nothing is pasted into a real terminal.
export const pasteIntoAgent = pick(context.pasteIntoAgent, () => false);
// Demo mode types nothing into a real agent.
export const runInAgent = pick(context.runInAgent, async () => ({ status: /** @type {const} */ ("success") }));

// Settings: in demo mode they read made-up accounts, and every write is refused, so the real
// keys and On-call config stay as they are.
export const loadLinearViewer = pick(linear.loadLinearViewer, demoSettings.loadLinearViewer);
export const saveLinearKey = pick(linear.saveLinearKey, demoSettings.refused);
export const removeLinearKey = pick(linear.removeLinearKey, demoSettings.refused);
export const loadTrackerAccount = pick(oncall.loadTrackerAccount, demoSettings.loadTrackerAccount);
export const loadTrackerProjects = pick(oncall.loadTrackerProjects, demoSettings.loadTrackerProjects);
export const saveOncallConfig = pick(oncall.saveOncallConfig, demoSettings.refused);
export const saveTrackerToken = pick(oncall.saveTrackerToken, demoSettings.refused);
export const removeTrackerToken = pick(oncall.removeTrackerToken, demoSettings.refused);
export const startOncall = pick(oncall.startOncall, demoSettings.refused);
export const stopOncall = pick(oncall.stopOncall, demoSettings.refused);
export const loadPreview = pick(oncall.loadPreview, demoSettings.refused);
export const testDomain = pick(oncall.testDomain, demoSettings.refused);
export const scanRepo = pick(oncall.scanRepo, demoSettings.refused);
