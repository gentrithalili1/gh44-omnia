import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync, realpathSync } from "node:fs";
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

// A Sentry stand-in on localhost: one regressed issue (so it goes to the AI), and an empty latest event.
async function startFakeSentry() {
  const server = createServer((req, res) => {
    const isList = /\/organizations\/acme\/issues\/\?/.test(req.url ?? "");
    const body = isList
      ? [{ id: "42", shortId: "WEB-42", title: "TypeError: x is undefined", substatus: "regressed", project: { slug: "web" }, permalink: "https://sentry.example/42", count: 9, userCount: 4, firstSeen: "2026-01-01T00:00:00Z", lastSeen: new Date().toISOString() }]
      : {};
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(null)));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  return { url: `http://127.0.0.1:${address.port}`, close: () => new Promise((resolve) => server.close(() => resolve(null))) };
}

// Runs the service once with a fake claude that records its args and prompt; stops it after the
// first triage run. HOME is the temp folder, so no real ~/.claude/skills is found.
/** @param {{ triageSkill?: string, repoSkill?: { name: string, text: string } }} params */
async function runOneTriage({ triageSkill, repoSkill }) {
  const home = mkdtempSync(join(tmpdir(), "oncall-skill-"));
  const repo = join(home, "repo");
  const argsFile = join(home, "claude.args");
  const promptFile = join(home, "claude.prompt");
  const doneFile = join(home, "claude.done");
  const fakeClaude = join(home, "claude");
  mkdirSync(join(home, "oncall"), { recursive: true });
  mkdirSync(repo);
  execFileSync("git", ["init", "-q"], { cwd: repo });
  if (repoSkill) {
    mkdirSync(join(repo, ".claude", "skills", repoSkill.name), { recursive: true });
    writeFileSync(join(repo, ".claude", "skills", repoSkill.name, "SKILL.md"), repoSkill.text);
  }
  const verdict = 'ONCALL_VERDICT {\\"severity\\":\\"low\\",\\"matches\\":false,\\"owner\\":\\"mine\\",\\"rule\\":\\"\\",\\"summary\\":\\"ok\\"}';
  writeFileSync(fakeClaude, `#!/bin/sh\nprintf '%s\\0' "$@" > "${argsFile}"\ncat > "${promptFile}"\necho '{"session_id":"s1","result":"${verdict}"}'\ntouch "${doneFile}"\n`);
  chmodSync(fakeClaude, 0o755);
  const sentry = await startFakeSentry();
  writeFileSync(join(home, "sentry-token"), "token");
  writeFileSync(join(home, "oncall", "config.json"), JSON.stringify({
    isOn: true, org: { slug: "acme", name: "Acme", apiUrl: sentry.url }, projects: [{ id: "1", slug: "web" }],
    codeFolder: repo, claudePath: fakeClaude, ...(triageSkill ? { triageSkill } : {}),
  }));
  try {
    const service = spawn(process.execPath, [SERVICE, "run", "--home", home], { stdio: "ignore", env: { ...process.env, HOME: home } });
    const exited = new Promise((resolve) => service.on("exit", () => resolve(null)));
    try {
      await waitFor(() => existsSync(doneFile));
    } finally {
      service.kill("SIGTERM");
      await exited;
    }
    const args = readFileSync(argsFile, "utf8").split("\0").slice(0, -1);
    return { args, prompt: readFileSync(promptFile, "utf8"), repo: realpathSync(repo) };
  } finally {
    await sentry.close();
    rmSync(home, { recursive: true, force: true });
  }
}

/** @param {string[]} args @param {string} flag */
const flagValue = (args, flag) => args[args.indexOf(flag) + 1];

test("the built-in triage skill goes into the prompt from its SKILL.md, and the run stays restricted", async () => {
  const { args, prompt } = await runOneTriage({});
  assert.ok(prompt.startsWith("# On-call triage"));
  assert.doesNotMatch(prompt, /^name: oncall-triage/m);
  assert.match(prompt, /Short id: WEB-42/);
  assert.ok(args.includes("--restricted"));
  assert.ok(!flagValue(args, "--tools").split(",").includes("Skill"));
  assert.ok(!args.includes("--add-dir"));
});

test("a picked skill found in the repo is inlined from its SKILL.md, its folder added, and the run stays restricted", async () => {
  const text = "---\nname: team-triage\ndescription: x\n---\n# Team triage\n\nLook at the team's checkout code first.\n";
  const { args, prompt, repo } = await runOneTriage({ triageSkill: "team-triage", repoSkill: { name: "team-triage", text } });
  assert.ok(prompt.startsWith("# Team triage\n\nLook at the team's checkout code first."));
  assert.doesNotMatch(prompt, /^name: team-triage/m);
  assert.ok(args.includes("--restricted"));
  assert.ok(!flagValue(args, "--tools").split(",").includes("Skill"));
  // git prints the repo's real path (macOS: /private/var for /var).
  assert.equal(flagValue(args, "--add-dir"), join(repo, ".claude", "skills", "team-triage"));
});

test("a picked skill not on disk falls back to the Skill tool: no --restricted, hooks still off", async () => {
  const { args, prompt } = await runOneTriage({ triageSkill: "plugin-only-triage" });
  assert.ok(!prompt.startsWith("# "));
  assert.ok(!args.includes("--restricted"));
  assert.ok(flagValue(args, "--tools").split(",").includes("Skill"));
  assert.ok(flagValue(args, "--allowedTools").split(",").includes("Skill"));
  assert.deepEqual(JSON.parse(flagValue(args, "--settings")), { disableAllHooks: true });
  assert.ok(!args.includes("--add-dir"));
});
