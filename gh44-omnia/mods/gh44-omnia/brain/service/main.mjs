#!/usr/bin/env node
// The Brain watcher: checks my open PRs and my review requests on GitHub with the user's gh login,
// turns what changed into alerts, and writes them to disk, where the Omnia panel's Home tab reads them.
// It runs under herdr-core (`hc run --name gh44-brain`), so it keeps going while the Herdr window
// is closed, and stops when "Watch my work" is switched off.
//
//   main.mjs run --home <dir>      check until stopped or switched off
//
// <dir> is the Omnia mod's data folder. The panel asks for a check by dropping a file in
// <dir>/brain/requests.
import { execFile } from "node:child_process";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { runClaude } from "../../ai/claude.mjs";
import {
  takeRequests, isHeartbeatFresh, showMacNotification, readJson, writeJson, sleep, toMessage,
} from "../../ai/service.mjs";
import { readBrainConfig } from "../config.js";
import { getGithubSituation } from "../../settings.js";
import {
  toSnapshot, diffSnapshots, keepOpen, readSnapshot, toWatchedPullRequest, toPullRequestShape, readAlerts, mergeAlerts, getCheckMinutes,
  parseGraphqlAnswer,
} from "./watch.mjs";
import { buildVerdictPrompt, parseVerdict, ruleVerdict, pickWork, readSkillList, verdictKey } from "./verdict.mjs";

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
const MAX_SUBTITLE = 120;
// A verdict is one short toolless answer: longer than this, it is stuck, and the rules decide.
const VERDICT_TIMEOUT_MS = MINUTE_MS;

// What the watcher reads of a PR: its states, reviews, comments and review threads.
const PULL_REQUEST_FIELDS = `
  id number title url isDraft updatedAt mergeable reviewDecision state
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
// PRs that left the searches, by id, with who closed them.
const LOOKUP_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on PullRequest {
    ${PULL_REQUEST_FIELDS}
    timelineItems(itemTypes: [CLOSED_EVENT], last: 1) { nodes { ... on ClosedEvent { actor { login } } } }
  } }
}`;

const { positionals, values } = parseArgs({ allowPositionals: true, options: { home: { type: "string" } } });
const [command] = positionals;
if (!values.home) {
  print({ status: "error", reason: "failed", message: "--home is required" });
  process.exit(2);
}
const BRAIN = join(values.home, "brain");
const paths = {
  config: join(BRAIN, "config.json"),
  snapshot: join(BRAIN, "snapshot.json"),
  alerts: join(BRAIN, "alerts.json"),
  verdicts: join(BRAIN, "verdicts.json"),
  skills: join(BRAIN, "skills.json"),
  status: join(BRAIN, "status.json"),
  requests: join(BRAIN, "requests"),
  heartbeat: join(BRAIN, "heartbeat"),
};

/** @typedef {import("../config.js").BrainConfig} BrainConfig */
/** @typedef {import("./watch.mjs").WatchedPullRequest} WatchedPullRequest */
/** @typedef {import("./watch.mjs").Alert} Alert */
/** @typedef {import("./verdict.mjs").Verdict} Verdict */
/** @typedef {import("./verdict.mjs").SkillList} SkillList */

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

// The model's verdict on one alert, toolless; the rules' when it fails (no claude, a timeout, no JSON).
/** @param {{ config: BrainConfig, alert: Alert, item: import("./watch.mjs").SnapshotItem | undefined, skills: SkillList }} params @returns {Promise<Verdict>} */
async function judge({ config, alert, item, skills }) {
  const caseDefault = skills.defaults[alert.situation] ?? null;
  try {
    const run = await runClaude({
      claudePath: config.claudePath, model: config.model, tools: null, cwd: BRAIN, prompt: buildVerdictPrompt({ alert, item, skills }), timeoutMs: VERDICT_TIMEOUT_MS,
    });
    const verdict = run.isError ? null : parseVerdict({ text: run.text, skills, caseDefault });
    if (verdict) return verdict;
    log(`#${alert.number}: no verdict from the model, rules instead`);
  } catch (error) {
    log(`#${alert.number}: model failed, rules instead: ${toMessage(error)}`);
  }
  return ruleVerdict({ alert, caseDefault });
}

// Herdr toasts while the panel's heartbeat is fresh; without it, macOS does, once per alert version.
/** @param {Alert} alert @returns {Promise<Alert>} */
async function notifyOutsideHerdr(alert) {
  if (!alert.verdict?.needsYou || alert.notifiedAt || (await isHeartbeatFresh(paths.heartbeat))) return alert;
  await showMacNotification({ title: `#${alert.number} · ${alert.repo}`, subtitle: alert.title.slice(0, MAX_SUBTITLE), body: alert.verdict.reason, isSoundOn: true });
  return { ...alert, notifiedAt: new Date().toISOString() };
}

// One check: fetch, compare with the last snapshot, fold the events into the alerts, then a verdict
// per changed alert (cached ones reused, at most MAX_CALLS_PER_CHECK asked). Returns the snapshot
// and how many alerts still wait for a verdict.
/** @param {{ config: BrainConfig, at: string }} params */
async function check({ config, at }) {
  const saved = readSnapshot(await readJson(paths.snapshot));
  const { login, prs } = await fetchWatched(config);
  // Another login is a new baseline.
  const previous = saved?.login === login ? saved : null;
  const gone = Object.values(previous?.items ?? {}).filter((item) => !prs.some((pr) => pr.id === item.id)).map((item) => ({ id: item.id, role: item.role }));
  const next = toSnapshot({ prs: [...prs, ...(await lookUpGone({ config, gone }))], takenAt: at, login, previous });
  const events = diffSnapshots({ previous, next, login });
  const situations = Object.fromEntries(Object.keys(events).map((id) => [id, getGithubSituation({ pr: toPullRequestShape(next.items[id]), login })]));
  let alerts = mergeAlerts({ alerts: readAlerts(await readJson(paths.alerts)), events, previous, next, situations, now: at });
  // Alerts first: a failed write keeps the old snapshot, so the next check finds the same events again.
  await writeJson(paths.alerts, { checkedAt: at, items: alerts });
  await writeJson(paths.snapshot, keepOpen(next));
  for (const [id, found] of Object.entries(events)) log(`#${next.items[id].number}: ${found.map((e) => e.kind).join(", ")}`);

  /** @type {Record<string, Verdict>} */
  const cachedVerdicts = (await readJson(paths.verdicts))?.items ?? {};
  const skills = readSkillList(await readJson(paths.skills));
  const work = pickWork({ alerts: Object.values(alerts).filter((a) => !a.verdict), verdicts: cachedVerdicts });
  /** @param {{ id: string, verdict: Verdict }} params */
  const decide = async ({ id, verdict }) => {
    alerts = { ...alerts, [id]: await notifyOutsideHerdr({ ...alerts[id], verdict }) };
    await writeJson(paths.alerts, { checkedAt: at, items: alerts });
  };
  for (const cached of work.cached) await decide(cached);
  /** @type {Record<string, Verdict>} */
  const verdicts = Object.fromEntries(Object.values(alerts).flatMap((a) => (cachedVerdicts[verdictKey(a)] ? [[verdictKey(a), cachedVerdicts[verdictKey(a)]]] : [])));
  for (const alert of work.ask) {
    const verdict = await judge({ config, alert, item: next.items[alert.id], skills });
    if (verdict.source === "model") verdicts[verdictKey(alert)] = verdict;
    await writeJson(paths.verdicts, { items: verdicts });
    await decide({ id: alert.id, verdict });
    log(`#${alert.number} → ${verdict.urgency} (${verdict.source}): ${verdict.reason}`);
  }
  await writeJson(paths.verdicts, { items: verdicts });
  return { snapshot: next, waitingCount: work.waiting.length };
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
    default:
      print({ status: "error", reason: "failed", message: `Unknown command ${command ?? "(none)"}` });
      process.exit(2);
  }
} catch (error) {
  print({ status: "error", reason: "failed", message: toMessage(error) });
  process.exit(1);
}
