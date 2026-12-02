// Headless Claude for the background services (On-call, Brain): `claude -p` with a prompt, its JSON answer.
// Runs under plain Node, so it does not import herdr.
import { spawn, execFile } from "node:child_process";

const MINUTE_MS = 60_000;

/** @typedef {{ sessionId: string, text: string, isError: boolean, costUsd: number | null }} ClaudeRun */
// The tools claude may and may not use; null runs it with no tools at all.
/** @typedef {{ allowed: string[], disallowed: string[] } | null} ClaudeTools */

// timeoutMs: claude is stopped after this long, and the run fails.
/**
 * @param {{ claudePath: string | null, model: string, tools: ClaudeTools, cwd: string, prompt: string, timeoutMs: number }} params
 * @returns {Promise<ClaudeRun>}
 */
export function runClaude({ claudePath, model, tools, cwd, prompt, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const toolArgs = tools ? ["--allowedTools", ...tools.allowed, "--disallowedTools", ...tools.disallowed] : ["--tools", ""];
    const args = ["-p", "--output-format", "json", "--model", model, ...toolArgs];
    // Its own process group, so nothing claude signals on exit reaches the service.
    const child = spawn(claudePath ?? "claude", args, { cwd, stdio: ["pipe", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (signal) {
        reject(new Error(`claude stopped after ${timeoutMs / MINUTE_MS} minutes`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        resolve({ sessionId: String(parsed.session_id ?? ""), text: String(parsed.result ?? ""), isError: parsed.is_error === true, costUsd: typeof parsed.total_cost_usd === "number" ? parsed.total_cost_usd : null });
      } catch {
        reject(new Error(`claude exited ${code}: ${(stderr || stdout).trim().slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

const LIST_TIMEOUT_MS = 60_000;

// The tool-name prefix of each MCP server claude has (`claude mcp list`): "claude.ai Slack" is
// mcp__claude_ai_Slack. Rejects when claude can't list them.
/** @param {{ claudePath: string | null, cwd: string }} params @returns {Promise<string[]>} */
export function listMcpServers({ claudePath, cwd }) {
  return new Promise((resolve, reject) => {
    execFile(claudePath ?? "claude", ["mcp", "list"], { cwd, timeout: LIST_TIMEOUT_MS }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(readMcpList(stdout));
    });
  });
}

// `claude mcp list` lines ("claude.ai Slack: https://… - ✔ Connected") as tool-name prefixes.
/** @param {string} stdout @returns {string[]} */
export const readMcpList = (stdout) => stdout.split("\n")
  .map((line) => line.match(/^(.+?): \S/)?.[1]?.trim() ?? "")
  .filter((name) => name && !/^checking\b/i.test(name))
  .map((name) => `mcp__${name.replace(/[^\w-]/g, "_")}`);

// One tool call of a run and the tool's raw answer, as claude saw it (not the model's retelling).
/** @typedef {{ name: string, input: Record<string, any>, result: string, isError: boolean }} ClaudeToolCall */

// The text of a tool_result's content: a string, or text blocks.
/** @param {unknown} content @returns {string} */
const toResultText = (content) => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((block) => (block?.type === "text" && typeof block.text === "string" ? block.text : "")).join("");
};

// claude's stream-json lines read back: each tool call with its answer, the final text and the cost.
/** @param {string} stdout @returns {{ calls: ClaudeToolCall[], text: string, isError: boolean, costUsd: number | null } | null} */
export function readToolStream(stdout) {
  /** @type {Map<string, { name: string, input: Record<string, any> }>} */
  const uses = new Map();
  /** @type {ClaudeToolCall[]} */
  const calls = [];
  /** @type {{ text: string, isError: boolean, costUsd: number | null } | null} */
  let end = null;
  for (const line of stdout.split("\n")) {
    /** @type {Record<string, any> | null} */
    let event = null;
    try {
      event = line.trim() ? JSON.parse(line) : null;
    } catch {
      continue;
    }
    if (!event) continue;
    const blocks = Array.isArray(event.message?.content) ? event.message.content : [];
    if (event.type === "assistant") {
      for (const b of blocks) if (b?.type === "tool_use") uses.set(String(b.id), { name: String(b.name), input: b.input && typeof b.input === "object" ? b.input : {} });
    } else if (event.type === "user") {
      for (const b of blocks) {
        const use = b?.type === "tool_result" ? uses.get(String(b.tool_use_id)) : undefined;
        if (use) calls.push({ ...use, result: toResultText(b.content), isError: b.is_error === true });
      }
    } else if (event.type === "result") {
      end = { text: String(event.result ?? ""), isError: event.is_error === true, costUsd: typeof event.total_cost_usd === "number" ? event.total_cost_usd : null };
    }
  }
  return end ? { calls, ...end } : null;
}

// `claude -p` allowed only `allowedTools` (MCP tools), with no built-in tool but ToolSearch, which
// loads them; `disallowedTools` (a tool, or a whole server by its prefix) are refused even when the
// user's settings allow them. The default permission mode, so a permissive one in the settings does
// not apply, and a few turns at most. Read as a stream: the tools' raw answers come back, so the
// caller parses what the tool said instead of trusting the model to copy it.
/**
 * @param {{ claudePath: string | null, model: string, allowedTools: string[], disallowedTools: string[], maxTurns: number, cwd: string, prompt: string, timeoutMs: number }} params
 * @returns {Promise<{ calls: ClaudeToolCall[], text: string, isError: boolean, costUsd: number | null }>}
 */
export function runClaudeTools({ claudePath, model, allowedTools, disallowedTools, maxTurns, cwd, prompt, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const args = ["-p", "--output-format", "stream-json", "--verbose", "--model", model, "--permission-mode", "default", "--max-turns", String(maxTurns),
      "--tools", "ToolSearch", "--allowedTools", ...allowedTools, "--disallowedTools", ...disallowedTools];
    const child = spawn(claudePath ?? "claude", args, { cwd, stdio: ["pipe", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (signal) {
        reject(new Error(`claude stopped after ${timeoutMs / MINUTE_MS} minutes`));
        return;
      }
      const read = readToolStream(stdout);
      if (read) resolve(read);
      else reject(new Error(`claude exited ${code}: ${(stderr || stdout).trim().slice(0, 300)}`));
    });
    child.stdin.end(prompt);
  });
}
