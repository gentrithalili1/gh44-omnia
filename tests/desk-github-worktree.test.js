import { after, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Real git on throwaway repos: only Herdr and gh are stand-ins.
const TOP = realpathSync(mkdtempSync(join(tmpdir(), "desk-github-worktree-")));
after(() => rmSync(TOP, { recursive: true, force: true }));
const ENV = {
  ...process.env, HOME: TOP, GIT_CONFIG_GLOBAL: join(TOP, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
};
writeFileSync(ENV.GIT_CONFIG_GLOBAL, "[init]\n\tdefaultBranch = main\n");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const state = { heads: {}, calls: [], fail: null, home: TOP };
globalThis.__wt = state;
state.exec = (cmd, args, { cwd, on, timeout } = {}) => {
  state.calls.push([cmd, ...args]);
  if (state.hang?.(args)) return Promise.reject(new Error(`timed out after ${timeout}`));
  if (cmd === "gh") return Promise.resolve({ code: 0, stdout: JSON.stringify(state.heads[args[2]]), stderr: "" });
  if (state.fail?.(args)) return Promise.resolve({ code: 128, stdout: "", stderr: "hint: x\nfatal: disk full" });
  assert.ok(!on);
  return new Promise((done) => execFile(cmd, args, { cwd, env: ENV }, (e, stdout, stderr) => done({ code: e ? Number(e.code) || 1 : 0, stdout, stderr })));
};
const NAMES = "agents appHome checking closeOverlay focused hc home keys layout layoutOptions nextCommand notify openOverlay panes pickFiles pickFolder props readTextFile run setShared settings shared spaces terminals theme updates writeTextFile".split(" ");
const OWN = { home: "() => globalThis.__wt.home", appHome: '() => "/app"', checking: "() => false", readTextFile: "async () => null" };
const HERDR = `export const exec = (...a) => globalThis.__wt.exec(...a);${NAMES.map((n) => `export const ${n} = ${OWN[n] ?? "() => null"};`).join("")}`;
registerHooks({ resolve: (s, c, next) => (s === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(s, c)) });
const { preparePrFolder, prepareReviewFolder } = await import("../gh44-omnia/mods/gh44-desk/io/githubWorktree.js");

let made = 0;
// origin o/shop with main and feat/x, a fork ann/shop with fix/y, and the person's clone of origin on main.
const setUp = () => {
  const top = join(TOP, `case-${made += 1}`);
  const [origin, fork, dev, main] = ["o/shop.git", "ann/shop.git", "dev", "code/shop"].map((p) => join(top, p));
  mkdirSync(origin, { recursive: true });
  git(origin, "init", "-q", "--bare");
  git(top, "clone", "-q", origin, dev);
  const commit = (branch, file) => {
    writeFileSync(join(dev, file), file);
    git(dev, "add", file);
    git(dev, "commit", "-qm", file);
    git(dev, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
    return git(dev, "rev-parse", "HEAD");
  };
  commit("main", "a");
  git(top, "clone", "-q", "--bare", origin, fork);
  git(top, "clone", "-q", origin, main);
  git(dev, "checkout", "-qb", "feat/x");
  const x = commit("feat/x", "x");
  git(dev, "checkout", "-q", "-b", "fix/y", "origin/main");
  writeFileSync(join(dev, "y"), "y");
  git(dev, "add", "y");
  git(dev, "commit", "-qm", "y");
  git(dev, "push", "-q", fork, "HEAD:refs/heads/fix/y");
  const y = git(dev, "rev-parse", "HEAD");
  git(dev, "checkout", "-q", "feat/x");
  state.home = join(top, "home");
  state.calls = [];
  state.fail = null;
  state.hang = null;
  const url = `https://github.com/o/shop/pull/${made}`;
  const prepare = ({ branch = "feat/x", oid = x, fork: isFork = false, spaces = [], onSleep = () => {}, onStep } = {}) => {
    state.heads[url] = { headRefName: branch, headRefOid: oid, isCrossRepository: isFork, headRepository: { name: "shop" }, headRepositoryOwner: { login: isFork ? "ann" : "o" } };
    return preparePrFolder({ onStep, pr: { url, branch, isFork }, repo: { repo: "o/shop", spaces: [{ id: "s1", folder: main, machine: null, branch: "main", isLinked: false }, ...spaces] }, cx: { sleep: () => { onSleep(); return new Promise((r) => setTimeout(r, 5)); } } });
  };
  // Everything a failed start must leave as it was.
  const look = () => ({
    head: git(main, "rev-parse", "--symbolic-full-name", "HEAD"), refs: git(main, "for-each-ref", "refs/heads", "--format=%(refname) %(objectname)"), status: git(main, "status", "--porcelain"),
    trees: git(main, "worktree", "list"), config: git(main, "config", "--local", "--list"),
    folders: existsSync(join(state.home, ".herdr/worktrees/shop")) ? readdirSync(join(state.home, ".herdr/worktrees/shop")) : [],
  });
  // Someone else's PR 7 from feat/x: the agent only reads.
  git(origin, "update-ref", "refs/pull/7/head", x);
  const review = async ({ number = 7, skill = "gh44-code-review", onSleep = () => {}, onPlace = () => {}, spaces = [{ id: "s1", folder: main, machine: null, branch: "main", isLinked: false }] } = {}) => {
    const place = await prepareReviewFolder({ skill, pr: { number, url: `https://github.com/o/shop/pull/${number}` }, repo: { repo: "o/shop", name: "shop", at: { folder: main, machine: null }, spaces }, cx: { sleep: () => { onSleep(); return new Promise((r) => setTimeout(r, 5)); } } });
    onPlace(place);
    return { ...place, ...await place.update() };
  };
  // The default branch moves on at origin.
  const moveOn = () => { git(dev, "checkout", "-q", "-B", "tmp", "origin/main"); return commit("main", `new-${made}`); };
  return { origin, fork, dev, main, x, y, commit, prepare, look, review, moveOn };
};
const pushFrom = (folder) => {
  writeFileSync(join(folder, "agent"), "agent");
  git(folder, "add", "agent");
  git(folder, "commit", "-qm", "agent");
  git(folder, "push", "-q");
  return git(folder, "rev-parse", "HEAD");
};

test("no checkout has the branch: a new worktree at the PR's head, where New work puts it, and a push lands on the PR", async () => {
  const c = setUp();
  const before = c.look();
  const place = await c.prepare();
  assert.deepEqual([place.kind, place.space, place.folder], ["made", null, join(state.home, ".herdr/worktrees/shop/feat-x")]);
  assert.equal(git(place.folder, "rev-parse", "HEAD"), c.x);
  assert.equal(git(place.folder, "status", "--porcelain"), "");
  assert.equal(pushFrom(place.folder), git(c.origin, "rev-parse", "feat/x"));
  assert.deepEqual([c.look().head, c.look().status], [before.head, before.status]);
});

test("undo takes a whole new worktree back", async () => {
  const c = setUp();
  const before = c.look();
  await (await c.prepare()).undo();
  assert.deepEqual(c.look(), before);
});

test("a fork's PR: the worktree follows the fork, and a push lands there, not on origin", async () => {
  const c = setUp();
  const place = await c.prepare({ branch: "fix/y", oid: c.y, fork: true });
  assert.equal(git(place.folder, "rev-parse", "HEAD"), c.y);
  assert.equal(pushFrom(place.folder), git(c.fork, "rev-parse", "fix/y"));
  assert.throws(() => git(c.origin, "rev-parse", "--verify", "refs/heads/fix/y"));
  // Again: the worktree is there.
  assert.equal((await c.prepare({ branch: "fix/y", oid: c.y, fork: true })).kind, "existing");
});

test("a fork's branch named as one here, in origin or in the main checkout, fails and changes nothing", async () => {
  const c = setUp();
  git(c.main, "branch", "fix/y");
  for (const branch of ["fix/y", "feat/x", "main"]) {
    const before = c.look();
    await assert.rejects(c.prepare({ branch, oid: c.y, fork: true }), /comes from the fork ann\/shop/);
    assert.deepEqual(c.look(), before);
  }
});

test("an existing worktree is used, with its open space or without; nothing is made", async () => {
  const c = setUp();
  const folder = join(TOP, `own-${made}`);
  git(c.main, "fetch", "-q");
  git(c.main, "worktree", "add", "-q", "--track", "-b", "feat/x", folder, "origin/feat/x");
  const before = c.look();
  assert.deepEqual([(await c.prepare()).kind, (await c.prepare()).folder], ["existing", folder]);
  const open = await c.prepare({ spaces: [{ id: "s2", folder, machine: null, branch: "feat/x", isLinked: true }] });
  assert.deepEqual([open.kind, open.space], ["open", "s2"]);
  assert.deepEqual(c.look(), before);
});

test("the main checkout is used only when it has the branch already", async () => {
  const c = setUp();
  git(c.main, "fetch", "-q");
  git(c.main, "checkout", "-q", "feat/x");
  const place = await c.prepare();
  assert.deepEqual([place.kind, place.folder, place.space], ["main", c.main, "s1"]);
});

test("a branch here behind the PR's moves up; one ahead keeps its commits and says so", async () => {
  const c = setUp();
  git(c.main, "branch", "--no-track", "feat/x", "main");
  const behind = await c.prepare();
  assert.equal(git(behind.folder, "rev-parse", "HEAD"), c.x);
  assert.equal(pushFrom(behind.folder), git(c.origin, "rev-parse", "feat/x"));

  const d = setUp();
  git(d.main, "fetch", "-q");
  git(d.main, "checkout", "-q", "feat/x");
  writeFileSync(join(d.main, "mine"), "mine");
  git(d.main, "add", "mine");
  git(d.main, "commit", "-qm", "mine");
  const mine = git(d.main, "rev-parse", "HEAD");
  git(d.main, "checkout", "-q", "main");
  const ahead = await d.prepare();
  assert.deepEqual([ahead.unpushed, git(ahead.folder, "rev-parse", "HEAD")], [1, mine]);
});

test("a branch here that split from the PR's, or follows another one, fails and stays as it is", async () => {
  const c = setUp();
  git(c.main, "checkout", "-q", "--no-track", "-b", "feat/x");
  git(c.main, "commit", "-q", "--allow-empty", "-m", "mine");
  git(c.main, "checkout", "-q", "main");
  const before = c.look();
  await assert.rejects(c.prepare(), /feat\/x here has commits that GitHub's does not.*Rename the branch here to keep them, or delete it/);
  assert.deepEqual(c.look(), before);
  // As it says: renamed, the commits stay and the start works.
  git(c.main, "branch", "-m", "feat/x", "mine");
  assert.equal(git((await c.prepare()).folder, "rev-parse", "HEAD"), c.x);
  assert.equal(git(c.main, "log", "-1", "--format=%s", "mine"), "mine");

  const d = setUp();
  git(d.main, "branch", "--track", "feat/x", "origin/main");
  const kept = d.look();
  await assert.rejects(d.prepare(), /follows another remote branch/);
  assert.deepEqual(d.look(), kept);
});

test("any git step that fails gives its reason and leaves nothing half made", async () => {
  for (const isStep of [(a) => a.includes("fetch"), (a) => a.includes("update-ref"), (a) => a.includes("add") && a.includes("worktree"), (a) => a.some((x) => x.endsWith(".merge")) && a.includes("--replace-all")]) {
    const c = setUp();
    const before = c.look();
    state.fail = isStep;
    await assert.rejects(c.prepare(), /^Error: disk full$/);
    state.fail = null;
    assert.deepEqual(c.look(), before);
  }
});

test("a checkout hook that fails after git made the worktree leaves nothing", async () => {
  const c = setUp();
  const hook = join(c.main, ".git/hooks/post-checkout");
  mkdirSync(join(c.main, ".git/hooks"), { recursive: true });
  writeFileSync(hook, "#!/bin/sh\ntouch left-over\nexit 1\n");
  chmodSync(hook, 0o755);
  const before = c.look();
  await assert.rejects(c.prepare());
  assert.deepEqual(c.look(), before);
});

test("a folder left from an earlier worktree is skipped, never used or removed", async () => {
  const c = setUp();
  const old = join(state.home, ".herdr/worktrees/shop/feat-x");
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, "keep"), "keep");
  const place = await c.prepare();
  assert.equal(place.folder, `${old}-2`);
  await place.undo();
  assert.ok(existsSync(join(old, "keep")));
});

test("a branch name is an argument of its own, never part of a shell script; one git could misread runs nothing", async () => {
  const c = setUp();
  const name = "x;touch${IFS}pwned$(id)'q'";
  git(c.dev, "push", "-q", "origin", `HEAD:refs/heads/${name}`);
  const place = await c.prepare({ branch: name });
  assert.equal(git(place.folder, "rev-parse", "HEAD"), c.x);
  for (const [cmd, flag, script] of state.calls) if (cmd === "sh") assert.ok(flag === "-c" && !script.includes("pwned"));

  state.calls = [];
  await assert.rejects(c.prepare({ branch: "--force" }), /can't take its branch name/);
  assert.deepEqual(state.calls, []);
});

test("a review's folder is there without asking GitHub; then the main checkout gets the latest: no worktree, no branch", async () => {
  const c = setUp();
  const old = git(c.main, "rev-parse", "origin/main");
  const latest = c.moveOn();
  const before = c.look();
  writeFileSync(join(c.main, ".git/FETCH_HEAD"), "the review's own");
  const place = await c.review({ onPlace: () => {
    assert.ok(state.calls.length > 0 && !state.calls.flat().some((a) => a === "fetch" || a === "ls-remote" || a === "gh"));
    assert.equal(git(c.main, "rev-parse", "HEAD"), git(c.main, "rev-parse", "origin/main"));
  } });
  assert.deepEqual([place.kind, place.folder, place.space, place.fetchProblem], ["review", c.main, "s1", null]);
  assert.equal(git(c.main, "rev-parse", "HEAD"), latest);
  assert.equal(git(c.main, "rev-parse", "origin/main"), old, "origin's own copy is the person's to fetch");
  assert.equal(readFileSync(join(c.main, ".git/FETCH_HEAD"), "utf8"), "the review's own");
  assert.equal(git(c.main, "for-each-ref", "refs/omnia"), "");
  assert.throws(() => git(c.main, "cat-file", "-t", c.x), "only the default branch: no other one, and not the PR");
  assert.equal(state.calls.filter((a) => a.includes("fetch")).length, 1);
  const after = c.look();
  assert.deepEqual([after.head, after.status, after.folders, after.config], [before.head, "", [], before.config]);
  assert.equal(after.refs, `refs/heads/main ${latest}`);
  assert.equal((await c.review({ spaces: [] })).space, null, "no space on it: one opens");
});

test("a review leaves a main checkout alone that has changes, another branch or its own commits", async () => {
  for (const [problem, change] of [
    [{ kind: "changes" }, (m) => writeFileSync(join(m, "a"), "changed")],
    [{ kind: "changes" }, (m) => writeFileSync(join(m, "untracked"), "mine")],
    [{ kind: "branch", branch: "other" }, (m) => git(m, "checkout", "-q", "-b", "other")],
    [{ kind: "branch", branch: "" }, (m) => git(m, "checkout", "-q", "--detach")],
    [{ kind: "split" }, (m) => git(m, "commit", "-q", "--allow-empty", "-m", "mine")],
  ]) {
    const c = setUp();
    c.moveOn();
    change(c.main);
    const before = c.look();
    const place = await c.review();
    assert.deepEqual([place.fetchProblem, place.filesProblem], [null, problem]);
    assert.deepEqual(c.look(), before);
  }
});

test("a review whose fetch fails starts anyway and says why", async () => {
  const c = setUp();
  state.fail = (a) => a.includes("fetch");
  const place = await c.review();
  state.fail = null;
  assert.deepEqual([place.folder, place.fetchProblem], [c.main, "disk full"]);
});

test("reviews at once in one repo all get the latest; a held lock is waited for", async () => {
  const c = setUp();
  const latest = c.moveOn();
  for (const n of [8, 9, 10]) git(c.origin, "update-ref", `refs/pull/${n}/head`, c.x);
  const all = await Promise.all([7, 8, 9, 10].map((number) => c.review({ number })));
  for (const p of all) assert.deepEqual([p.fetchProblem, p.filesProblem], [null, null]);
  assert.equal(git(c.main, "rev-parse", "HEAD"), latest);
  assert.equal(c.look().status, "");

  const next = c.commit("main", "later");
  const lock = join(c.main, ".git/refs/omnia/latest.lock");
  mkdirSync(join(c.main, ".git/refs/omnia"), { recursive: true });
  writeFileSync(lock, "");
  setTimeout(() => rmSync(lock), 150);
  assert.equal((await c.review()).fetchProblem, null);
  assert.equal(git(c.main, "rev-parse", "HEAD"), next);
});

test("two builds of Desk take turns in one repo", async () => {
  const newer = await import("../gh44-omnia/mods/gh44-desk/io/githubWorktree.js?build=2");
  const c = setUp();
  c.moveOn();
  const { exec } = state;
  let running = 0;
  let most = 0;
  state.exec = async (cmd, args, options) => {
    if (!args.includes("fetch")) return exec(cmd, args, options);
    most = Math.max(most, running += 1);
    return exec(cmd, args, options).finally(() => { running -= 1; });
  };
  const params = { pr: { number: 7, url: "" }, skill: "join-code-review", repo: { repo: "o/shop", spaces: [{ id: "s1", folder: c.main, machine: null, branch: "main", isLinked: false }] }, cx: { sleep: () => new Promise((r) => setTimeout(r, 5)) } };
  const places = [await prepareReviewFolder(params), await newer.prepareReviewFolder({ ...params, skill: "review-pr" })];
  const all = await Promise.all(places.map((p) => p.update()));
  state.exec = exec;
  assert.deepEqual(all, Array(2).fill({ fetchProblem: null, filesProblem: null }));
  assert.equal(most, 1);
});

test("a fork's checkout runs none of the fork's hooks; the repo's own PR still runs its hooks", async () => {
  const c = setUp();
  const ran = join(TOP, `ran-${made}`);
  // The same tracked hooks in both PRs, in the folder the person's repo names.
  const addHooks = (branch, push) => {
    git(c.dev, "checkout", "-q", branch);
    mkdirSync(join(c.dev, ".hooks"), { recursive: true });
    for (const hook of ["post-checkout", "post-merge"]) {
      writeFileSync(join(c.dev, ".hooks", hook), `#!/bin/sh\necho ${branch} ${hook} >> ${ran}\n`);
      chmodSync(join(c.dev, ".hooks", hook), 0o755);
    }
    git(c.dev, "add", ".hooks");
    git(c.dev, "commit", "-qm", "hooks");
    git(c.dev, "push", "-q", push, `HEAD:refs/heads/${branch}`);
    return git(c.dev, "rev-parse", "HEAD");
  };
  const y = addHooks("fix/y", c.fork);
  const x = addHooks("feat/x", c.origin);
  git(c.main, "config", "core.hooksPath", ".hooks");

  const fork = await c.prepare({ branch: "fix/y", oid: y, fork: true });
  assert.ok(existsSync(join(fork.folder, ".hooks/post-checkout")));
  assert.equal(existsSync(ran), false);
  assert.equal(git(c.main, "config", "core.hooksPath"), ".hooks", "off for that checkout only");

  // The fork's branch again, now behind: moving it up runs none either.
  git(c.main, "worktree", "remove", fork.folder);
  git(c.main, "update-ref", "refs/heads/fix/y", c.y);
  const again = await c.prepare({ branch: "fix/y", oid: y, fork: true });
  assert.equal(git(again.folder, "rev-parse", "HEAD"), y);
  assert.equal(existsSync(ran), false);

  // The same step on the repo's own PR does run them.
  git(c.main, "fetch", "-q");
  git(c.main, "update-ref", "refs/heads/feat/x", c.x);
  await c.prepare({ oid: x });
  assert.match(readFileSync(ran, "utf8"), /^feat\/x post-merge$/m);
});

test("a review never replaces an ignored file that origin tracks now", async () => {
  const c = setUp();
  git(c.dev, "checkout", "-q", "-B", "tmp", "origin/main");
  writeFileSync(join(c.dev, ".gitignore"), ".env.local\n");
  git(c.dev, "add", ".gitignore");
  git(c.dev, "commit", "-qm", "ignore");
  git(c.dev, "push", "-q", "origin", "HEAD:refs/heads/main");
  git(c.main, "pull", "-q", "--ff-only");
  writeFileSync(join(c.main, ".env.local"), "mine");
  writeFileSync(join(c.dev, ".env.local"), "theirs");
  git(c.dev, "add", "-f", ".env.local");
  git(c.dev, "commit", "-qm", "env");
  git(c.dev, "push", "-q", "origin", "HEAD:refs/heads/main");
  const before = c.look();
  const place = await c.review();
  assert.equal(readFileSync(join(c.main, ".env.local"), "utf8"), "mine");
  assert.deepEqual([place.folder, place.fetchProblem, place.filesProblem], [c.main, null, { kind: "refused" }]);
  assert.deepEqual(c.look(), before);
});

test("a branch switched to while another git holds the lock is not moved", async () => {
  const c = setUp();
  c.moveOn();
  git(c.main, "branch", "--no-track", "other");
  const old = git(c.main, "rev-parse", "other");
  const lock = join(c.main, ".git/index.lock");
  writeFileSync(lock, "");
  const place = await c.review({ onSleep: () => {
    if (!existsSync(lock)) return;
    rmSync(lock);
    git(c.main, "checkout", "-q", "other");
  } });
  rmSync(lock, { force: true });
  assert.equal(git(c.main, "rev-parse", "other"), old);
  assert.equal(git(c.main, "rev-parse", "main"), old);
  assert.deepEqual(place.filesProblem, { kind: "busy" });
});

test("a ref git can never lock is tried once, and the review starts", async () => {
  const c = setUp();
  // A stale ref stands where the fetch's own goes.
  git(c.main, "update-ref", "refs/omnia", "HEAD");
  state.calls = [];
  const place = await c.review();
  assert.match(place.fetchProblem, /cannot lock ref/);
  assert.equal(state.calls.filter((a) => a.includes("fetch")).length, 1);
});

test("a review that fetches the PR and main itself, as join-code-review does, never fails on Desk's fetch, nor Desk's on it", async () => {
  const c = setUp();
  for (let i = 0; i < 6; i++) {
    const latest = c.commit("main", `round-${i}`);
    let own;
    const place = await c.review({ skill: i % 2 ? "join-code-review" : "gh44-code-review", onPlace: () => {
      const what = i % 2 ? ["+pull/7/head:refs/review/7", "main"] : ["pull/7/head"];
      own = new Promise((done) => execFile("git", ["fetch", "-q", "origin", ...what], { cwd: c.main, env: ENV }, (e, _out, err) => done(e ? err : "")));
    } });
    assert.equal(await own, "");
    assert.deepEqual([place.fetchProblem, place.filesProblem], [null, null]);
    assert.equal(git(c.main, "rev-parse", "HEAD"), latest);
  }
});

test("the person's own fetch and pull work while a review's update runs; code-review gets the PR's commit", async () => {
  const c = setUp();
  c.moveOn();
  // Someone holds origin's copy the whole time: the update never needs it.
  const lock = join(c.main, ".git/refs/remotes/origin/main.lock");
  writeFileSync(lock, "");
  const place = await c.review({ skill: "code-review" });
  assert.deepEqual([place.fetchProblem, place.filesProblem], [null, null]);
  assert.equal(git(c.main, "cat-file", "-t", c.x), "commit");
  rmSync(lock);
  for (let i = 0; i < 6; i++) {
    const latest = c.commit("main", `own-${i}`);
    let own;
    await c.review({ onPlace: () => { own = new Promise((done) => execFile("git", ["fetch", "-q"], { cwd: c.main, env: ENV }, (e, _out, err) => done(e ? err : ""))); } });
    assert.equal(await own, "");
    assert.equal(git(c.main, "pull", "-q", "--ff-only"), "");
    assert.deepEqual([git(c.main, "rev-parse", "HEAD"), git(c.main, "rev-parse", "origin/main")], [latest, latest]);
  }
});

test("the PR's branch is fetched while GitHub names its head, once, and each step is told", async () => {
  const c = setUp();
  const steps = [];
  let answer = () => {};
  const asked = new Promise((r) => { answer = r; });
  const { exec } = state;
  state.exec = async (cmd, args, options) => {
    if (cmd === "gh") await asked;
    const result = await exec(cmd, args, options);
    if (args.includes("fetch")) answer();
    return result;
  };
  await c.prepare({ onStep: (step) => steps.push(step) });
  state.exec = exec;
  assert.deepEqual(steps, ["fetching", "worktree"]);
  assert.equal(state.calls.filter((a) => a.includes("fetch")).length, 1);
});

test("an unknown default branch that origin does not name in time: the review starts on the code there", async () => {
  const c = setUp();
  c.moveOn();
  git(c.main, "remote", "set-head", "origin", "-d");
  const before = c.look();
  state.hang = (a) => a.includes("ls-remote");
  const place = await c.review();
  state.hang = null;
  assert.deepEqual([place.folder, place.fetchProblem, place.filesProblem], [c.main, null, { kind: "unknown" }]);
  assert.deepEqual(c.look(), before);
  // Named in time, it is used.
  assert.equal((await c.review()).filesProblem, null);
  assert.equal(git(c.main, "rev-parse", "HEAD"), git(c.origin, "rev-parse", "main"));
});

test("a main checkout with changes that has the latest already needs no word", async () => {
  const c = setUp();
  writeFileSync(join(c.main, "a"), "changed");
  assert.equal((await c.review()).filesProblem, null);
});

// A worktree of the person's own on feat/x at the PR's head, then the PR moves on by one commit.
const setUpBehind = ({ isFork = false } = {}) => {
  const c = setUp();
  const branch = isFork ? "fix/y" : "feat/x";
  const folder = join(TOP, `own-${made}`);
  git(c.main, "fetch", "-q");
  if (isFork) {
    git(c.main, "fetch", "-q", c.fork, "refs/heads/fix/y");
    git(c.main, "worktree", "add", "-q", "-b", branch, folder, c.y);
    git(c.main, "config", `branch.${branch}.remote`, c.fork);
    git(c.main, "config", `branch.${branch}.merge`, `refs/heads/${branch}`);
  } else git(c.main, "worktree", "add", "-q", "--track", "-b", branch, folder, `origin/${branch}`);
  /** @param {(dev: string) => void} change */
  const push = (change) => {
    git(c.dev, "checkout", "-q", branch);
    change(c.dev);
    git(c.dev, "add", "-Af");
    git(c.dev, "commit", "-qm", "next");
    git(c.dev, "push", "-qf", isFork ? c.fork : "origin", `HEAD:refs/heads/${branch}`);
    return git(c.dev, "rev-parse", "HEAD");
  };
  return { ...c, folder, push, at: () => git(folder, "rev-parse", "HEAD") };
};
const next = (dev) => writeFileSync(join(dev, "next"), "next");

test("a checkout that has the PR's branch, clean and behind, moves up before the skill starts", async () => {
  const c = setUpBehind();
  const latest = c.push(next);
  const place = await c.prepare({ oid: latest });
  assert.deepEqual([place.kind, place.folder, place.fetchProblem, place.filesProblem], ["existing", c.folder, null, null]);
  assert.equal(c.at(), latest);
  assert.ok(existsSync(join(c.folder, "next")));

  // The main checkout, when it is the one on the branch.
  const d = setUp();
  git(d.main, "fetch", "-q");
  git(d.main, "checkout", "-q", "feat/x");
  const newer = d.commit("feat/x", "newer");
  assert.deepEqual([(await d.prepare({ oid: newer })).kind, git(d.main, "rev-parse", "HEAD")], ["main", newer]);
});

test("a fork's checkout moves up from the fork, and runs none of its hooks", async () => {
  const c = setUpBehind({ isFork: true });
  const ran = join(TOP, `ran-${made}`);
  git(c.main, "config", "core.hooksPath", ".hooks");
  mkdirSync(join(c.folder, ".hooks"));
  writeFileSync(join(c.folder, ".hooks/post-merge"), `#!/bin/sh\ntouch ${ran}\n`);
  chmodSync(join(c.folder, ".hooks/post-merge"), 0o755);
  writeFileSync(join(c.main, ".git/info/exclude"), ".hooks\n");
  const latest = c.push(next);
  assert.equal((await c.prepare({ branch: "fix/y", oid: latest, fork: true })).filesProblem, null);
  assert.deepEqual([c.at(), existsSync(ran)], [latest, false]);
});

test("a checkout with the PR's branch that can't move up safely is left alone, and the reason is given", async () => {
  for (const [problem, change] of [
    [{ kind: "changes" }, (f) => writeFileSync(join(f, "x"), "changed")],
    [{ kind: "changes" }, (f) => writeFileSync(join(f, "untracked"), "mine")],
    [{ kind: "split" }, (f) => git(f, "commit", "-q", "--allow-empty", "-m", "mine")],
  ]) {
    const c = setUpBehind();
    const latest = c.push(next);
    change(c.folder);
    const before = [c.at(), git(c.folder, "status", "--porcelain")];
    const place = await c.prepare({ oid: latest });
    assert.deepEqual([place.folder, place.fetchProblem, place.filesProblem], [c.folder, null, problem]);
    assert.deepEqual([c.at(), git(c.folder, "status", "--porcelain")], before);
  }
  // Commits of one's own on top of GitHub's are not behind.
  const c = setUpBehind();
  git(c.folder, "commit", "-q", "--allow-empty", "-m", "mine");
  assert.equal((await c.prepare()).filesProblem, null);
});

test("moving a checkout up never replaces an ignored file the PR tracks now", async () => {
  const c = setUpBehind();
  writeFileSync(join(c.main, ".git/info/exclude"), ".env.local\n");
  writeFileSync(join(c.folder, ".env.local"), "mine");
  const old = c.at();
  const latest = c.push((dev) => writeFileSync(join(dev, ".env.local"), "theirs"));
  assert.deepEqual((await c.prepare({ oid: latest })).filesProblem, { kind: "refused" });
  assert.deepEqual([readFileSync(join(c.folder, ".env.local"), "utf8"), c.at()], ["mine", old]);
});

test("a held lock skips moving up; a branch switched to meanwhile stays, and no skill starts on it", async () => {
  const c = setUpBehind();
  const old = c.at();
  const latest = c.push(next);
  const lock = join(git(c.folder, "rev-parse", "--absolute-git-dir"), "index.lock");
  writeFileSync(lock, "");
  assert.deepEqual((await c.prepare({ oid: latest })).filesProblem, { kind: "busy" });
  rmSync(lock);
  assert.equal(c.at(), old);

  // The fetch waits for a lock; the person switches in that time.
  const refLock = join(c.main, ".git/refs/remotes/origin/feat/x.lock");
  const later = c.push((dev) => writeFileSync(join(dev, "later"), "later"));
  writeFileSync(refLock, "");
  const onSleep = () => {
    if (!existsSync(refLock)) return;
    rmSync(refLock);
    git(c.folder, "checkout", "-q", "-b", "other");
  };
  await assert.rejects(c.prepare({ oid: later, onSleep }), /just switched to other\. Start it again/);
  assert.deepEqual([git(c.main, "rev-parse", "other"), git(c.main, "rev-parse", "feat/x")], [old, old]);
});

test("a fetch that fails starts in the checkout as it is and says why", async () => {
  const c = setUpBehind();
  const old = c.at();
  state.fail = (a) => a.includes("fetch");
  const place = await c.prepare({ oid: c.push(next) });
  state.fail = null;
  assert.deepEqual([place.folder, place.fetchProblem, c.at()], [c.folder, "disk full", old]);
});

test("after a force-push: the refusal says so and what to do, and that works", async () => {
  const c = setUpBehind();
  git(c.main, "worktree", "remove", c.folder);
  git(c.dev, "checkout", "-q", "feat/x");
  git(c.dev, "reset", "-q", "--soft", "origin/main");
  const latest = c.push(next);
  const before = c.look();
  const text = /feat\/x was force-pushed on GitHub, and the branch here still has the old commits\. Delete the branch here, then start again/;
  await assert.rejects(c.prepare({ oid: latest }), text);
  await assert.rejects(c.prepare({ oid: latest }), text, "origin's copy is the new one by now");
  assert.deepEqual(c.look(), before);
  git(c.main, "branch", "-qD", "feat/x");
  const place = await c.prepare({ oid: latest });
  assert.equal(git(place.folder, "rev-parse", "HEAD"), latest);
});
