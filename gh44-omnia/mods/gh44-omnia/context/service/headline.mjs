#!/usr/bin/env node
// Overview's headline: one short headless haiku run over the agent's last prompts, reply, tool calls
// and PR states (headline.js buildHeadlinePrompt), with no tools, MCP, settings or CLAUDE.md, in a fresh
// empty folder (removed after). The panel runs it only when the agent's task (its input's hash)
// changed (view.js tickHeadline); it prints one JSON line, saves the goal line to
// <home>/context/<key>.headline.json and logs the run's cost and tokens to headline-runs.jsonl.
//
//   headline.mjs --key <key> --hash <input hash> --input-file <home>/context/<name>.input.json --home <dir> [--claude <path>]
import { writeFile, readFile, appendFile, rename, mkdir, chmod, rm, mkdtemp } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { buildHeadlinePrompt, readHeadlineAnswer, readHeadlineUsage, isAgentKey } from "../state.js";
import { runClaude, takeInputFile } from "./claude.mjs";
import { toMessage } from "../../guards.js";

export const HEADLINE_MODEL = "claude-haiku-5-5";
const HEADLINE_TIMEOUT_MS = 30_000;
export const HEADLINE_ARGS = [
  "-p", "--output-format", "json", "--model", HEADLINE_MODEL, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
];
const HASH = /^[0-9a-f]{8}$/;
const HEADLINE_RUNS_FILE = "headline-runs.jsonl";
// The run log keeps this many runs: weeks of headlines, a few hundred KB at most. It is cut back
// only once it is this many runs over, so most runs just append.
const MAX_LOGGED_RUNS = 2000;
const TRIM_AFTER_RUNS = 200;

/** @param {unknown} list */
const toStrings = (list) => (Array.isArray(list) ? list.filter((item) => typeof item === "string") : []);

// The input file's JSON as a HeadlineInput; null when it is not one.
/** @param {string} text @returns {import("../state.js").HeadlineInput | null} */
function readInput(text) {
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object") return null;
    return {
      branch: typeof value.branch === "string" ? value.branch : null,
      ticket: typeof value.ticket === "string" ? value.ticket : null,
      prompts: toStrings(value.prompts),
      lastReply: String(value.lastReply ?? ""),
      tools: toStrings(value.tools),
      pullRequests: Array.isArray(value.pullRequests) ? value.pullRequests : [],
    };
  } catch {
    return null;
  }
}

/** @param {{ home: string, headline: import("../state.js").Headline }} params */
async function saveHeadline({ home, headline }) {
  const folder = join(home, "context");
  await mkdir(folder, { recursive: true });
  await chmod(folder, 0o700);
  const path = join(folder, `${headline.key}.headline.json`);
  await writeFileWhole(path, `${JSON.stringify(headline, null, 2)}\n`);
}

// To a temp file with a name of its own, then renamed: a reader never sees half a file.
/** @param {string} path @param {string} text */
async function writeFileWhole(path, text) {
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, text, { mode: 0o600 });
  await rename(temp, path);
}

// Appends one run to the log, so panels running at once each keep theirs; cut back to the newest
// runs once it grows TRIM_AFTER_RUNS over (a run appended during the cut can be lost).
/** @param {{ home: string, run: import("../state.js").HeadlineRun }} params */
async function logRun({ home, run }) {
  const path = join(home, "context", HEADLINE_RUNS_FILE);
  await appendFile(path, `${JSON.stringify(run)}\n`, { mode: 0o600 });
  const lines = (await readFile(path, "utf8")).split("\n").filter(Boolean);
  if (lines.length > MAX_LOGGED_RUNS + TRIM_AFTER_RUNS) await writeFileWhole(path, `${lines.slice(-MAX_LOGGED_RUNS).join("\n")}\n`);
}

async function main() {
  const { values } = parseArgs({
    options: { key: { type: "string" }, hash: { type: "string" }, "input-file": { type: "string" }, home: { type: "string" }, claude: { type: "string" } },
  });
  const key = values.key ?? "";
  const inputHash = values.hash ?? "";
  const text = await takeInputFile({ file: values["input-file"], home: values.home });
  const input = text === null ? null : readInput(text);
  if (!isAgentKey(key) || !HASH.test(inputHash) || !input || !values.home) return { status: "error", message: "--key, --hash, --input-file and --home are required" };
  const cwd = await mkdtemp(join(values.home, "context", "run-"));
  try {
    const run = await runClaude({ claude: values.claude ?? "claude", prompt: buildHeadlinePrompt(input), cwd, args: HEADLINE_ARGS, timeoutMs: HEADLINE_TIMEOUT_MS });
    const lines = run.isError || run.isTimedOut ? null : readHeadlineAnswer(run.text);
    const madeAt = new Date().toISOString();
    // Every run is logged, a failed one too: it may have cost something.
    await logRun({ home: values.home, run: { at: madeAt, key, status: lines ? "success" : "error", costUsd: run.costUsd, usage: readHeadlineUsage(run.usage) } });
    if (run.isTimedOut) return { status: "error", message: "The headline timed out" };
    if (!lines) return { status: "error", message: "Claude gave no headline" };
    const headline = { key, ...lines, inputHash, madeAt };
    await saveHeadline({ home: values.home, headline });
    return { status: "success", headline };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.stdout.write(`${JSON.stringify(await main())}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ status: "error", message: toMessage(error) })}\n`);
    process.exit(1);
  }
}
