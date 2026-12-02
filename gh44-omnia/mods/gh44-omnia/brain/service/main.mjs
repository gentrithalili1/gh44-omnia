#!/usr/bin/env node
// The Brain service: reads my open PRs (and, only for the GitHub rows' picks, my review requests)
// with the user's gh login, and my open Linear issues with the panel's Linear key, and writes them
// to disk for the Omnia panel's Assist tab and rows.
// It runs under herdr-core (`hc run --name gh44-brain`), so it keeps going while the Herdr window
// is closed, and stops when "Watch my work" is switched off.
//
//   main.mjs run --home <dir>      check until stopped or switched off
//   main.mjs check --home <dir>    one check now, then a JSON line with what it read
//
// <dir> is the Omnia mod's data folder. The panel asks for a check by dropping a file in
// <dir>/brain/requests.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { runClaude } from "../../ai/claude.mjs";
import { takeRequests, readJson, writeJson, sleep, toMessage } from "../../ai/service.mjs";
import { readBrainConfig } from "../config.js";
import { getGithubSituation, getLinearSituation } from "../../settings.js";
import { toSnapshot, readSnapshot, toWatchedPullRequest, getCheckMinutes, parseGraphqlAnswer, toPullRequestShape } from "./watch.mjs";
import { toWatchedIssue, toIssueSnapshot, readIssueSnapshot } from "./watch-linear.mjs";
import {
  buildPullRequestPrompt, buildIssuePrompt, parseVerdict, pickWork, verdictKey, getSkillChoice, readSkillLists, readVerdicts, readFailures, getJudgeVersion,
} from "./verdict.mjs";
import { hasAssistNeed, isAssistIssue } from "../assist.js";

const MINUTE_MS = 60_000;
// A verdict is one short toolless answer: longer than this, it is stuck.
const VERDICT_TIMEOUT_MS = MINUTE_MS;
// While waiting for the next check, the requests folder is looked at this often.
const REQUEST_POLL_MS = 2_000;
const CHECK_NOW = "check-now";
// PRs per search: mine and my review requests.
const SEARCH_LIMIT = 30;
const GH_TIMEOUT_MS = 60_000;
const GH_MAX_BUFFER = 20 * 1024 * 1024;
const MINE_QUERY = "is:pr is:open author:@me archived:false";
const REVIEW_QUERY = "is:pr is:open review-requested:@me archived:false";

// What the service reads of a PR: its states, reviews, comments and review threads.
const PULL_REQUEST_FIELDS = `
  id number title url isDraft updatedAt mergeable reviewDecision headRefName
  repository { nameWithOwner }
  author { login }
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
// The panel's key file holds the header curl reads: "Authorization: <key>".
const AUTHORIZATION_HEADER = /^Authorization:\s*(\S+)/m;
const NO_FILE = "ENOENT";
const ISSUES_QUERY = `query($first: Int!) {
  viewer { assignedIssues(first: $first, orderBy: updatedAt, filter: { state: { type: { nin: ["completed", "canceled"] } } }) { nodes {
    id identifier title url branchName description priority updatedAt
    state { name type }
    team { key }
    labels(first: ${LINEAR_LABELS}) { nodes { name } }
    attachments(first: ${LINEAR_ATTACHMENTS}) { nodes { url creator { isMe } metadata } }
    comments(first: ${LINEAR_COMMENTS}, orderBy: createdAt) { nodes { id body createdAt user { name isMe } } }
  } } }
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
  linearSnapshot: join(BRAIN, "linear-snapshot.json"),
  linearKey: join(values.home, "linear-key"),
  verdicts: join(BRAIN, "verdicts.json"),
  skills: join(BRAIN, "skills.json"),
  status: join(BRAIN, "status.json"),
  requests: join(BRAIN, "requests"),
};

/** @typedef {import("../config.js").BrainConfig} BrainConfig */
/** @typedef {import("./watch.mjs").WatchedPullRequest} WatchedPullRequest */
/** @typedef {import("./watch.mjs").Snapshot} Snapshot */
/** @typedef {import("./watch-linear.mjs").IssueSnapshot} IssueSnapshot */
/** @typedef {import("./verdict.mjs").Verdict} Verdict */
/** @typedef {import("./verdict.mjs").SkillLists} SkillLists */

/** @param {unknown} value */
function print(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

/** @param {string} line */
const log = (line) => process.stdout.write(`${new Date().toISOString()} ${line}\n`);

const readConfig = async () => readBrainConfig(await readJson(paths.config));

// gh's flags for GraphQL variables: -F for numbers, -f for strings.
/** @param {Record<string, string | number>} variables */
const toVariableArgs = (variables) => Object.entries(variables).flatMap(([key, value]) => [typeof value === "number" ? "-F" : "-f", `${key}=${value}`]);

// One GraphQL call through the user's gh login. gh exits non-zero when the answer has any errors
// (a SAML-protected org, a deleted PR); the data for the rest is used and the errors logged.
// Only an answer with no data is a failure.
/** @param {{ config: BrainConfig, query: string, variables?: Record<string, string | number> }} params @returns {Promise<Record<string, any>>} */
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
async function fetchPullRequests(config) {
  const data = await runGraphql({ config, query: SEARCH_QUERY, variables: { mine: MINE_QUERY, review: REVIEW_QUERY, first: SEARCH_LIMIT } });
  const login = String(data.viewer?.login ?? "");
  if (!login) throw new Error("gh is not logged in: run gh auth login");
  const mine = toNodes(data.mine).map((node) => toWatchedPullRequest({ node, role: "author" }));
  const review = toNodes(data.review).map((node) => toWatchedPullRequest({ node, role: "reviewer" })).filter((pr) => !mine.some((m) => m.id === pr.id));
  return { login, prs: [...mine, ...review] };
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

// This check's Linear part. off: no key saved, so no Linear. failed: logged, and the last snapshot stays.
/** @param {string} at @returns {Promise<{ status: "off" | "failed" } | { status: "success", snapshot: IssueSnapshot }>} */
async function checkLinear(at) {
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
    const data = await runLinear({ key: read.key, query: ISSUES_QUERY, variables: { first: LINEAR_LIMIT } });
    /** @type {Record<string, any>[]} */
    const nodes = data.viewer?.assignedIssues?.nodes ?? [];
    const issues = nodes.filter((n) => n && typeof n.id === "string").map(toWatchedIssue);
    return { status: "success", snapshot: toIssueSnapshot({ issues, takenAt: at }) };
  } catch (error) {
    log(`Linear check failed: ${toMessage(error)}`);
    return { status: "failed" };
  }
}

// The model's verdict on one item, toolless; null when it can't give one (a timeout, no JSON): the
// Assist tab then shows the rules' reason, and the item waits before it is asked again.
/** @param {{ config: BrainConfig, prompt: string, ref: string, skillNames: string[] }} params */
async function judge({ config, prompt, ref, skillNames }) {
  try {
    const run = await runClaude({ claudePath: config.claudePath, model: config.model, tools: null, cwd: BRAIN, prompt, timeoutMs: VERDICT_TIMEOUT_MS });
    const verdict = run.isError ? null : parseVerdict({ text: run.text, skillNames });
    if (!verdict) log(`${ref}: no verdict from the model`);
    return verdict;
  } catch (error) {
    log(`${ref}: model failed: ${toMessage(error)}`);
    return null;
  }
}

// An item the model may judge: its key, its judge (model, rule line and skills offered) and how to
// ask about it. isUsed: Assist shows it or its row may take the model's pick; else nobody reads the verdict.
/** @typedef {{ id: string, version: string, judge: string, ref: string, skillNames: string[], isUsed: boolean, prompt: () => string }} JudgedItem */

// The items worth a verdict, most useful first: my PRs, then my issues, then my review requests.
/** @param {{ config: BrainConfig, snapshot: Snapshot, issues: IssueSnapshot | null, lists: SkillLists }} params @returns {JudgedItem[]} */
const getJudgedItems = ({ config, snapshot, issues, lists }) => {
  const prs = Object.values(snapshot.items);
  const login = snapshot.login;
  /** @param {import("./watch.mjs").SnapshotItem} item @returns {JudgedItem} */
  const fromPullRequest = (item) => {
    const skillChoice = getSkillChoice({ list: lists.github, situation: getGithubSituation({ pr: toPullRequestShape(item), login }) });
    const rule = config.rules.github;
    return {
      id: item.id, version: item.version, judge: getJudgeVersion({ model: config.model, rule, skillChoice }), ref: `${item.repo}#${item.number}`,
      skillNames: skillChoice?.names ?? [], isUsed: skillChoice !== null || hasAssistNeed({ item, login }),
      prompt: () => buildPullRequestPrompt({ item, rule, skillChoice }),
    };
  };
  /** @param {import("./watch-linear.mjs").IssueSnapshotItem} item @returns {JudgedItem} */
  const fromIssue = (item) => {
    const skillChoice = getSkillChoice({ list: lists.linear, situation: getLinearSituation(item) });
    const rule = config.rules.linear;
    return {
      id: item.id, version: item.version, judge: getJudgeVersion({ model: config.model, rule, skillChoice }), ref: item.identifier,
      skillNames: skillChoice?.names ?? [], isUsed: skillChoice !== null || isAssistIssue(item),
      prompt: () => buildIssuePrompt({ item, rule, skillChoice }),
    };
  };
  return [
    ...prs.filter((item) => item.role === "author").map(fromPullRequest),
    ...Object.values(issues?.items ?? {}).map(fromIssue),
    ...prs.filter((item) => item.role === "reviewer").map(fromPullRequest),
  ].filter((item) => item.isUsed);
};

// One check: read GitHub and Linear and write their snapshots, then a verdict per item whose version
// has none yet, at most a few per check. Linear off: its snapshot is emptied, so no issue of a
// removed key lingers. Returns how many items still wait for the model.
/** @param {{ config: BrainConfig, at: string }} params */
async function check({ config, at }) {
  const previous = readSnapshot(await readJson(paths.snapshot));
  const { login, prs } = await fetchPullRequests(config);
  const snapshot = toSnapshot({ prs, takenAt: at, login, previous });
  await writeJson(paths.snapshot, snapshot);
  const linear = await checkLinear(at);
  if (linear.status === "success") await writeJson(paths.linearSnapshot, linear.snapshot);
  if (linear.status === "off") await writeJson(paths.linearSnapshot, toIssueSnapshot({ issues: [], takenAt: at }));
  const items = Object.values(snapshot.items);
  log(`${items.filter((i) => i.role === "author").length} PRs of mine, ${items.filter((i) => i.role === "reviewer").length} review requests, Linear ${linear.status}`);

  // The issues judged: this check's, the last ones while Linear fails, none while it is off.
  const issues = linear.status === "success" ? linear.snapshot : readIssueSnapshot(await readJson(paths.linearSnapshot));
  const judged = getJudgedItems({ config, snapshot, issues, lists: readSkillLists(await readJson(paths.skills)) });
  const keys = new Set(judged.map(verdictKey));
  /** @param {Record<string, unknown>} record */
  const keepCurrent = (record) => Object.fromEntries(Object.entries(record).filter(([key]) => keys.has(key)));
  const saved = await readJson(paths.verdicts);
  const verdicts = keepCurrent(readVerdicts(saved));
  const failed = keepCurrent(readFailures(saved));
  const save = () => writeJson(paths.verdicts, { items: verdicts, failed });
  // No claude: the rules' reasons only, and nothing waits for the model.
  if (!config.claudePath) {
    await save();
    return { snapshot, linear: linear.status, waitingCount: 0 };
  }
  const work = pickWork({ items: judged, verdicts, failures: failed, now: Date.now() });
  for (const item of work.ask) {
    const key = verdictKey(item);
    const verdict = await judge({ config, prompt: item.prompt(), ref: item.ref, skillNames: item.skillNames });
    if (verdict) {
      verdicts[key] = { ...verdict, judge: item.judge };
      delete failed[key];
      log(`${item.ref}: ${verdict.isIgnored ? "ignored, " : ""}${verdict.reason}`);
    } else {
      failed[key] = { judge: item.judge, at: new Date().toISOString() };
    }
    await save();
  }
  await save();
  return { snapshot, linear: linear.status, waitingCount: work.waiting.length };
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
    const minutes = getCheckMinutes({ snapshot: result?.snapshot ?? null, waitingCount: result?.waitingCount ?? 0, settledMinutes: config.checkMinutes });
    const nextAt = Date.now() + minutes * MINUTE_MS;
    await writeStatus({ nextCheckAt: new Date(nextAt).toISOString() });
    while (Date.now() < nextAt) {
      await sleep(REQUEST_POLL_MS);
      if ((await takeRequests(paths.requests)).includes(CHECK_NOW)) break;
      if (!(await readConfig()).isOn) await stop();
    }
  }
}

// One check from the command line, whatever the switch says: what it read, as one JSON line.
async function checkOnce() {
  const at = new Date().toISOString();
  const result = await check({ config: await readConfig(), at });
  const items = Object.values(result.snapshot.items);
  print({
    status: "success", checkedAt: at, login: result.snapshot.login, linear: result.linear,
    pullRequests: items.filter((i) => i.role === "author").length, reviewRequests: items.filter((i) => i.role === "reviewer").length,
  });
}

try {
  switch (command) {
    case "run":
      await runService();
      break;
    case "check":
      await checkOnce();
      break;
    default:
      print({ status: "error", reason: "failed", message: `Unknown command ${command ?? "(none)"}` });
      process.exit(2);
  }
} catch (error) {
  print({ status: "error", reason: "failed", message: toMessage(error) });
  process.exit(1);
}
