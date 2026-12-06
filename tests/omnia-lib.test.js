import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BIN = fileURLToPath(new URL("../gh44-omnia/bin/", import.meta.url));
const LIB = join(BIN, "omnia-lib.sh");
const GIT_ENV = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" };

const tempDir = () => realpathSync(mkdtempSync(join(tmpdir(), "omnia-lib-")));

/** @param {{ script: string, appHome: string, cwd?: string }} params */
const runLib = ({ script, appHome, cwd }) =>
  spawnSync("bash", ["-c", `set -euo pipefail; source "${LIB}"; ${script}`], {
    cwd, encoding: "utf8", env: { ...process.env, ...GIT_ENV, HERDR_APP_HOME: appHome },
  });

/** @param {{ cwd: string, args: string[] }} params */
const git = ({ cwd, args }) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...GIT_ENV } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};

// origin with main and feature; repo cloned from it, with a local feature branch.
const makeRepos = () => {
  const root = tempDir();
  const origin = join(root, "origin");
  mkdirSync(origin);
  git({ cwd: origin, args: ["init", "-q", "-b", "main"] });
  git({ cwd: origin, args: ["commit", "-q", "--allow-empty", "-m", "one"] });
  git({ cwd: origin, args: ["branch", "feature"] });
  const repo = join(root, "repo");
  git({ cwd: root, args: ["clone", "-q", origin, repo] });
  git({ cwd: repo, args: ["branch", "feature", "origin/feature"] });
  const appHome = join(root, "app");
  mkdirSync(appHome);
  writeFileSync(join(appHome, "settings.json"), JSON.stringify({ worktrees: { directory: join(root, "worktrees") } }));
  return { root, origin, repo, appHome };
};

test("repo_dir fails on a folder that is not in a git repo", () => {
  const appHome = tempDir();
  const folder = tempDir();
  const r = runLib({ script: `repo_dir "${folder}"`, appHome, cwd: tempDir() });
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
});

test("repo_dir gives a repo's main checkout from a folder in it", () => {
  const { repo, appHome } = makeRepos();
  mkdirSync(join(repo, "sub"));
  const r = runLib({ script: `repo_dir "${join(repo, "sub")}"`, appHome });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), repo);
});

test("make_worktree fast-forwards a local branch that is behind origin", () => {
  const { origin, repo, appHome } = makeRepos();
  git({ cwd: origin, args: ["checkout", "-q", "feature"] });
  git({ cwd: origin, args: ["commit", "-q", "--allow-empty", "-m", "two"] });
  const head = git({ cwd: origin, args: ["rev-parse", "HEAD"] });
  const r = runLib({ script: `make_worktree "${repo}" feature`, appHome });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git({ cwd: repo, args: ["rev-parse", "feature"] }), head);
  assert.equal(git({ cwd: r.stdout.trim(), args: ["rev-parse", "HEAD"] }), head);
});

test("make_worktree keeps a local branch that has diverged from origin, and says so", () => {
  const { origin, repo, appHome } = makeRepos();
  git({ cwd: origin, args: ["checkout", "-q", "feature"] });
  git({ cwd: origin, args: ["commit", "-q", "--allow-empty", "-m", "theirs"] });
  git({ cwd: repo, args: ["checkout", "-q", "feature"] });
  git({ cwd: repo, args: ["commit", "-q", "--allow-empty", "-m", "mine"] });
  const mine = git({ cwd: repo, args: ["rev-parse", "HEAD"] });
  git({ cwd: repo, args: ["checkout", "-q", "main"] });
  const r = runLib({ script: `make_worktree "${repo}" feature`, appHome });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git({ cwd: repo, args: ["rev-parse", "feature"] }), mine);
  assert.match(r.stderr, /feature has diverged from origin\/feature: kept as is/);
});

test("make_worktree keeps a local branch that is ahead of origin, quietly", () => {
  const { repo, appHome } = makeRepos();
  git({ cwd: repo, args: ["checkout", "-q", "feature"] });
  git({ cwd: repo, args: ["commit", "-q", "--allow-empty", "-m", "mine"] });
  const mine = git({ cwd: repo, args: ["rev-parse", "HEAD"] });
  git({ cwd: repo, args: ["checkout", "-q", "main"] });
  const r = runLib({ script: `make_worktree "${repo}" feature`, appHome });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git({ cwd: repo, args: ["rev-parse", "feature"] }), mine);
  assert.doesNotMatch(r.stderr, /diverged/);
});

for (const [bin, option, env] of [
  ["omnia-child", "--folder", { HC_TERMINAL_ID: "t1" }],
  ["omnia-child", "--name", { HC_TERMINAL_ID: "t1" }],
  ["omnia-child", "--model", { HC_TERMINAL_ID: "t1" }],
  ["omnia-child", "--effort", { HC_TERMINAL_ID: "t1" }],
  ["omnia-work", "--repo", {}],
  ["omnia-work", "--branch", {}],
  ["omnia-work", "--pr", {}],
  ["omnia-work", "--linear", {}],
]) {
  test(`${bin} ${option} without a value fails with its message`, () => {
    const r = spawnSync("bash", [join(BIN, bin), option], { encoding: "utf8", env: { ...process.env, HERDR_APP_HOME: tempDir(), ...env } });
    assert.equal(r.status, 1);
    assert.equal(r.stderr, `${bin}: ${option} takes a value\n`);
  });
}

// hc as a function: ls lists the terminals, get gives each one's labels and parent.
const FAKE_HC = `hc() {
  case $1 in
    ls) echo '{"terminals":[{"address":"t1","state":"live"},{"address":"t2","state":"live"},{"address":"t3","state":"live"},{"address":"t4","state":"live"},{"address":"t5","state":"exited"}]}' ;;
    get) case $2 in
      t1) echo '{"address":"t1","parent":null,"labels":{}}' ;;
      t2) echo '{"address":"t2","parent":"t1","labels":{}}' ;;
      t3) echo '{"address":"t3","parent":null,"labels":{"omnia.lead":"t1"}}' ;;
      t4) echo '{"address":"t4","parent":"t1","labels":{"omnia.lead":"none"}}' ;;
      t5) echo '{"address":"t5","parent":"t1","labels":{}}' ;;
    esac ;;
  esac
}`;

test("team_of: hc children and agents dragged in, less those dragged out or ended", () => {
  const r = runLib({ script: `${FAKE_HC}; team_of t1`, appHome: tempDir() });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split("\n"), ["t2", "t3"]);
});

test("team_of: a terminal that leads nobody has no team", () => {
  const r = runLib({ script: `${FAKE_HC}; team_of t3`, appHome: tempDir() });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
});
