// Headless Claude for the background services (On-call, Brain): `claude -p` with a prompt, its JSON answer.
// Runs under plain Node, so it does not import herdr.
import { spawn } from "node:child_process";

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
