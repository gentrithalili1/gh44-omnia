#!/usr/bin/env node
// Overview's headline: one short headless haiku run over the agent's last prompts, reply, tool calls
// and PR states (state.js buildHeadlinePrompt), with no tools, MCP, settings or CLAUDE.md, in a fresh
// empty folder (removed after). The panel runs it only when the input's hash changed (view.js); it
// prints one JSON line and saves the line to <home>/context/<key>.headline.json.
//
//   headline.mjs --key <key> --hash <input hash> --input-file <home>/context/<name>.input.json --home <dir> [--claude <path>]
import { writeFile, rename, mkdir, chmod, rm, mkdtemp } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { buildHeadlinePrompt, readHeadlineAnswer, isSummaryKey } from "../state.js";
import { runClaude, takeInputFile } from "./gather.mjs";

export const HEADLINE_MODEL = "claude-haiku-5-5";
const HEADLINE_TIMEOUT_MS = 30_000;
export const HEADLINE_ARGS = [
  "-p", "--output-format", "json", "--model", HEADLINE_MODEL, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
];
const HASH = /^[0-9a-f]{8}$/;

/** @param {unknown} list */
const toStrings = (list) => (Array.isArray(list) ? list.filter((item) => typeof item === "string") : []);

/** @type {import("../state.js").HeadlineInput["status"][]} */
const HEADLINE_STATUSES = ["working", "blocked", "done", "idle"];

// The input file's JSON as a HeadlineInput; null when it is not one.
/** @param {string} text @returns {import("../state.js").HeadlineInput | null} */
function readInput(text) {
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object") return null;
    return {
      status: HEADLINE_STATUSES.find((status) => status === value.status) ?? "none",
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
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(headline, null, 2)}\n`, { mode: 0o600 });
  await rename(temp, path);
}

async function main() {
  const { values } = parseArgs({
    options: { key: { type: "string" }, hash: { type: "string" }, "input-file": { type: "string" }, home: { type: "string" }, claude: { type: "string" } },
  });
  const key = values.key ?? "";
  const inputHash = values.hash ?? "";
  const text = await takeInputFile({ file: values["input-file"], home: values.home });
  const input = text === null ? null : readInput(text);
  if (!isSummaryKey(key) || !HASH.test(inputHash) || !input || !values.home) return { status: "error", message: "--key, --hash, --input-file and --home are required" };
  const cwd = await mkdtemp(join(values.home, "context", "run-"));
  try {
    const run = await runClaude({ claude: values.claude ?? "claude", prompt: buildHeadlinePrompt(input), cwd, args: HEADLINE_ARGS, timeoutMs: HEADLINE_TIMEOUT_MS });
    if (run.isTimedOut) return { status: "error", message: "The headline timed out" };
    const line = run.isError ? null : readHeadlineAnswer(run.text);
    if (!line) return { status: "error", message: "Claude gave no headline" };
    const headline = { key, text: line, inputHash, madeAt: new Date().toISOString() };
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
    process.stdout.write(`${JSON.stringify({ status: "error", message: error instanceof Error ? error.message : String(error) })}\n`);
    process.exit(1);
  }
}
