#!/usr/bin/env node
// The Context tab's AI gather: one headless `claude -p` run per click, in the agent's worktree, that
// reads Linear, GitHub and Slack about one ticket with read-only tools and sums it up. The panel
// runs it (context/client.js) and waits; it prints one JSON line and saves a finished gather to
// <home>/context/<ID>.json. A timeout or a broken answer saves nothing.
//
//   gather.mjs --id <ID> --cwd <worktree> --home <dir> [--claude <path>] [--title <title>] [--url <Linear URL>]
//              [--link <url>]... [--linear-count <n>] [--github-count <n>]
//
// <dir> is the Omnia mod's data folder (hub).
import { writeFile, rename, mkdir, chmod } from "node:fs/promises";
import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { readGatherBody, isTicketId } from "../state.js";

const MINUTE_MS = 60_000;
export const GATHER_MODEL = "haiku";
export const GATHER_TIMEOUT_MS = 3 * MINUTE_MS;
// After the timeout's SIGTERM, a group still running this long later gets SIGKILL.
const KILL_GRACE_MS = 5_000;
const TIMEOUT_MESSAGE = `The gather stopped after ${GATHER_TIMEOUT_MS / MINUTE_MS} minutes. Nothing was saved.`;

// Read-only tools: the repo's files, gh's read commands, and Linear's and Slack's read and search tools.
// No git: git log and git show can write a file (--output), and a prefix rule can't tell.
export const ALLOWED_TOOLS = [
  "Read", "Grep", "Glob", "ToolSearch",
  "Bash(gh pr view:*)", "Bash(gh pr list:*)", "Bash(gh pr diff:*)", "Bash(gh pr checks:*)",
  "Bash(gh issue view:*)", "Bash(gh issue list:*)", "Bash(gh search:*)",
  "mcp__claude_ai_Linear__get_issue", "mcp__claude_ai_Linear__list_issues", "mcp__claude_ai_Linear__list_comments",
  "mcp__claude_ai_Linear__get_attachment", "mcp__claude_ai_Linear__get_document", "mcp__claude_ai_Linear__list_documents",
  "mcp__claude_ai_Linear__get_project",
  "mcp__claude_ai_Slack__slack_search_public", "mcp__claude_ai_Slack__slack_search_public_and_private",
  "mcp__claude_ai_Slack__slack_search_channels", "mcp__claude_ai_Slack__slack_search_users",
  "mcp__claude_ai_Slack__slack_read_thread", "mcp__claude_ai_Slack__slack_read_channel", "mcp__claude_ai_Slack__slack_read_user_profile",
];
// Every write, denied by name: the allowed list alone does not stop what the person's or the repo's
// own settings allow (permissions.allow). Deny rules win over both. MCP names are the connectors' real
// tool names; a prefix like save_* is not a rule the CLI reads.
const LINEAR_WRITE_TOOLS = [
  "create_attachment", "create_attachment_from_upload", "create_initiative_label", "create_issue_label",
  "delete_attachment", "delete_comment", "delete_customer", "delete_customer_need", "delete_diff_comment", "delete_home_resource", "delete_status_update",
  "mark_notification", "merge_diff", "prepare_attachment_upload", "prepare_file_upload", "resolve_diff_thread",
  "restore_initiative_label", "restore_issue_label", "restore_project_label", "retire_initiative_label", "retire_issue_label", "retire_project_label",
  "save_comment", "save_customer", "save_customer_need", "save_diff_comment", "save_document", "save_home_pin", "save_home_section", "save_initiative",
  "save_initiative_label", "save_issue", "save_issue_label", "save_milestone", "save_project", "save_project_label", "save_release", "save_release_note",
  "save_status_update", "share_document", "share_issue", "submit_diff_review", "unshare_document", "unshare_issue", "update_diff",
];
const SLACK_WRITE_TOOLS = [
  "slack_send_message", "slack_send_message_draft", "slack_schedule_message", "slack_create_canvas", "slack_update_canvas", "slack_add_reaction",
];
export const DISALLOWED_TOOLS = [
  "Edit", "Write", "NotebookEdit",
  "Bash(gh pr comment:*)", "Bash(gh pr review:*)", "Bash(gh pr merge:*)", "Bash(gh pr edit:*)", "Bash(gh pr close:*)", "Bash(gh pr create:*)",
  "Bash(gh issue comment:*)", "Bash(gh issue edit:*)", "Bash(gh issue close:*)", "Bash(gh issue create:*)",
  // gh api can POST; the gather reads PRs and issues through gh pr and gh issue instead.
  "Bash(gh api:*)",
  "Bash(git push:*)", "Bash(git commit:*)", "Bash(git log:*)", "Bash(git show:*)",
  ...LINEAR_WRITE_TOOLS.map((tool) => `mcp__claude_ai_Linear__${tool}`),
  ...SLACK_WRITE_TOOLS.map((tool) => `mcp__claude_ai_Slack__${tool}`),
];

/** @typedef {import("../state.js").Gather} Gather */
/** @typedef {import("../state.js").SourceCounts} SourceCounts */
/** @typedef {{ text: string, isError: boolean, isTimedOut: boolean, costUsd: number | null }} GatherRun */
/** @typedef {{ status: "success", gather: Gather } | { status: "error", reason: "timeout" | "noAnswer" | "failed", message: string }} GatherOutcome */

// What the AI is asked: read every source about the ticket, then answer in one JSON block.
/** @param {{ id: string, title: string, url: string, links: string[] }} params */
export function buildGatherPrompt({ id, title, url, links }) {
  return [
    `Gather the context of ticket ${id}${title ? ` (${title})` : ""} for the engineer working on it. Change nothing: only read.`,
    "",
    "Read every source:",
    `1. Linear: the ticket ${id}${url ? ` (${url})` : ""}, its description, comments, parent, related tickets and attachments.`,
    `2. GitHub: the PRs, reviews, review comments and issues about ${id} in this repo (gh pr list --search ${id}, gh pr view --comments, gh issue list --search ${id}). git is not available.`,
    `3. Slack: search for ${id} and the ticket's title words; read the threads you find.`,
    ...(links.length ? ["", "Known links:", ...links.map((link) => `- ${link}`)] : []),
    "",
    "Then answer with a short note and, last, one ```json block in this shape:",
    "```json",
    "{",
    '  "summary": "3 to 5 sentences: what the ticket is about now, what changed, where it stands.",',
    '  "points": [{ "kind": "decided" | "open" | "risk", "text": "one sentence", "source": { "kind": "linear" | "github" | "slack", "label": "WEB-1, #123 or #channel", "url": "link" } }],',
    '  "nextStep": "the one next step for the engineer",',
    '  "links": [{ "kind": "linear" | "github" | "slack", "label": "short name", "url": "link" }]',
    "}",
    "```",
    "Points: decided = what was agreed, open = an open question, risk = what can go wrong. Each point names the source it came from.",
    "Links: every Slack thread, PR, issue and ticket you used.",
  ].join("\n");
}

// The JSON block at the end of the answer (else the whole answer as JSON), checked.
/** @param {string} text @returns {import("../state.js").GatherBody | null} */
export function parseGather(text) {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)];
  const raw = blocks.length ? blocks[blocks.length - 1][1] : text;
  try {
    return readGatherBody(JSON.parse(raw));
  } catch {
    return null;
  }
}

// What one run comes to: the gather to save, or why there is none.
/** @param {{ id: string, run: GatherRun, counts: SourceCounts, gatheredAt: string }} params @returns {GatherOutcome} */
export function toGatherOutcome({ id, run, counts, gatheredAt }) {
  if (run.isTimedOut) return { status: "error", reason: "timeout", message: TIMEOUT_MESSAGE };
  if (run.isError) return { status: "error", reason: "failed", message: "Claude returned an error. Nothing was saved." };
  const body = parseGather(run.text);
  if (!body) return { status: "error", reason: "noAnswer", message: "Claude gave no summary in the expected shape. Nothing was saved." };
  return { status: "success", gather: { id, gatheredAt, ...body, counts, costUsd: run.costUsd } };
}

// Headless claude with the read-only tools, in its own process group, stopped after GATHER_TIMEOUT_MS.
/** @param {{ claude: string, prompt: string, cwd: string }} params @returns {Promise<GatherRun>} */
function runClaude({ claude, prompt, cwd }) {
  return new Promise((resolve, reject) => {
    const args = ["-p", "--output-format", "json", "--model", GATHER_MODEL, "--allowedTools", ...ALLOWED_TOOLS, "--disallowedTools", ...DISALLOWED_TOOLS];
    const child = spawn(claude, args, { cwd, stdio: ["pipe", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    let isTimedOut = false;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let killTimer = null;
    // The whole group, so the tools claude started stop too.
    /** @param {"SIGTERM" | "SIGKILL"} signal */
    const stopGroup = (signal) => {
      try {
        if (child.pid) process.kill(-child.pid, signal);
      } catch {
        child.kill(signal);
      }
    };
    const timer = setTimeout(() => {
      isTimedOut = true;
      stopGroup("SIGTERM");
      killTimer = setTimeout(() => stopGroup("SIGKILL"), KILL_GRACE_MS);
    }, GATHER_TIMEOUT_MS);
    const clearTimers = () => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
    };
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => { clearTimers(); reject(error); });
    // A timed-out run reads as a timeout, whichever signal ended it.
    child.on("close", (code) => {
      clearTimers();
      if (isTimedOut) {
        resolve({ text: "", isError: true, isTimedOut: true, costUsd: null });
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        resolve({ text: String(parsed.result ?? ""), isError: parsed.is_error === true, isTimedOut: false, costUsd: typeof parsed.total_cost_usd === "number" ? parsed.total_cost_usd : null });
      } catch {
        reject(new Error(`claude exited ${code}: ${(stderr || stdout).trim().slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

// Written to a temp file first, so the panel never reads half a file. The folder is the user's alone.
/** @param {{ home: string, gather: Gather }} params */
async function saveGather({ home, gather }) {
  const folder = join(home, "context");
  await mkdir(folder, { recursive: true });
  await chmod(folder, 0o700);
  const path = join(folder, `${gather.id}.json`);
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(gather, null, 2)}\n`, { mode: 0o600 });
  await rename(temp, path);
}

/** @param {string | undefined} value */
const toCount = (value) => (value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));

async function main() {
  const { values } = parseArgs({
    options: {
      id: { type: "string" }, cwd: { type: "string" }, home: { type: "string" }, claude: { type: "string" },
      title: { type: "string" }, url: { type: "string" }, link: { type: "string", multiple: true },
      "linear-count": { type: "string" }, "github-count": { type: "string" },
    },
  });
  const id = values.id ?? "";
  // Anything but a ticket ID never becomes a file name.
  if (!isTicketId(id) || !values.cwd || !values.home) return { status: "error", reason: "failed", message: "--id, --cwd and --home are required" };
  const prompt = buildGatherPrompt({ id, title: values.title ?? "", url: values.url ?? "", links: values.link ?? [] });
  const run = await runClaude({ claude: values.claude ?? "claude", prompt, cwd: values.cwd });
  const outcome = toGatherOutcome({
    id, run, gatheredAt: new Date().toISOString(),
    counts: { linear: toCount(values["linear-count"]), github: toCount(values["github-count"]) },
  });
  if (outcome.status === "success") await saveGather({ home: values.home, gather: outcome.gather });
  return outcome;
}

// Run as a script, not when the tests import it. argv[1] goes through realpath: Herdr starts it
// through the symlinked mod folder, while import.meta.url is already resolved.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.stdout.write(`${JSON.stringify(await main())}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ status: "error", reason: "failed", message: error instanceof Error ? error.message : String(error) })}\n`);
    process.exit(1);
  }
}
