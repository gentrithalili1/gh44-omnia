#!/usr/bin/env node
// The Brain watcher: checks my open PRs and my review requests on GitHub with the user's gh login,
// and my open Linear issues with the panel's Linear key, turns what changed into alerts, and writes
// them to disk, where the Omnia panel's Home tab reads them. The model's skill per item (picks.json)
// goes to the GitHub and Linear rows. With a Slack token, or through Claude's Slack connector, it
// also reads my mentions, DMs and watched channels (slack.json), and keeps the facts they add about my work (knowledge.json). With a calendar
// address, it reads my calendar for today and tomorrow (calendar.json), and holds macOS
// notifications while I am in a meeting.
// It runs under herdr-core (`hc run --name gh44-brain`), so it keeps going while the Herdr window
// is closed, and stops when "Watch my work" is switched off.
//
//   main.mjs run --home <dir>                          check until stopped or switched off
//   main.mjs slack-auth --home <dir> --token-file <f>  who a Slack token is (the panel's check before saving it)
//   main.mjs slack-channels --home <dir>               the Slack channels I am in, for the channel picker
//   main.mjs calendar-check --home <dir> --url-file <f> the calendar behind an address: its name and event count
//
// <dir> is the Omnia mod's data folder. The panel asks for a check by dropping a file in
// <dir>/brain/requests.
import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { runClaude } from "../../ai/claude.mjs";
import {
  takeRequests, isHeartbeatFresh, showMacNotification, readJson, writeJson, sleep, toMessage,
} from "../../ai/service.mjs";
import { readBrainConfig, hasSlackChannelId } from "../config.js";
import { getGithubSituation } from "../../settings.js";
import {
  toSnapshot, diffSnapshots, keepOpen, readSnapshot, toWatchedPullRequest, toPullRequestShape, readAlerts, mergeAlerts, getCheckMinutes,
  parseGraphqlAnswer, foldAlerts,
} from "./watch.mjs";
import {
  toWatchedIssue, toIssueSnapshot, diffIssueSnapshots, readIssueSnapshot, toIssueAlertItems, keepUnseenIssues, getClosedIssueIds,
} from "./watch-linear.mjs";
import {
  buildVerdictPrompt, buildIssueVerdictPrompt, parseVerdict, ruleVerdict, pickWork, readSkillLists, verdictKey, getQuietItems, getPicks,
  MAX_CALLS_PER_CHECK,
} from "./verdict.mjs";
import { keepMessages, toWorkItems, advanceCursors, foldSlackItems, readSlackFile, toDisplayText } from "./watch-slack.mjs";
import { buildSlackPrompt, parseSlackVerdicts, ruleSlackVerdict, pickSlackWork, slackVerdictKey, getUnjudged, countUrgentSlackCalls } from "./slack-verdict.mjs";
import { readSlackToken, readSlack, readSlackState, lookUpPermalinks, getSlackAccount, listMemberChannels, createSlackClient } from "./slack.mjs";
import { readSlackViaClaude, isConnectorReadDue, EMPTY_SLACK_STATE } from "./slack-mcp.mjs";
import { addKnowledge, readKnowledgeFile, pruneKnowledge } from "../knowledge.js";
import { hash } from "./watch.mjs";
import { expandEvents, pruneEvents } from "./ics.mjs";
import {
  getCalendarWindow, toCalendarDay, isInMeeting, toFeedUrl, nextCalendarSource, shouldFetchCalendar, readCalendarFailure,
  toAlertNotification, toSlackNotification, getPendingNotifications, toReleasedNotification,
} from "./watch-calendar.mjs";
import { buildCalendarPrompt, parseCalendarVerdicts, applyCalendarVerdict, pickCalendarWork, calendarVerdictKey } from "./calendar-verdict.mjs";
import { readCalendarUrl, fetchCalendar, readCalendarSource, readFetchState } from "./calendar.mjs";

const MINUTE_MS = 60_000;
// While waiting for the next check, the requests folder is looked at this often.
const REQUEST_POLL_MS = 2_000;
const CHECK_NOW = "check-now";
// PRs per search: mine and my review requests.
const SEARCH_LIMIT = 30;
const GH_TIMEOUT_MS = 60_000;
const GH_MAX_BUFFER = 20 * 1024 * 1024;
const MINE_QUERY = "is:pr is:open author:@me archived:false";
const REVIEW_QUERY = "is:pr is:open review-requested:@me archived:false";
// A verdict is one short toolless answer: longer than this, it is stuck, and the rules decide.
const VERDICT_TIMEOUT_MS = MINUTE_MS;

// What the watcher reads of a PR: its states, reviews, comments and review threads.
const PULL_REQUEST_FIELDS = `
  id number title url headRefName isDraft updatedAt mergeable reviewDecision state
  repository { nameWithOwner }
  author { login }
  mergedBy { login }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
  reviews(last: 20) { nodes { author { login __typename } state submittedAt bodyText } }
  comments(last: 20) { nodes { author { login __typename } createdAt bodyText } }
  reviewThreads(last: 30) { nodes {
    isResolved
    first: comments(first: 1) { nodes { author { login __typename } createdAt } }
    recent: comments(last: 5) { nodes { author { login __typename } createdAt bodyText } }
  } }`;
const SEARCH_QUERY = `query($mine: String!, $review: String!, $first: Int!) {
  viewer { login }
  mine: search(query: $mine, type: ISSUE, first: $first) { nodes { ... on PullRequest { ${PULL_REQUEST_FIELDS} } } }
  review: search(query: $review, type: ISSUE, first: $first) { nodes { ... on PullRequest { ${PULL_REQUEST_FIELDS} } } }
}`;
const LINEAR_API_URL = "https://api.linear.app/graphql";
const LINEAR_TIMEOUT_MS = 30_000;
// My open issues, most recently updated first.
const LINEAR_LIMIT = 50;
const LINEAR_LABELS = 10;
const LINEAR_ATTACHMENTS = 10;
const LINEAR_COMMENTS = 10;
const LINEAR_HISTORY = 10;
// The panel's key file holds the header curl reads: "Authorization: <key>".
const AUTHORIZATION_HEADER = /^Authorization:\s*(\S+)/m;
const NO_FILE = "ENOENT";
// Connections with first and orderBy give the newest first, as the Linear tab's list relies on.
const ISSUES_QUERY = `query($first: Int!) {
  viewer { id assignedIssues(first: $first, orderBy: updatedAt, filter: { state: { type: { nin: ["completed", "canceled"] } } }) { nodes {
    id identifier number title url branchName description priority updatedAt
    state { name type }
    team { key }
    labels(first: ${LINEAR_LABELS}) { nodes { name } }
    attachments(first: ${LINEAR_ATTACHMENTS}) { nodes { url creator { isMe } metadata } }
    comments(first: ${LINEAR_COMMENTS}, orderBy: createdAt) { nodes { id body createdAt user { name isMe } } }
    history(first: ${LINEAR_HISTORY}, orderBy: createdAt) { nodes { createdAt actor { name isMe } toState { name } updatedDescription toAssignee { isMe } } }
  } } }
}`;
// Issues that left the fetched ones, by id: whether they are still mine and open.
const ISSUE_LOOKUP_QUERY = `query($ids: [ID!], $first: Int!) {
  issues(first: $first, filter: { id: { in: $ids } }) { nodes { id state { type } assignee { isMe } } }
}`;

// PRs that left the searches, by id, with who closed them.
const LOOKUP_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on PullRequest {
    ${PULL_REQUEST_FIELDS}
    timelineItems(itemTypes: [CLOSED_EVENT], last: 1) { nodes { ... on ClosedEvent { actor { login } } } }
  } }
}`;

const { positionals, values } = parseArgs({
  allowPositionals: true, options: { home: { type: "string" }, "token-file": { type: "string" }, "url-file": { type: "string" } },
});
const [command] = positionals;
if (!values.home) {
  print({ status: "error", reason: "failed", message: "--home is required" });
  process.exit(2);
}
const BRAIN = join(values.home, "brain");
const paths = {
  config: join(BRAIN, "config.json"),
  snapshot: join(BRAIN, "snapshot.json"),
  linearSnapshot: join(BRAIN, "linear-snapshot.json"),
  linearKey: join(values.home, "linear-key"),
  alerts: join(BRAIN, "alerts.json"),
  verdicts: join(BRAIN, "verdicts.json"),
  picks: join(BRAIN, "picks.json"),
  skills: join(BRAIN, "skills.json"),
  status: join(BRAIN, "status.json"),
  requests: join(BRAIN, "requests"),
  heartbeat: join(BRAIN, "heartbeat"),
  slackToken: join(values.home, "slack-token"),
  slackState: join(BRAIN, "slack-state.json"),
  slack: join(BRAIN, "slack.json"),
  slackVerdicts: join(BRAIN, "slack-verdicts.json"),
  knowledge: join(BRAIN, "knowledge.json"),
  calendarUrl: join(values.home, "calendar-url"),
  calendarSource: join(BRAIN, "calendar-source.json"),
  calendarState: join(BRAIN, "calendar-state.json"),
  calendar: join(BRAIN, "calendar.json"),
  calendarVerdicts: join(BRAIN, "calendar-verdicts.json"),
  heldMeeting: join(BRAIN, "held-meeting.json"),
};
// The machine's zone: today and tomorrow are its days. Read each check: the laptop may travel.
const getMachineZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** @typedef {import("../config.js").BrainConfig} BrainConfig */
/** @typedef {import("./watch.mjs").WatchedPullRequest} WatchedPullRequest */
/** @typedef {import("./watch.mjs").Alert} Alert */
/** @typedef {import("./verdict.mjs").Verdict} Verdict */
/** @typedef {import("./verdict.mjs").SkillList} SkillList */
/** @typedef {import("./verdict.mjs").SkillLists} SkillLists */
/** @typedef {import("./watch-linear.mjs").IssueSnapshot} IssueSnapshot */

/** @param {unknown} value */
function print(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

/** @param {string} line */
const log = (line) => process.stdout.write(`${new Date().toISOString()} ${line}\n`);

const readConfig = async () => readBrainConfig(await readJson(paths.config));

// gh's flags for GraphQL variables: -F for numbers, -f for strings, key[]= per value for a list.
/** @param {Record<string, string | number | string[]>} variables */
const toVariableArgs = (variables) => Object.entries(variables).flatMap(([key, value]) => {
  if (Array.isArray(value)) return value.flatMap((v) => ["-f", `${key}[]=${v}`]);
  return [typeof value === "number" ? "-F" : "-f", `${key}=${value}`];
});

// One GraphQL call through the user's gh login. gh exits non-zero when the answer has any errors
// (a SAML-protected org, a deleted PR); the data for the rest is used and the errors logged.
// Only an answer with no data is a failure.
/** @param {{ config: BrainConfig, query: string, variables?: Record<string, string | number | string[]> }} params @returns {Promise<Record<string, any>>} */
function runGraphql({ config, query, variables = {} }) {
  const args = ["api", "graphql", "-f", `query=${query}`, ...toVariableArgs(variables)];
  return new Promise((resolve, reject) => {
    execFile(config.ghPath ?? "gh", args, { timeout: GH_TIMEOUT_MS, maxBuffer: GH_MAX_BUFFER }, (error, stdout, stderr) => {
      const answer = parseGraphqlAnswer(String(stdout ?? ""));
      if (answer.status === "success") {
        for (const message of answer.errors) log(`GitHub: ${message}`);
        resolve(answer.data);
        return;
      }
      reject(new Error(error ? String(stderr || error.message).trim().split("\n")[0] : answer.message));
    });
  });
}

/** @param {{ nodes?: Record<string, any>[] } | undefined} search */
const toNodes = (search) => (search?.nodes ?? []).filter((n) => n && typeof n.id === "string");

// My open PRs and the ones asking for my review, across repos. A PR in both counts as mine.
/** @param {BrainConfig} config @returns {Promise<{ login: string, prs: WatchedPullRequest[] }>} */
async function fetchWatched(config) {
  const data = await runGraphql({ config, query: SEARCH_QUERY, variables: { mine: MINE_QUERY, review: REVIEW_QUERY, first: SEARCH_LIMIT } });
  const login = String(data.viewer?.login ?? "");
  if (!login) throw new Error("gh is not logged in: run gh auth login");
  const mine = toNodes(data.mine).map((node) => toWatchedPullRequest({ node, role: "author" }));
  const review = toNodes(data.review).map((node) => toWatchedPullRequest({ node, role: "reviewer" })).filter((pr) => !mine.some((m) => m.id === pr.id));
  return { login, prs: [...mine, ...review] };
}

// PRs that left the searches, looked up by id: the merged and closed ones, with the role they had.
// One still open just left a search (my review was given), and one GitHub won't show (null, an
// error) or a failed lookup: each leaves the watch without an event, so it is never looked up again.
/** @param {{ config: BrainConfig, gone: { id: string, role: import("./watch.mjs").Role }[] }} params @returns {Promise<WatchedPullRequest[]>} */
async function lookUpGone({ config, gone }) {
  if (gone.length === 0) return [];
  /** @type {Record<string, any>} */
  let data;
  try {
    data = await runGraphql({ config, query: LOOKUP_QUERY, variables: { ids: gone.map((g) => g.id) } });
  } catch (error) {
    log(`lookup of ${gone.length} PRs that left the searches failed, dropped: ${toMessage(error)}`);
    return [];
  }
  return toNodes(data).flatMap((node) => {
    const role = gone.find((g) => g.id === node.id)?.role ?? "author";
    const pr = toWatchedPullRequest({ node, role });
    return pr.state === "open" ? [] : [pr];
  });
}

// The panel's Linear key, from the header line in its key file. missing: no file, so no Linear
// (a file without the header reads the same). error: the file could not be read.
/** @returns {Promise<{ status: "missing" } | { status: "error", message: string } | { status: "found", key: string }>} */
async function readLinearKey() {
  try {
    const key = AUTHORIZATION_HEADER.exec(await readFile(paths.linearKey, "utf8"))?.[1];
    return key ? { status: "found", key } : { status: "missing" };
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error)?.code === NO_FILE) return { status: "missing" };
    return { status: "error", message: toMessage(error) };
  }
}

// One Linear GraphQL call with the key the panel saved; its data, or a failure with Linear's message.
/** @param {{ key: string, query: string, variables: Record<string, unknown> }} params @returns {Promise<Record<string, any>>} */
async function runLinear({ key, query, variables }) {
  const response = await fetch(LINEAR_API_URL, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: key },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(LINEAR_TIMEOUT_MS),
  });
  /** @type {Record<string, any> | null} */
  const body = await response.json().catch(() => null);
  if (!body?.data || body.errors?.length) throw new Error(String(body?.errors?.[0]?.message ?? `Linear answered ${response.status}`));
  return body.data;
}

// My open Linear issues.
/** @param {string} key @returns {Promise<{ viewerId: string, issues: import("./watch-linear.mjs").WatchedIssue[] }>} */
async function fetchIssues(key) {
  const data = await runLinear({ key, query: ISSUES_QUERY, variables: { first: LINEAR_LIMIT } });
  const viewer = data.viewer;
  if (!viewer?.id) throw new Error("Linear gave no viewer");
  /** @type {Record<string, any>[]} */
  const nodes = viewer.assignedIssues?.nodes ?? [];
  return { viewerId: String(viewer.id), issues: nodes.filter((n) => n && typeof n.id === "string").map(toWatchedIssue) };
}

// Of the issues that left the fetched ones, those no longer mine and open. A failed lookup closes
// none, so they stay watched until a later one works or they go unseen too long.
/** @param {{ key: string, ids: string[] }} params @returns {Promise<string[]>} */
async function lookUpClosedIssues({ key, ids }) {
  if (ids.length === 0) return [];
  try {
    const data = await runLinear({ key, query: ISSUE_LOOKUP_QUERY, variables: { ids, first: ids.length } });
    return getClosedIssueIds({ ids, nodes: data.issues?.nodes ?? [] });
  } catch (error) {
    log(`lookup of ${ids.length} issues that left the list failed, kept: ${toMessage(error)}`);
    return [];
  }
}

// This check's Linear part: the issues and their events. off: no key saved, so no Linear. failed:
// logged (also a key file that can't be read), and the next check tries again from the same snapshot.
/**
 * @param {{ at: string, saved: IssueSnapshot | null }} params
 * @returns {Promise<{ status: "off" | "failed" } | { status: "success", next: IssueSnapshot, events: Record<string, import("./watch.mjs").WatchEvent[]> }>}
 */
async function checkLinear({ at, saved }) {
  const read = await readLinearKey();
  switch (read.status) {
    case "missing": return { status: "off" };
    case "error":
      log(`Linear key could not be read: ${read.message}`);
      return { status: "failed" };
    case "found": break;
    default: {
      /** @type {never} */
      const unknownStatus = read;
      return unknownStatus;
    }
  }
  try {
    const { viewerId, issues } = await fetchIssues(read.key);
    // Another account is a new baseline.
    const previous = saved?.viewerId === viewerId ? saved : null;
    const fetched = toIssueSnapshot({ issues, takenAt: at, viewerId });
    const gone = Object.keys(previous?.items ?? {}).filter((id) => !fetched.items[id]);
    const next = keepUnseenIssues({ previous, next: fetched, closedIds: await lookUpClosedIssues({ key: read.key, ids: gone }), now: at });
    return { status: "success", next, events: diffIssueSnapshots({ previous, next }) };
  } catch (error) {
    log(`Linear check failed: ${toMessage(error)}`);
    return { status: "failed" };
  }
}

// The issue alerts after the Linear part: folded with its events; all gone once Linear is off;
// as they were when it failed.
/** @param {{ alerts: Record<string, Alert>, linear: Awaited<ReturnType<typeof checkLinear>>, since: string, at: string }} params */
function foldIssueAlerts({ alerts, linear, since, at }) {
  switch (linear.status) {
    case "success": return foldAlerts({ alerts, kind: "issue", events: linear.events, items: toIssueAlertItems(linear.next), since, now: at });
    case "off": return foldAlerts({ alerts, kind: "issue", events: {}, items: {}, since, now: at });
    case "failed": return alerts;
    default: {
      /** @type {never} */
      const unknownStatus = linear;
      return unknownStatus;
    }
  }
}

/** @param {{ prompt: string, config: BrainConfig }} params @returns {Promise<string | null>} */
async function askModel({ prompt, config }) {
  const run = await runClaude({ claudePath: config.claudePath, model: config.model, tools: null, cwd: BRAIN, prompt, timeoutMs: VERDICT_TIMEOUT_MS });
  return run.isError ? null : run.text;
}

// The model's verdict on one alert, toolless; the rules' when it fails (no claude, a timeout, no JSON).
/**
 * @param {{ config: BrainConfig, alert: Alert, item: import("./watch.mjs").SnapshotItem | undefined,
 *   issue: import("./watch-linear.mjs").IssueSnapshotItem | undefined, skills: SkillLists }} params
 * @returns {Promise<Verdict>}
 */
async function judge({ config, alert, item, issue, skills }) {
  const tabSkills = alert.kind === "issue" ? skills.linear : skills.github;
  const caseDefault = tabSkills.defaults[alert.situation] ?? null;
  const prompt = alert.kind === "issue" && issue
    ? buildIssueVerdictPrompt({ item: issue, events: alert.events, since: alert.since, situation: alert.situation, skills: tabSkills })
    : buildVerdictPrompt({ alert, item, skills: tabSkills });
  try {
    const text = await askModel({ prompt, config });
    const verdict = text === null ? null : parseVerdict({ text, skills: tabSkills, caseDefault });
    if (verdict) return verdict;
    log(`${alert.ref}: no verdict from the model, rules instead`);
  } catch (error) {
    log(`${alert.ref}: model failed, rules instead: ${toMessage(error)}`);
  }
  return ruleVerdict({ alert, caseDefault });
}

// The model's skill for an issue nothing happened on; null when it can't answer (asked again next check).
/** @param {{ config: BrainConfig, quiet: import("./verdict.mjs").QuietItem, issue: import("./watch-linear.mjs").IssueSnapshotItem, skills: SkillList }} params */
async function judgeQuiet({ config, quiet, issue, skills }) {
  const caseDefault = skills.defaults[quiet.situation] ?? null;
  try {
    const text = await askModel({ prompt: buildIssueVerdictPrompt({ item: issue, events: [], since: null, situation: quiet.situation, skills }), config });
    return text === null ? null : parseVerdict({ text, skills, caseDefault });
  } catch (error) {
    log(`${issue.identifier}: model failed: ${toMessage(error)}`);
    return null;
  }
}

// Herdr toasts while the panel's heartbeat is fresh; without it, macOS does, once per alert version.
// In a meeting (isQuiet), it is held (heldAt) and released after it (releaseHeldNotifications).
/** @param {{ alert: Alert, isQuiet: boolean }} params @returns {Promise<Alert>} */
async function notifyOutsideHerdr({ alert, isQuiet }) {
  if (!alert.verdict?.needsYou || alert.notifiedAt || alert.heldAt || (await isHeartbeatFresh(paths.heartbeat))) return alert;
  if (isQuiet) return { ...alert, heldAt: new Date().toISOString() };
  await showMacNotification({ ...toAlertNotification(alert), isSoundOn: true });
  return { ...alert, notifiedAt: new Date().toISOString() };
}

/** @typedef {import("./watch-slack.mjs").SlackItem} SlackItem */
/** @typedef {import("./watch-slack.mjs").SlackCheck} SlackCheck */
/** @typedef {import("./slack-verdict.mjs").SlackVerdict} SlackVerdict */

// This check's Slack read: the messages kept since the last check, shown as Slack shows them, and
// where each source reads from next (written once the items are). off: no token (its state goes
// too). failed: logged, the token turned down, a rate limit's wait, or anything else; GitHub and
// Linear go on, and a later check tries again.
/**
 * @param {{ config: BrainConfig, at: string, workItems: import("./watch-slack.mjs").WorkItem[] }} params
 * @returns {Promise<{ check: SlackCheck, state: import("./slack.mjs").SlackState | null }>}
 */
async function checkSlack({ config, at, workItems }) {
  const read = await readSlackToken(paths.slackToken);
  switch (read.status) {
    case "missing":
      if (config.isSlackViaClaude) return checkSlackViaClaude({ config, at, workItems });
      await rm(paths.slackState, { force: true });
      return { check: { status: "off" }, state: null };
    case "error":
      log(`Slack token could not be read: ${read.message}`);
      return { check: { status: "failed", reason: "failed" }, state: null };
    case "found": break;
    default: {
      /** @type {never} */
      const unknownStatus = read;
      return unknownStatus;
    }
  }
  try {
    const client = createSlackClient(read.token);
    const r = await readSlack({ client, token: read.token, saved: readSlackState(await readJson(paths.slackState)),
      // Channels typed by name for the connector have no id the Web API takes.
      channels: config.slackChannels.filter(hasSlackChannelId), now: at, log });
    if (r.status === "failed") {
      log(r.reason === "auth" ? `Slack turned the token down: ${r.message}` : r.message);
      return { check: { status: "failed", reason: r.reason === "auth" ? "auth" : "rateLimited" }, state: null };
    }
    const kept = keepMessages({ messages: r.messages, myUserId: r.state.userId, items: workItems, now: at });
    const permalinks = await lookUpPermalinks({ client, items: kept });
    /** @param {string} text */
    const show = (text) => toDisplayText({ text, users: r.state.users });
    const shown = kept.map((item) => ({
      ...item, text: show(item.text), context: item.context.map(show), permalink: item.permalink ?? permalinks[`${item.channel}:${item.ts}`] ?? null,
    }));
    const cursors = advanceCursors({ cursors: r.state.cursors, sources: r.reads, now: at });
    return { check: { status: "success", kept: shown }, state: { ...r.state, cursors, pausedUntil: client.pausedUntil(at) } };
  } catch (error) {
    log(`Slack check failed: ${toMessage(error)}`);
    return { check: { status: "failed", reason: "failed" }, state: null };
  }
}

// The Slack read without a token, through Claude's Slack connector: at most once every 10 minutes
// (each read is a model call); between reads, a check finds nothing new.
/**
 * @param {{ config: BrainConfig, at: string, workItems: import("./watch-slack.mjs").WorkItem[] }} params
 * @returns {Promise<{ check: SlackCheck, state: import("./slack.mjs").SlackState | null }>}
 */
async function checkSlackViaClaude({ config, at, workItems }) {
  const saved = readSlackState(await readJson(paths.slackState));
  if (!isConnectorReadDue({ readAt: saved?.readAt, now: at })) return { check: { status: "waiting" }, state: null };
  const r = await readSlackViaClaude({ claudePath: config.claudePath, model: config.model, cwd: BRAIN, saved, channels: config.slackChannels, now: at, log });
  if (r.status === "failed") {
    log(r.message);
    // Tried: wait the full gap before the next try, so a missing connector does not cost a call each check.
    return { check: { status: "failed", reason: "failed" }, state: { ...(saved ?? EMPTY_SLACK_STATE), readAt: at } };
  }
  const kept = keepMessages({ messages: r.messages, myUserId: r.state.userId, items: workItems, now: at });
  /** @param {string} text */
  const show = (text) => toDisplayText({ text, users: r.state.users });
  const shown = kept.map((item) => ({ ...item, text: show(item.text), context: item.context.map(show) }));
  const cursors = advanceCursors({ cursors: r.state.cursors, sources: r.reads, now: at });
  return { check: { status: "success", kept: shown }, state: { ...r.state, cursors } };
}

/** @param {SlackCheck} check @returns {string | null} */
const describeSlackFailure = (check) => {
  if (check.status !== "failed") return null;
  switch (check.reason) {
    case "auth": return "Slack turned the token down. Paste a new one in ⚙ Slack.";
    case "rateLimited": return "Slack asked to wait (rate limit); it is read again soon.";
    case "failed": return "The last Slack check failed.";
    default: {
      /** @type {never} */
      const unknownReason = check.reason;
      return unknownReason;
    }
  }
};

// The model's verdicts on a batch of Slack messages, toolless; none when it fails (the rules decide).
/** @param {{ config: BrainConfig, batch: SlackItem[], skills: SkillLists }} params @returns {Promise<Record<string, SlackVerdict>>} */
async function judgeSlack({ config, batch, skills }) {
  try {
    const text = await askModel({ prompt: buildSlackPrompt({ items: batch, skills }), config });
    return text === null ? {} : parseSlackVerdicts({ text, items: batch, skills });
  } catch (error) {
    log(`Slack: model failed on ${batch.length} messages, rules instead: ${toMessage(error)}`);
    return {};
  }
}

// Herdr toasts while the panel's heartbeat is fresh; without it, macOS does, once per message version.
// In a meeting (isQuiet), it is held (heldAt) and released after it.
/** @param {{ item: SlackItem, isQuiet: boolean }} params @returns {Promise<SlackItem>} */
async function notifySlackOutsideHerdr({ item, isQuiet }) {
  if (!item.verdict?.needsYou || item.notifiedAt || item.heldAt || (await isHeartbeatFresh(paths.heartbeat))) return item;
  if (isQuiet) return { ...item, heldAt: new Date().toISOString() };
  await showMacNotification({ ...toSlackNotification(item), isSoundOn: true });
  return { ...item, notifiedAt: new Date().toISOString() };
}

// After a meeting: the macOS notifications held in it, as one summary when more than one. With
// Herdr open, the panel toasts them, so they are only let go. Kept in alerts.json and slack.json.
/** @param {{ alerts: Record<string, Alert>, at: string }} params @returns {Promise<Record<string, Alert>>} */
async function releaseHeldNotifications({ alerts, at }) {
  const slackFile = readSlackFile(await readJson(paths.slack));
  const pending = getPendingNotifications({ alerts: Object.values(alerts), slackItems: Object.values(slackFile.items) });
  if (pending.length === 0) {
    await rm(paths.heldMeeting, { force: true });
    return alerts;
  }
  const isHerdrOpen = await isHeartbeatFresh(paths.heartbeat);
  if (!isHerdrOpen) {
    const meeting = await readJson(paths.heldMeeting);
    const notification = toReleasedNotification({ pending, meetingTitle: typeof meeting?.title === "string" ? meeting.title : null });
    if (notification) await showMacNotification({ ...notification, isSoundOn: true });
  }
  /** @template {{ heldAt?: string | null, notifiedAt: string | null }} T @param {T} item @returns {T} */
  const release = (item) => ({ ...item, heldAt: null, notifiedAt: isHerdrOpen ? item.notifiedAt : at });
  const ids = (/** @type {"alert" | "slack"} */ kind) => new Set(pending.filter((p) => p.kind === kind).map((p) => p.id));
  const alertIds = ids("alert");
  const slackIds = ids("slack");
  const nextAlerts = Object.fromEntries(Object.entries(alerts).map(([id, a]) => [id, alertIds.has(id) ? release(a) : a]));
  await writeJson(paths.alerts, { checkedAt: at, items: nextAlerts });
  if (slackIds.size > 0) {
    const items = Object.fromEntries(Object.entries(slackFile.items).map(([id, s]) => [id, slackIds.has(id) ? release(s) : s]));
    await writeJson(paths.slack, { ...slackFile, items });
  }
  await rm(paths.heldMeeting, { force: true });
  log(`Released ${pending.length} notifications held in a meeting`);
  return nextAlerts;
}

// The Slack part of a check, first half: read Slack and fold the news into slack.json, with the
// cached verdicts (per message version) applied. Returns the items and verdicts the second half
// judges, and the model calls its mentions and DMs claim ahead of quiet Linear picks.
/** @param {{ config: BrainConfig, at: string, workItems: import("./watch-slack.mjs").WorkItem[], isQuiet: boolean }} params */
async function readSlackPart({ config, at, workItems, isQuiet }) {
  const { check, state } = await checkSlack({ config, at, workItems });
  const before = readSlackFile(await readJson(paths.slack));
  let items = foldSlackItems({ saved: before.items, check, now: at });
  // Between connector reads, the last read's error stays shown.
  const lastError = check.status === "waiting" ? before.lastError : describeSlackFailure(check);
  // Items first: a failed write keeps the old cursors, so the next check reads the same messages again.
  await writeJson(paths.slack, { checkedAt: at, lastError, items });
  if (state) await writeJson(paths.slackState, state);
  for (const item of check.status === "success" ? check.kept : []) log(`Slack ${item.id}: ${item.why}${item.links.length ? ` → ${item.links.map((l) => l.ref).join(", ")}` : ""}`);
  /** @type {Record<string, SlackVerdict>} */
  const cachedVerdicts = (await readJson(paths.slackVerdicts))?.items ?? {};
  const keys = new Set(Object.values(items).map(slackVerdictKey));
  /** @type {Record<string, SlackVerdict>} */
  const verdicts = Object.fromEntries(Object.entries(cachedVerdicts).filter(([key]) => keys.has(key)));
  for (const item of getUnjudged(Object.values(items))) {
    const verdict = verdicts[slackVerdictKey(item)];
    if (verdict) items = { ...items, [item.id]: await notifySlackOutsideHerdr({ item: { ...item, verdict }, isQuiet }) };
  }
  return { items, verdicts, lastError, reserved: countUrgentSlackCalls({ items: getUnjudged(Object.values(items)), verdicts }) };
}

// The Slack part of a check, second half: batches of 10 for the model calls the check has left
// (mentions and DMs first), the rules for what the model could not answer, and the rules as a
// stand-in (waiting) for what waits for a later check, so a mention or DM reaches Home now. The
// facts the model found go to knowledge.json, kept only for work still in flight. Returns how many
// wait, and the model calls it made.
/**
 * @param {{ config: BrainConfig, at: string, skills: SkillLists, callsLeft: number, workItems: import("./watch-slack.mjs").WorkItem[], isQuiet: boolean }
 *   & Awaited<ReturnType<typeof readSlackPart>>} params
 * @returns {Promise<{ waiting: number, calls: number }>}
 */
async function judgeSlackPart({ config, at, skills, callsLeft, workItems, isQuiet, items: read, verdicts, lastError }) {
  let items = read;
  const writeItems = () => writeJson(paths.slack, { checkedAt: at, lastError, items });
  const work = pickSlackWork({ items: getUnjudged(Object.values(items)), verdicts, callsLeft });
  let knowledge = readKnowledgeFile(await readJson(paths.knowledge));
  /** @param {{ id: string, verdict: SlackVerdict }} params */
  const decide = async ({ id, verdict }) => {
    items = { ...items, [id]: await notifySlackOutsideHerdr({ item: { ...items[id], verdict }, isQuiet }) };
  };
  for (const batch of work.batches) {
    const answered = await judgeSlack({ config, batch, skills });
    for (const item of batch) {
      const verdict = answered[item.id] ?? ruleSlackVerdict({ item, skills });
      if (verdict.source === "model") verdicts[slackVerdictKey(item)] = verdict;
      if (verdict.knowledge) knowledge = addKnowledge({ knowledge, item, fact: verdict.knowledge });
      await decide({ id: item.id, verdict });
      log(`Slack ${item.id} → ${verdict.intent} ${verdict.urgency} ${verdict.action} (${verdict.source}): ${verdict.reason}`);
    }
    await writeJson(paths.slackVerdicts, { items: verdicts });
    await writeItems();
  }
  for (const item of work.waiting) {
    if (!items[item.id].verdict) await decide({ id: item.id, verdict: { ...ruleSlackVerdict({ item, skills }), source: "waiting" } });
  }
  await writeItems();
  await writeJson(paths.slackVerdicts, { items: verdicts });
  await writeJson(paths.knowledge, { items: pruneKnowledge({ knowledge, urls: workItems.map((w) => w.url) }) });
  return { waiting: work.waiting.length, calls: work.batches.length };
}

/** @typedef {import("./watch-calendar.mjs").CalendarFailure} CalendarFailure */
// The calendar part's first half: off (no address), or the occurrences read, why the last read
// failed, and the machine's zone this check reads its days in.
/**
 * @typedef {{ status: "off" }
 *   | { status: "on", name: string | null, occurrences: import("./ics.mjs").Occurrence[], lastError: CalendarFailure | null, timeZone: string }} CalendarRead
 */

/** @param {CalendarFailure} reason @returns {string} */
const describeCalendarFailure = (reason) => {
  switch (reason) {
    case "badUrl": return "The calendar address is not a web address. Paste the secret iCal address in ⚙ Calendar.";
    case "notFound": return "The calendar address no longer works (reset or unpublished). Paste the new one in ⚙ Calendar.";
    case "denied": return "The calendar turned the address down. Paste the secret iCal address in ⚙ Calendar.";
    case "http": return "The calendar could not be read; it is tried again soon.";
    case "badIcs": return "The address answered with no calendar. Paste the secret iCal address in ⚙ Calendar.";
    case "timeout": return "The calendar took too long to answer; it is tried again soon.";
    case "network": return "The calendar could not be reached; it is tried again soon.";
    case "unreadable": return "The calendar could not be read; it is fetched again on the next check.";
    default: {
      /** @type {never} */
      const unknownReason = reason;
      return unknownReason;
    }
  }
};

// The calendar part of a check, first half: the feed fetched (at most every CALENDAR_FETCH_MINUTES;
// between fetches, and when one fails, the last calendar read) and expanded over the days read. off:
// no address saved (what it kept goes too). The meeting now, if any, holds macOS notifications.
// The calendar kept keeps recurring events and the others that end inside the days read.
/**
 * @param {{ config: BrainConfig, at: string, timeZone: string }} params
 * @returns {Promise<CalendarRead>}
 */
async function readCalendarPart({ config, at, timeZone }) {
  const read = await readCalendarUrl(paths.calendarUrl);
  switch (read.status) {
    case "missing":
      await Promise.all([paths.calendarSource, paths.calendarState, paths.calendarVerdicts].map((path) => rm(path, { force: true })));
      return { status: "off" };
    case "error":
      log("Calendar address could not be read");
      return { status: "on", name: null, occurrences: [], lastError: "unreadable", timeZone };
    case "found": break;
    default: {
      /** @type {never} */
      const unknownStatus = read;
      return unknownStatus;
    }
  }
  const feed = toFeedUrl(read.url);
  if (feed.status === "failed") return { status: "on", name: null, occurrences: [], lastError: feed.reason, timeZone };
  const window = getCalendarWindow({ now: at, timeZone });
  const urlKey = hash(feed.url);
  const saved = readCalendarSource(await readJson(paths.calendarSource));
  let source = saved?.urlKey === urlKey ? saved : null;
  /** @type {CalendarFailure | null} */
  let lastError = null;
  if (shouldFetchCalendar({ state: readFetchState(await readJson(paths.calendarState)), urlKey, now: at })) {
    const response = await fetchCalendar({ url: feed.url, source });
    const next = nextCalendarSource({ source, response, urlKey, now: at });
    source = next.source ? { ...next.source, events: pruneEvents({ events: next.source.events, before: window.lookback, timeZone }) } : null;
    lastError = next.lastError;
    if (lastError) log(`Calendar fetch failed: ${lastError}`);
    await writeJson(paths.calendarState, { urlKey, attemptedAt: at });
    if (source) await writeJson(paths.calendarSource, source);
    else await rm(paths.calendarSource, { force: true });
  } else {
    const before = await readJson(paths.calendar);
    lastError = readCalendarFailure(before?.lastReason);
  }
  const occurrences = source
    ? expandEvents({ events: source.events, from: window.lookback, to: window.end, timeZone, myEmail: config.calendarEmail })
    : [];
  return { status: "on", name: source?.name ?? null, occurrences, lastError, timeZone };
}

// The model's actions for a batch of events the rules can't place, toolless; none when it fails.
/** @param {{ config: BrainConfig, batch: import("./watch-calendar.mjs").CalendarEvent[] }} params */
async function judgeCalendar({ config, batch }) {
  try {
    const text = await askModel({ prompt: buildCalendarPrompt({ events: batch }), config });
    return text === null ? {} : parseCalendarVerdicts({ text, events: batch });
  } catch (error) {
    log(`Calendar: model failed on ${batch.length} events: ${toMessage(error)}`);
    return {};
  }
}

// The calendar part of a check, second half: today's and tomorrow's events linked to my work, with
// their actions (the rules', cached model answers per event version, then the model with the calls
// the check has left), and today's free blocks with the issue that fits them, in calendar.json.
/**
 * @param {{ config: BrainConfig, at: string, calendar: CalendarRead, workItems: import("./watch-slack.mjs").WorkItem[],
 *   skills: SkillLists, issues: import("./watch-linear.mjs").IssueSnapshotItem[], picks: Record<string, { skill: string }>, callsLeft: number }} params
 */
async function judgeCalendarPart({ config, at, calendar, workItems, skills, issues, picks, callsLeft }) {
  if (calendar.status === "off") {
    await writeJson(paths.calendar, { checkedAt: at, lastError: null, lastReason: null, name: null, events: [], freeBlocks: [] });
    return;
  }
  const day = toCalendarDay({ occurrences: calendar.occurrences, now: at, timeZone: calendar.timeZone, workItems, skills, issues, picks });
  /** @type {Record<string, import("./calendar-verdict.mjs").CalendarVerdict>} */
  const cachedVerdicts = (await readJson(paths.calendarVerdicts))?.items ?? {};
  const keys = new Set(day.events.map(calendarVerdictKey));
  const verdicts = Object.fromEntries(Object.entries(cachedVerdicts).filter(([key]) => keys.has(key)));
  const work = pickCalendarWork({ events: day.events, verdicts, callsLeft });
  for (const batch of work.batches) {
    const answered = await judgeCalendar({ config, batch });
    for (const event of batch) {
      const verdict = answered[event.id];
      if (verdict) verdicts[calendarVerdictKey(event)] = verdict;
    }
  }
  const events = day.events.map((event) => {
    const verdict = event.actionSource === "waiting" ? verdicts[calendarVerdictKey(event)] : undefined;
    return verdict ? applyCalendarVerdict({ event, verdict }) : event;
  });
  await writeJson(paths.calendarVerdicts, { items: verdicts });
  await writeJson(paths.calendar, {
    checkedAt: at, lastError: calendar.lastError ? describeCalendarFailure(calendar.lastError) : null, lastReason: calendar.lastError,
    name: calendar.name, events, freeBlocks: day.freeBlocks,
  });
}

// The panel's check of an address before it is kept: the calendar's name and how many events it has.
/** @param {string} file */
async function checkCalendarUrl(file) {
  const read = await readCalendarUrl(file);
  if (read.status !== "found") return { status: "error", reason: "failed", message: read.status === "error" ? describeCalendarFailure("unreadable") : "No calendar address" };
  const feed = toFeedUrl(read.url);
  if (feed.status === "failed") return { status: "error", reason: feed.reason, message: describeCalendarFailure(feed.reason) };
  const response = await fetchCalendar({ url: feed.url, source: null });
  switch (response.status) {
    case "success": return { status: "success", name: response.name, eventCount: response.events.length };
    case "notModified": return { status: "error", reason: "http", message: describeCalendarFailure("http") };
    case "failed": return { status: "error", reason: response.reason, message: describeCalendarFailure(response.reason) };
    default: {
      /** @type {never} */
      const unknownStatus = response;
      return unknownStatus;
    }
  }
}

// One check: fetch GitHub and Linear, compare with the last snapshots, fold the events into the
// alerts, then a verdict per changed alert (cached ones reused), and with the calls left a skill for
// quiet issues, at most MAX_CALLS_PER_CHECK in all; Slack and then the calendar get the calls left.
// Returns the GitHub snapshot and how many alerts still wait for a verdict. The calendar is read
// first (a meeting now holds macOS notifications); when GitHub fails, it still shows, without links.
/** @param {{ config: BrainConfig, at: string }} params */
async function check({ config, at }) {
  const timeZone = getMachineZone();
  // A calendar that can't be read or parsed shows as unreadable on the tab.
  /** @type {CalendarRead} */
  // The calendar kept goes too, so the next check fetches it again.
  const calendar = await readCalendarPart({ config, at, timeZone }).catch(async (error) => {
    log(`Calendar part failed: ${toMessage(error)}`);
    await Promise.all([paths.calendarSource, paths.calendarState].map((path) => rm(path, { force: true })));
    return { status: "on", name: null, occurrences: [], lastError: "unreadable", timeZone };
  });
  const meeting = calendar.status === "on" ? isInMeeting({ events: calendar.occurrences, now: at }) : null;
  const isQuiet = meeting !== null;
  // The meeting the held notifications came in, for their summary afterwards.
  if (meeting && !(await readJson(paths.heldMeeting))) await writeJson(paths.heldMeeting, { title: meeting.title });
  try {
    return await checkWork({ config, at, calendar, isQuiet });
  } catch (error) {
    const skills = readSkillLists(await readJson(paths.skills));
    await judgeCalendarPart({ config, at, calendar, workItems: [], skills, issues: [], picks: {}, callsLeft: 0 })
      .catch((calendarError) => log(`Calendar part failed: ${toMessage(calendarError)}`));
    throw error;
  }
}

// The check's GitHub, Linear and Slack parts, then the calendar's second half with the work they
// found. Out of a meeting, the macOS notifications held in it go out.
/**
 * @param {{ config: BrainConfig, at: string, calendar: CalendarRead, isQuiet: boolean }} params
 */
async function checkWork({ config, at, calendar, isQuiet }) {
  const saved = readSnapshot(await readJson(paths.snapshot));
  const { login, prs } = await fetchWatched(config);
  // Another login is a new baseline.
  const previous = saved?.login === login ? saved : null;
  const gone = Object.values(previous?.items ?? {}).filter((item) => !prs.some((pr) => pr.id === item.id)).map((item) => ({ id: item.id, role: item.role }));
  const next = toSnapshot({ prs: [...prs, ...(await lookUpGone({ config, gone }))], takenAt: at, login, previous });
  const events = diffSnapshots({ previous, next, login });
  const situations = Object.fromEntries(Object.keys(events).map((id) => [id, getGithubSituation({ pr: toPullRequestShape(next.items[id]), login })]));
  const savedIssues = readIssueSnapshot(await readJson(paths.linearSnapshot));
  const linear = await checkLinear({ at, saved: savedIssues });
  const githubAlerts = mergeAlerts({ alerts: readAlerts(await readJson(paths.alerts)), events, previous, next, situations, now: at });
  let alerts = foldIssueAlerts({ alerts: githubAlerts, linear, since: savedIssues?.takenAt ?? at, at });
  // Alerts first: a failed write keeps the old snapshots, so the next check finds the same events again.
  await writeJson(paths.alerts, { checkedAt: at, items: alerts });
  await writeJson(paths.snapshot, keepOpen(next));
  const issueEvents = linear.status === "success" ? linear.events : {};
  if (linear.status === "success") await writeJson(paths.linearSnapshot, linear.next);
  // The issues the picks are for: this check's, the last ones while Linear fails, none while it is off.
  const issues = linear.status === "success" ? linear.next : linear.status === "failed" ? savedIssues : null;
  for (const [id, found] of Object.entries({ ...events, ...issueEvents })) log(`${alerts[id]?.ref ?? id}: ${found.map((e) => e.kind).join(", ")}`);

  /** @type {Record<string, Verdict>} */
  const cachedVerdicts = (await readJson(paths.verdicts))?.items ?? {};
  const skills = readSkillLists(await readJson(paths.skills));
  const quiet = linear.status === "success" ? getQuietItems({ snapshot: linear.next, skills: skills.linear }) : [];
  // Slack is read before the calls are shared out: its mentions and DMs go ahead of quiet picks.
  // Its failures stay in its own part.
  const workItems = toWorkItems({ prs: Object.values(next.items), issues: Object.values(issues?.items ?? {}), login });
  const slack = await readSlackPart({ config, at, workItems, isQuiet }).catch((error) => {
    log(`Slack part failed: ${toMessage(error)}`);
    return null;
  });
  const work = pickWork({ alerts: Object.values(alerts).filter((a) => !a.verdict), verdicts: cachedVerdicts, quiet, reserved: slack?.reserved ?? 0 });
  /** @param {{ id: string, verdict: Verdict }} params */
  const decide = async ({ id, verdict }) => {
    alerts = { ...alerts, [id]: await notifyOutsideHerdr({ alert: { ...alerts[id], verdict }, isQuiet }) };
    await writeJson(paths.alerts, { checkedAt: at, items: alerts });
  };
  for (const cached of work.cached) await decide(cached);
  // Verdicts kept: those of alerts and of every watched item's current version (the picks).
  const watched = [
    ...Object.values(next.items).filter((item) => item.state === "open"),
    ...Object.values(issues?.items ?? {}),
  ].map((item) => ({ id: item.id, url: item.url, version: item.version, updatedAt: item.updatedAt }));
  const keys = new Set([...Object.values(alerts), ...watched].map(verdictKey));
  /** @type {Record<string, Verdict>} */
  const verdicts = Object.fromEntries(Object.entries(cachedVerdicts).filter(([key]) => keys.has(key)));
  const writeVerdicts = async () => {
    await writeJson(paths.verdicts, { items: verdicts });
    await writeJson(paths.picks, { items: getPicks({ items: watched, verdicts }) });
  };
  for (const alert of work.ask) {
    const verdict = await judge({ config, alert, item: next.items[alert.id], issue: issues?.items[alert.id], skills });
    if (verdict.source === "model") verdicts[verdictKey(alert)] = verdict;
    await writeVerdicts();
    await decide({ id: alert.id, verdict });
    log(`${alert.ref} → ${verdict.urgency} (${verdict.source}): ${verdict.reason}`);
  }
  for (const q of work.askQuiet) {
    const issue = issues?.items[q.id];
    const verdict = issue ? await judgeQuiet({ config, quiet: q, issue, skills: skills.linear }) : null;
    if (!verdict || !issue) continue;
    verdicts[verdictKey(q)] = verdict;
    await writeVerdicts();
    log(`${issue.identifier} → ${verdict.skill ?? "open"}: ${verdict.reason}`);
  }
  await writeVerdicts();
  // Slack's verdicts next, with the calls GitHub and Linear left.
  const callsLeft = MAX_CALLS_PER_CHECK - work.ask.length - work.askQuiet.length;
  const slackDone = slack
    ? await judgeSlackPart({ ...slack, config, at, skills, workItems, isQuiet, callsLeft }).catch((error) => {
      log(`Slack part failed: ${toMessage(error)}`);
      return { waiting: 0, calls: 0 };
    })
    : { waiting: 0, calls: 0 };
  // The calendar last: its links, free blocks and the model for events the rules can't place.
  await judgeCalendarPart({
    config, at, calendar, workItems, skills, issues: Object.values(issues?.items ?? {}), picks: getPicks({ items: watched, verdicts }),
    callsLeft: callsLeft - slackDone.calls,
  }).catch((error) => log(`Calendar part failed: ${toMessage(error)}`));
  if (!isQuiet) {
    await releaseHeldNotifications({ alerts, at }).catch((error) => log(`Held notifications failed: ${toMessage(error)}`));
  }
  return { snapshot: next, waitingCount: work.waiting.length + slackDone.waiting };
}

// Checks until the config says off (or hc kills it). A failed check is kept in status.json for the
// panel and retried on the next turn.
async function runService() {
  /** @type {Record<string, any>} */
  let status = { pid: process.pid, startedAt: new Date().toISOString(), lastCheckAt: null, nextCheckAt: null, lastError: null };
  const writeStatus = (patch = {}) => {
    status = { ...status, ...patch };
    return writeJson(paths.status, status);
  };
  const stop = async () => {
    await writeJson(paths.status, { ...status, pid: null, stoppedAt: new Date().toISOString() }).catch(() => {});
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  process.on("SIGHUP", stop);
  for (;;) {
    const config = await readConfig();
    if (!config.isOn) await stop();
    const at = new Date().toISOString();
    /** @type {Awaited<ReturnType<typeof check>> | null} */
    let result = null;
    try {
      result = await check({ config, at });
      await writeStatus({ lastCheckAt: at, lastError: null });
    } catch (error) {
      await writeStatus({ lastCheckAt: at, lastError: { reason: "failed", message: toMessage(error) } });
      log(`check failed: ${toMessage(error)}`);
    }
    // Wait for the next check, or less when the panel asks for one.
    const minutes = getCheckMinutes({ snapshot: result?.snapshot ?? null, waitingCount: result?.waitingCount ?? 0 });
    const nextAt = Date.now() + minutes * MINUTE_MS;
    await writeStatus({ nextCheckAt: new Date(nextAt).toISOString() });
    while (Date.now() < nextAt) {
      await sleep(REQUEST_POLL_MS);
      if ((await takeRequests(paths.requests)).includes(CHECK_NOW)) break;
      if (!(await readConfig()).isOn) await stop();
    }
  }
}

try {
  switch (command) {
    case "run":
      await runService();
      break;
    case "slack-auth":
    case "slack-channels": {
      const read = await readSlackToken(values["token-file"] ?? paths.slackToken);
      if (read.status !== "found") {
        print({ status: "error", reason: read.status === "missing" ? "auth" : "failed", message: read.status === "error" ? read.message : "No Slack token" });
        break;
      }
      print(command === "slack-auth" ? await getSlackAccount(read.token) : await listMemberChannels(read.token));
      break;
    }
    case "calendar-check":
      print(await checkCalendarUrl(values["url-file"] ?? paths.calendarUrl));
      break;
    default:
      print({ status: "error", reason: "failed", message: `Unknown command ${command ?? "(none)"}` });
      process.exit(2);
  }
} catch (error) {
  print({ status: "error", reason: "failed", message: toMessage(error) });
  process.exit(1);
}
