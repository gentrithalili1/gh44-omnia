import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BIN = fileURLToPath(new URL("../gh44-omnia/bin/", import.meta.url));

// hc stub: `run` logs its arguments and starts t9.
const HC_STUB = `#!/usr/bin/env bash
case $1 in
  run) shift; printf 'run\\t%s\\n' "$*" >> "$HOME/calls.log"; echo '{"address":"t9"}' ;;
esac
`;

// A home with the hc stub and a git repo to start in.
const makeHome = () => {
  const home = mkdtempSync(join(tmpdir(), "omnia-work-"));
  const localBin = join(home, ".local", "bin");
  mkdirSync(localBin, { recursive: true });
  writeFileSync(join(localBin, "hc"), HC_STUB);
  chmodSync(join(localBin, "hc"), 0o755);
  const repo = join(home, "repo");
  mkdirSync(repo);
  spawnSync("git", ["init", "-q", repo]);
  return { home, repo };
};

const runWork = ({ home, args }) => {
  const r = spawnSync("bash", [join(BIN, "omnia-work"), ...args], {
    cwd: home, encoding: "utf8", env: { ...process.env, HOME: home, HERDR_APP_HOME: join(home, "app") },
  });
  const log = join(home, "calls.log");
  return { ...r, calls: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [] };
};

test("--label puts each label on Claude's terminal, next to the new space's own", () => {
  const { home, repo } = makeHome();
  const r = runWork({ home, args: ["--repo", repo, "--no-worktree", "--label", "omnia.start=n1", "--label", "omnia.name=Fix the recipe", "--", "fix it"] });
  assert.equal(r.status, 0, r.stderr);
  const run = r.calls.find((c) => c.startsWith("run\t")) ?? "";
  assert.match(run, /--label herdr\.space=sp[0-9a-f]+ --label herdr\.tab=tb[0-9a-f]+ --label omnia\.start=n1 --label omnia\.name=Fix the recipe -- claude/);
});

test("--label with --lead keeps the lead's role label too", () => {
  const { home, repo } = makeHome();
  const r = runWork({ home, args: ["--repo", repo, "--no-worktree", "--lead", "--label", "omnia.start=n2", "--", "lead it"] });
  assert.equal(r.status, 0, r.stderr);
  const run = r.calls.find((c) => c.startsWith("run\t")) ?? "";
  assert.ok(run.includes("--label omnia.start=n2"), run);
  assert.ok(run.includes("--label omnia.role=lead"), run);
});

test("--label without key=value fails with its message", () => {
  const { home, repo } = makeHome();
  const r = runWork({ home, args: ["--repo", repo, "--label", "nokey", "--", "x"] });
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "omnia-work: --label takes key=value, not nokey\n");
});

test("--label without a value fails with its message", () => {
  const r = runWork({ home: makeHome().home, args: ["--label"] });
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "omnia-work: --label takes a value\n");
});

test("--help names the --label option, so Desk can tell an install that has it", () => {
  const r = runWork({ home: makeHome().home, args: ["--help"] });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /--label <k=v>/);
});

test("--model and --effort go to Claude, before its first message; without them Claude's settings decide", () => {
  const { home, repo } = makeHome();
  const r = runWork({ home, args: ["--repo", repo, "--no-worktree", "--model", "opus", "--effort", "high", "--", "fix it"] });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.calls.find((c) => c.startsWith("run\t")) ?? "", /-- claude --permission-mode auto --model opus --effort high -- fix it$/);
  const plain = makeHome();
  const p = runWork({ home: plain.home, args: ["--repo", plain.repo, "--no-worktree", "--", "fix it"] });
  assert.match(p.calls.find((c) => c.startsWith("run\t")) ?? "", /-- claude --permission-mode auto -- fix it$/);
  assert.match(runWork({ home, args: ["--help"] }).stdout, /--model/);
});
