import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, realpathSync, existsSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// review/client.js runs git through Herdr's exec; here a stub runs git, grep and the temp folder
// commands for real and reads and writes files (anything else, like the transcript lookup, finds nothing), so the tests drive real repos.
// Every other call is kept in globalThis.execCalls; globalThis.execFakes answers one by its program.
const HERDR_STUB = `data:text/javascript,
import { spawnSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
const REAL = ["git", "grep", "mktemp", "rm", "wc"];
export const exec = async (command, args = [], options = {}) => {
  if (!REAL.includes(command)) {
    globalThis.execCalls?.push({ command, args });
    return globalThis.execFakes?.[command] ?? { code: 1, stdout: "", stderr: "" };
  }
  const r = spawnSync(command, args, { cwd: options.cwd, encoding: "utf8" });
  return { code: r.status ?? 1, stdout: r.stdout, stderr: r.stderr };
};
const none = () => [];
export const spaces = none, panes = none, agents = none, terminals = none, terminalRows = none;
export const hc = async () => ({ code: 1, stdout: "", stderr: "" });
export const home = () => "", appHome = () => "", run = () => {}, watchFolder = () => new Promise(() => {});
export const readTextFile = async (path) => readFileSync(path, "utf8");
export const writeTextFile = async (path, text) => { writeFileSync(path, text); return null; };`;
registerHooks({ resolve: (specifier, context, next) => (specifier === "herdr" ? { url: HERDR_STUB, shortCircuit: true } : next(specifier, context)) });
const { loadReview, loadStaged, applyBlock, loadSources, openInEditor, commitStaged, undoCommit } = await import("../gh44-omnia/mods/gh44-omnia/review/client.js");
const { toBlockPatch, toUndoPatch, toFilesPatch } = await import("../gh44-omnia/mods/gh44-omnia/review/state.js");

const APP_HEAD = "a\nb\nc\nd\ne\nf\ng\nh\n";
// Two change blocks in one hunk: b -> B, e -> E1 E2.
const APP_EDITED = "a\nB\nc\nd\nE1\nE2\nf\ng\nh\n";

/** @param {{ root: string, args: string[] }} params */
const git = ({ root, args }) => {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

// A repo with app.js committed, then edited by "the agent".
const makeRepo = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "review-")));
  git({ root, args: ["init", "-q"] });
  git({ root, args: ["config", "user.email", "t@t"] });
  git({ root, args: ["config", "user.name", "t"] });
  writeFileSync(join(root, "app.js"), APP_HEAD);
  git({ root, args: ["add", "."] });
  git({ root, args: ["commit", "-qm", "init"] });
  writeFileSync(join(root, "app.js"), APP_EDITED);
  return root;
};

/** @param {string} root */
const loadApp = async (root) => {
  const load = await loadReview({ folder: root, address: "t-test", ignore: [], isAll: false });
  assert.equal(load.status, "success");
  return load.status === "success" ? load.files.find((f) => f.path === "app.js") : undefined;
};

/** @param {{ root: string, action: import("../gh44-omnia/mods/gh44-omnia/review/client.js").ApplyAction, patch: string }} params */
const apply = async (params) => {
  const r = await applyBlock(params);
  assert.deepEqual(r, { status: "success" });
};

test("Accept on block 2 of a two-block hunk stages only it; Reject removes only it; Undo unstages it", async () => {
  const root = makeRepo();
  try {
    const file = await loadApp(root);
    assert.equal(file?.blocks.length, 2);
    if (!file) return;
    await apply({ root, action: "accept", patch: toBlockPatch({ file, block: file.blocks[1], action: "accept" }) });
    assert.equal(git({ root, args: ["show", ":app.js"] }), "a\nb\nc\nd\nE1\nE2\nf\ng\nh\n");
    // Left to review: only block 1.
    const left = await loadApp(root);
    assert.deepEqual(left?.blocks.map((b) => [b.oldLines, b.newLines]), [[["b"], ["B"]]]);
    // The Accepted list has it, and Undo unstages it.
    const staged = await loadStaged({ root });
    assert.equal(staged.status, "success");
    const stagedApp = staged.status === "success" ? staged.files.find((f) => f.path === "app.js") : undefined;
    assert.deepEqual(stagedApp?.blocks.map((b) => [b.oldLines, b.newLines]), [[["e"], ["E1", "E2"]]]);
    if (!stagedApp) return;
    await apply({ root, action: "unstage", patch: toBlockPatch({ file: stagedApp, block: stagedApp.blocks[0], action: "unstage" }) });
    assert.equal(git({ root, args: ["diff", "--cached"] }), "");
    assert.equal((await loadApp(root))?.blocks.length, 2);
    // Reject block 2: the worktree loses it, block 1 stays.
    const again = await loadApp(root);
    if (!again) return;
    await apply({ root, action: "reject", patch: toBlockPatch({ file: again, block: again.blocks[1], action: "reject" }) });
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), "a\nB\nc\nd\ne\nf\ng\nh\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Reject then Undo puts the block back exactly; once the lines around it changed, Undo can't apply", async () => {
  const root = makeRepo();
  try {
    const file = await loadApp(root);
    if (!file) return;
    const block = file.blocks[1];
    const undo = toUndoPatch({ file, block });
    await apply({ root, action: "reject", patch: toBlockPatch({ file, block, action: "reject" }) });
    await apply({ root, action: "redo", patch: undo });
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), APP_EDITED);
    // Rejected again, then the agent rewrites the lines around it: Undo fails and changes nothing.
    await apply({ root, action: "reject", patch: toBlockPatch({ file, block, action: "reject" }) });
    writeFileSync(join(root, "app.js"), "a\nB\nc\nD\ne\nF\ng\nh\n");
    const r = await applyBlock({ root, action: "redo", patch: undo });
    assert.equal(r.status === "error" ? r.reason : r.status, "conflict");
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), "a\nB\nc\nD\ne\nF\ng\nh\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a staged block the agent edits again shows up to review again", async () => {
  const root = makeRepo();
  try {
    const file = await loadApp(root);
    if (!file) return;
    await apply({ root, action: "accept", patch: toBlockPatch({ file, block: file.blocks[0], action: "accept" }) });
    assert.equal((await loadApp(root))?.blocks.length, 1);
    writeFileSync(join(root, "app.js"), "a\nBB\nc\nd\nE1\nE2\nf\ng\nh\n");
    const after = await loadApp(root);
    assert.deepEqual(after?.blocks.map((b) => [b.oldLines, b.newLines]), [[["B"], ["BB"]], [["e"], ["E1", "E2"]]]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a new file is one block: Accept stages it whole, Reject deletes it, Undo writes it back", async () => {
  const root = makeRepo();
  try {
    writeFileSync(join(root, "new.js"), "one\ntwo");
    const load = await loadReview({ folder: root, address: "t-test", ignore: [], isAll: false });
    const file = load.status === "success" ? load.files.find((f) => f.path === "new.js") : undefined;
    assert.equal(file?.status, "A");
    if (!file) return;
    await apply({ root, action: "accept", patch: toBlockPatch({ file, block: file.blocks[0], action: "accept" }) });
    assert.equal(git({ root, args: ["show", ":new.js"] }), "one\ntwo");
    git({ root, args: ["rm", "-q", "--cached", "new.js"] });
    await apply({ root, action: "reject", patch: toBlockPatch({ file, block: file.blocks[0], action: "reject" }) });
    assert.equal(existsSync(join(root, "new.js")), false);
    await apply({ root, action: "redo", patch: toUndoPatch({ file, block: file.blocks[0] }) });
    assert.equal(readFileSync(join(root, "new.js"), "utf8"), "one\ntwo");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("blocks that only add or only remove lines stage, unstage and discard at the right place", async () => {
  const root = makeRepo();
  try {
    // A line added after c, and f removed.
    writeFileSync(join(root, "app.js"), "a\nb\nc\nC2\nd\ne\ng\nh\n");
    const file = await loadApp(root);
    assert.deepEqual(file?.blocks.map((b) => [b.oldLines, b.newLines]), [[[], ["C2"]], [["f"], []]]);
    if (!file) return;
    for (const block of file.blocks) await apply({ root, action: "accept", patch: toBlockPatch({ file, block, action: "accept" }) });
    assert.equal(git({ root, args: ["show", ":app.js"] }), "a\nb\nc\nC2\nd\ne\ng\nh\n");
    const staged = await loadStaged({ root });
    const stagedApp = staged.status === "success" ? staged.files[0] : undefined;
    if (!stagedApp) return;
    await apply({ root, action: "unstage", patch: toBlockPatch({ file: stagedApp, block: stagedApp.blocks[1], action: "unstage" }) });
    assert.equal(git({ root, args: ["show", ":app.js"] }), "a\nb\nc\nC2\nd\ne\nf\ng\nh\n");
    const left = await loadApp(root);
    if (!left) return;
    await apply({ root, action: "reject", patch: toBlockPatch({ file: left, block: left.blocks[0], action: "reject" }) });
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), "a\nb\nc\nC2\nd\ne\nf\ng\nh\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a file's Accept stages every block in it; Reject all discards every pending block in every file", async () => {
  const root = makeRepo();
  try {
    writeFileSync(join(root, "app.js"), "a\nB\nc\nC2\nd\nE1\nE2\ng\nh\n");
    writeFileSync(join(root, "new.js"), "one\n");
    const file = await loadApp(root);
    assert.equal(file?.blocks.length, 3);
    if (!file) return;
    await apply({ root, action: "accept", patch: toFilesPatch({ files: [file] }) });
    assert.equal(git({ root, args: ["show", ":app.js"] }), "a\nB\nc\nC2\nd\nE1\nE2\ng\nh\n");
    assert.equal((await loadApp(root))?.blocks.length ?? 0, 0);
    // Unstaged again and edited once more: Reject all puts every file back as HEAD has it.
    git({ root, args: ["reset", "-q"] });
    const load = await loadReview({ folder: root, address: "t-test", ignore: [], isAll: false });
    if (load.status !== "success") return;
    assert.equal(load.files.length, 2);
    await apply({ root, action: "reject", patch: toFilesPatch({ files: load.files }) });
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), APP_HEAD);
    assert.equal(existsSync(join(root, "new.js")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("paths with a space, non-ASCII letters or a quote parse, stage and discard", async () => {
  const root = makeRepo();
  try {
    for (const name of ["ünï cöde.js", 'we"ird.js']) writeFileSync(join(root, name), "x\n");
    git({ root, args: ["add", "."] });
    git({ root, args: ["commit", "-qm", "names"] });
    for (const name of ["ünï cöde.js", 'we"ird.js', "nëw x.js"]) writeFileSync(join(root, name), "y\n");
    const load = await loadReview({ folder: root, address: "t-test", ignore: [], isAll: false });
    if (load.status !== "success") return assert.fail(load.message);
    const named = load.files.filter((f) => f.path !== "app.js");
    assert.deepEqual(named.map((f) => f.path).sort(), ["nëw x.js", "we\"ird.js", "ünï cöde.js"]);
    for (const file of named) await apply({ root, action: "accept", patch: toBlockPatch({ file, block: file.blocks[0], action: "accept" }) });
    assert.equal(git({ root, args: ["show", ":ünï cöde.js"] }), "y\n");
    assert.equal(git({ root, args: ["show", ":nëw x.js"] }), "y\n");
    git({ root, args: ["reset", "-q"] });
    await apply({ root, action: "reject", patch: toFilesPatch({ files: named.filter((f) => f.status === "M") }) });
    assert.equal(readFileSync(join(root, 'we"ird.js'), "utf8"), "x\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("new files reviewIgnore leaves out are not read", async () => {
  const root = makeRepo();
  try {
    writeFileSync(join(root, "pnpm-lock.yaml"), "lock\n");
    writeFileSync(join(root, "kept.js"), "k\n");
    const load = await loadReview({ folder: root, address: "t-test", ignore: ["pnpm-lock.yaml"], isAll: false });
    if (load.status !== "success") return assert.fail(load.message);
    assert.deepEqual(load.files.map((f) => f.path), ["app.js", "kept.js"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Reject finds its block by the lines around it: lines the agent added above since the read move it, a one-line } still goes from the right place", async () => {
  const root = makeRepo();
  try {
    // Two } lines; the block adds the second one after d.
    writeFileSync(join(root, "app.js"), "a\n}\nb\nc\nd\n}\ne\nf\ng\nh\n");
    git({ root, args: ["add", "."] });
    git({ root, args: ["commit", "-qm", "braces"] });
    writeFileSync(join(root, "app.js"), "a\n}\nb\nc\nd\n}\n}\ne\nf\ng\nh\n");
    const file = await loadApp(root);
    if (!file) return;
    assert.deepEqual(file.blocks.map((b) => [b.oldLines, b.newLines]), [[[], ["}"]]]);
    const patch = toBlockPatch({ file, block: file.blocks[0], action: "reject" });
    // The agent adds two lines on top after the read.
    writeFileSync(join(root, "app.js"), "z1\nz2\na\n}\nb\nc\nd\n}\n}\ne\nf\ng\nh\n");
    await apply({ root, action: "reject", patch });
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), "z1\nz2\na\n}\nb\nc\nd\n}\ne\nf\ng\nh\n");
    // The lines around it changed: Reject fails and leaves the file alone.
    writeFileSync(join(root, "app.js"), "a\n}\nb\nC\nD\n}\n}\nE\nf\ng\nh\n");
    const r = await applyBlock({ root, action: "reject", patch });
    assert.equal(r.status, "error");
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), "a\n}\nb\nC\nD\n}\n}\nE\nf\ng\nh\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a changed file's sources: the diff's old side from git, the new side from the worktree; a side the file is not on is null", async () => {
  const root = makeRepo();
  try {
    assert.deepEqual(await loadSources({ root, path: "app.js" }), { status: "success", old: APP_HEAD, new: APP_EDITED });
    writeFileSync(join(root, "fresh.js"), "const x = 1;\n");
    assert.deepEqual(await loadSources({ root, path: "fresh.js" }), { status: "success", old: null, new: "const x = 1;\n" });
    // A staged edit: the diff starts from the index, so the old side is the staged text.
    git({ root, args: ["add", "app.js"] });
    writeFileSync(join(root, "app.js"), "edited again\n");
    assert.deepEqual(await loadSources({ root, path: "app.js" }), { status: "success", old: APP_EDITED, new: "edited again\n" });
    rmSync(join(root, "app.js"));
    assert.deepEqual(await loadSources({ root, path: "app.js" }), { status: "success", old: APP_EDITED, new: null });
    // Over 1 MiB on either side: neither side is read.
    writeFileSync(join(root, "big.js"), "x".repeat(1024 * 1024 + 1));
    assert.deepEqual(await loadSources({ root, path: "big.js" }), { status: "tooLarge" });
    writeFileSync(join(root, "app.js"), "x".repeat(1024 * 1024 + 1));
    git({ root, args: ["add", "app.js"] });
    writeFileSync(join(root, "app.js"), "small\n");
    assert.deepEqual(await loadSources({ root, path: "app.js" }), { status: "tooLarge" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Open in editor runs the editor's CLI with the file's absolute path and line; a failure says why", async () => {
  /** @type {{ command: string, args: string[] }[]} */
  const calls = [];
  Object.assign(globalThis, { execCalls: calls, execFakes: { "/usr/local/bin/zed": { code: 0, stdout: "", stderr: "" } } });
  try {
    assert.deepEqual(await openInEditor({ editor: { name: "zed", program: "/usr/local/bin/zed" }, root: "/repo", path: "src/app.js", line: 43 }), { status: "success" });
    await openInEditor({ editor: { name: "subl", program: "/usr/local/bin/subl" }, root: "/repo", path: "src/app.js", line: 43 });
    const failed = await openInEditor({ editor: { name: "Sublime Text", program: null }, root: "/repo", path: "src/app.js", line: 43 });
    assert.deepEqual(calls, [
      { command: "/usr/local/bin/zed", args: ["/repo/src/app.js:43"] },
      { command: "/usr/local/bin/subl", args: ["/repo/src/app.js"] },
      { command: "open", args: ["-a", "Sublime Text", "/repo/src/app.js"] },
    ]);
    assert.deepEqual(failed, { status: "error", message: "open exited with 1" });
  } finally {
    Object.assign(globalThis, { execCalls: undefined, execFakes: undefined });
  }
});

// app.js's block 2 (e -> E1 E2) staged, block 1 (b -> B) left in the worktree.
/** @param {string} root */
const stageBlock2 = async (root) => {
  const file = await loadApp(root);
  if (!file) return;
  await apply({ root, action: "accept", patch: toBlockPatch({ file, block: file.blocks[1], action: "accept" }) });
};

test("Commit takes only the staged changes: the worktree's other edits stay out, and the read after it has the new HEAD", async () => {
  const root = makeRepo();
  try {
    await stageBlock2(root);
    const r = await commitStaged({ root, message: "feat: E lines\n\nRefs ABC-1\n#146 follow-up" });
    const head = git({ root, args: ["rev-parse", "HEAD"] }).trim();
    assert.deepEqual(r, { status: "success", sha: head, short: head.slice(0, 7) });
    assert.equal(git({ root, args: ["show", "HEAD:app.js"] }), "a\nb\nc\nd\nE1\nE2\nf\ng\nh\n");
    // A body line starting with # is kept, not read as a comment.
    assert.equal(git({ root, args: ["log", "-1", "--format=%B"] }).trim(), "feat: E lines\n\nRefs ABC-1\n#146 follow-up");
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), APP_EDITED);
    assert.deepEqual((await loadApp(root))?.blocks.map((b) => [b.oldLines, b.newLines]), [[["b"], ["B"]]]);
    const load = await loadReview({ folder: root, address: "t-test", ignore: [], isAll: false });
    assert.equal(load.status === "success" ? load.head : null, head);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Undo commit puts the commit's changes back staged; once HEAD moved past it, it refuses and changes nothing", async () => {
  const root = makeRepo();
  try {
    const first = git({ root, args: ["rev-parse", "HEAD"] }).trim();
    await stageBlock2(root);
    const r = await commitStaged({ root, message: "feat: E lines" });
    if (r.status !== "success") return assert.fail(r.message);
    assert.deepEqual(await undoCommit({ root, sha: r.sha }), { status: "success" });
    assert.equal(git({ root, args: ["rev-parse", "HEAD"] }).trim(), first);
    assert.equal(git({ root, args: ["show", ":app.js"] }), "a\nb\nc\nd\nE1\nE2\nf\ng\nh\n");
    assert.equal(readFileSync(join(root, "app.js"), "utf8"), APP_EDITED);
    // Committed again, then a newer commit on top: Undo is refused.
    const again = await commitStaged({ root, message: "feat: E lines" });
    if (again.status !== "success") return assert.fail(again.message);
    git({ root, args: ["commit", "-qam", "newer"] });
    const newer = git({ root, args: ["rev-parse", "HEAD"] }).trim();
    assert.deepEqual(await undoCommit({ root, sha: again.sha }), { status: "error", reason: "moved", message: "HEAD moved past the commit" });
    assert.equal(git({ root, args: ["rev-parse", "HEAD"] }).trim(), newer);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a failing commit hook commits nothing and says why", async () => {
  const root = makeRepo();
  try {
    const first = git({ root, args: ["rev-parse", "HEAD"] }).trim();
    await stageBlock2(root);
    const hook = join(root, ".git", "hooks", "pre-commit");
    writeFileSync(hook, "#!/bin/sh\necho 'lint failed: app.js' >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const r = await commitStaged({ root, message: "feat: E lines" });
    assert.deepEqual(r, { status: "error", message: "lint failed: app.js" });
    assert.equal(git({ root, args: ["rev-parse", "HEAD"] }).trim(), first);
    assert.equal(git({ root, args: ["show", ":app.js"] }), "a\nb\nc\nd\nE1\nE2\nf\ng\nh\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
