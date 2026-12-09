// Headless claude for the Overview's headline (headline.mjs) and the On-call service: one `claude -p` run with the caller's
// args, in its own process group, stopped after a timeout; and the input file the panel writes for it.
import { readFile, rm, realpath } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join, dirname, basename } from "node:path";

// After the timeout's SIGTERM, a group still running this long later gets SIGKILL.
const KILL_GRACE_MS = 5_000;
const INPUT_FILE = /^[A-Za-z0-9-]+\.input\.json$/;

/** @typedef {{ sessionId: string, text: string, isError: boolean, isTimedOut: boolean, costUsd: number | null, usage: unknown }} ClaudeRun */

// Each live run's group stopper, so a service that stops can take its runs with it.
/** @type {Set<(signal: "SIGTERM" | "SIGKILL") => void>} */
const running = new Set();

// SIGKILL to every live run's group: the caller is about to exit and can't wait for a grace.
export function stopRunningClaude() {
  for (const stopGroup of running) stopGroup("SIGKILL");
  running.clear();
}

// Headless claude with the given args, in its own process group, stopped after timeoutMs.
/** @param {{ claude: string, prompt: string, cwd: string, args: string[], timeoutMs: number }} params @returns {Promise<ClaudeRun>} */
export function runClaude({ claude, prompt, cwd, args, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawn(claude, args, { cwd, stdio: ["pipe", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    let isTimedOut = false;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let killTimer = null;
    // The whole group, so anything claude started stops too.
    /** @param {"SIGTERM" | "SIGKILL"} signal */
    const stopGroup = (signal) => {
      try {
        if (child.pid) process.kill(-child.pid, signal);
      } catch {
        child.kill(signal);
      }
    };
    running.add(stopGroup);
    const timer = setTimeout(() => {
      isTimedOut = true;
      stopGroup("SIGTERM");
      killTimer = setTimeout(() => stopGroup("SIGKILL"), KILL_GRACE_MS);
    }, timeoutMs);
    // Once timed out, the SIGKILL still comes after the grace: claude may exit first and leave its group running.
    const clearTimers = () => {
      running.delete(stopGroup);
      clearTimeout(timer);
      if (killTimer && !isTimedOut) clearTimeout(killTimer);
    };
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => { clearTimers(); reject(error); });
    // A timed-out run reads as a timeout, whichever signal ended it.
    child.on("close", (code) => {
      clearTimers();
      if (isTimedOut) {
        resolve({ sessionId: "", text: "", isError: true, isTimedOut: true, costUsd: null, usage: null });
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        resolve({
          sessionId: String(parsed.session_id ?? ""), text: String(parsed.result ?? ""), isError: parsed.is_error === true, isTimedOut: false,
          costUsd: typeof parsed.total_cost_usd === "number" ? parsed.total_cost_usd : null, usage: parsed.usage ?? null,
        });
      } catch {
        reject(new Error(`claude exited ${code}: ${(stderr || stdout).trim().slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

// The input file, only inside <home>/context and named <name>.input.json; read, then removed. null:
// not such a file (left as it is).
/** @param {{ file: string | undefined, home: string | undefined }} params @returns {Promise<string | null>} */
export async function takeInputFile({ file, home }) {
  if (!file || !home || !INPUT_FILE.test(basename(file))) return null;
  try {
    if ((await realpath(dirname(file))) !== (await realpath(join(home, "context")))) return null;
  } catch {
    return null;
  }
  try {
    return await readFile(file, "utf8");
  } finally {
    await rm(file, { force: true });
  }
}
