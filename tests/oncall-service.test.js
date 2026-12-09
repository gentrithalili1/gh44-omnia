import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from "node:fs";
import { tmpdir, constants } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SERVICE = fileURLToPath(new URL("../gh44-omnia/mods/gh44-omnia/oncall/service/main.mjs", import.meta.url));
const WAIT_MS = 5_000;
const POLL_MS = 50;

/** @param {() => boolean} isDone */
async function waitFor(isDone) {
  const until = Date.now() + WAIT_MS;
  while (!isDone()) {
    if (Date.now() > until) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** @param {number} pid */
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test("a one-shot command stopped by SIGTERM stops its claude run too", async () => {
  const home = mkdtempSync(join(tmpdir(), "oncall-service-"));
  const repo = join(home, "repo");
  const pidFile = join(home, "claude.pid");
  const fakeClaude = join(home, "claude");
  mkdirSync(join(home, "oncall"), { recursive: true });
  mkdirSync(repo);
  // Writes its pid, then sleeps as the same process, so the pid is the run's.
  writeFileSync(fakeClaude, `#!/bin/sh\necho $$ > "${pidFile}"\nexec sleep 30\n`);
  chmodSync(fakeClaude, 0o755);
  writeFileSync(join(home, "oncall", "config.json"), JSON.stringify({ codeFolder: repo, claudePath: fakeClaude }));
  let claudePid = 0;
  try {
    const service = spawn(process.execPath, [SERVICE, "scan", "--home", home], { stdio: "ignore" });
    const exited = new Promise((resolve) => service.on("exit", (code, signal) => resolve({ code, signal })));
    await waitFor(() => existsSync(pidFile) && readFileSync(pidFile, "utf8").trim() !== "");
    claudePid = Number(readFileSync(pidFile, "utf8").trim());
    assert.ok(isAlive(claudePid));
    service.kill("SIGTERM");
    assert.deepEqual(await exited, { code: 128 + constants.signals.SIGTERM, signal: null });
    await waitFor(() => !isAlive(claudePid));
  } finally {
    if (claudePid && isAlive(claudePid)) process.kill(claudePid, "SIGKILL");
    rmSync(home, { recursive: true, force: true });
  }
});
