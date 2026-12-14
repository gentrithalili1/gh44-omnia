import { test } from "node:test";
import assert from "node:assert/strict";
import { getTriggerQuery, getTriggerMatches, readRepoPaths, readRepoPathSteps, getPathMatches, readLinkList, toToken, getTokenKind, findPastedGithubLink, getNextImageNumber, readLinkView, getShownText, shouldLoadList } from "../gh44-omnia/mods/gh44-agents/triggers.js";

test("a / @ or # right before the cursor, at the start or after a space, is a query", () => {
  assert.deepEqual(getTriggerQuery({ text: "/gh44", cursor: 5 }), { trigger: "/", start: 0, typed: "gh44" });
  assert.deepEqual(getTriggerQuery({ text: "see @src/new", cursor: 12 }), { trigger: "@", start: 4, typed: "src/new" });
  assert.deepEqual(getTriggerQuery({ text: "fix #5", cursor: 6 }), { trigger: "#", start: 4, typed: "5" });
  assert.deepEqual(getTriggerQuery({ text: "fix\n#", cursor: 5 }), { trigger: "#", start: 4, typed: "" });
});

test("no query inside a word, after a space, or for a # heading", () => {
  assert.equal(getTriggerQuery({ text: "see src/app", cursor: 11 }), null);
  assert.equal(getTriggerQuery({ text: "mail me@x.io", cursor: 12 }), null);
  assert.equal(getTriggerQuery({ text: "/gh44 done", cursor: 10 }), null);
  assert.equal(getTriggerQuery({ text: "# ", cursor: 2 }), null);
  assert.equal(getTriggerQuery({ text: "#-x", cursor: 3 }), null);
});

const valuesOf = (/** @type {{ value: string }[]} */ items) => items.map((i) => i.value);

test("skills match as the / list always did: name start, then a word start, then anywhere", () => {
  const items = ["apple-design", "debug", "gh44-debug", "tdd"].map((name) => ({ kind: /** @type {const} */ ("skill"), value: name, title: "" }));
  assert.deepEqual(valuesOf(getTriggerMatches({ items, typed: "deb", limit: 5 })), ["debug", "gh44-debug"]);
  assert.deepEqual(valuesOf(getTriggerMatches({ items, typed: "d", limit: 5 })), ["debug", "apple-design", "gh44-debug", "tdd"]);
  assert.deepEqual(valuesOf(getTriggerMatches({ items, typed: "", limit: 2 })), ["apple-design", "debug"]);
  const camel = ["myDeploy", "undo"].map((name) => ({ kind: /** @type {const} */ ("skill"), value: name, title: "" }));
  assert.deepEqual(valuesOf(getTriggerMatches({ items: camel, typed: "d", limit: 5 })), ["myDeploy", "undo"]);
});

test("files and folders: the name's start first, then a word in the path, then anywhere, then letters in order", () => {
  const index = readRepoPaths("mods/gh44-agents/newAgent.js\nmods/gh44-agents/main.js\ntests/new-agent.test.js\n");
  assert.deepEqual(index.paths, ["mods/", "mods/gh44-agents/", "tests/", "mods/gh44-agents/main.js", "mods/gh44-agents/newAgent.js", "tests/new-agent.test.js"]);
  const match = (/** @type {string} */ typed) => valuesOf(getPathMatches({ index, typed, limit: 5 }));
  assert.deepEqual(match("new"), ["mods/gh44-agents/newAgent.js", "tests/new-agent.test.js"]);
  assert.deepEqual(match("nag"), ["mods/gh44-agents/newAgent.js", "tests/new-agent.test.js"]);
  assert.deepEqual(match("test"), ["tests/", "tests/new-agent.test.js"]);
  assert.deepEqual(match("agent"), ["mods/gh44-agents/", "mods/gh44-agents/main.js", "mods/gh44-agents/newAgent.js", "tests/new-agent.test.js"]);
  assert.deepEqual(match("ent"), ["mods/gh44-agents/", "mods/gh44-agents/main.js", "mods/gh44-agents/newAgent.js", "tests/new-agent.test.js"]);
  assert.deepEqual(match("zzq"), []);
  assert.deepEqual(match(""), index.paths.slice(0, 5));
});

test("a big repo's paths: the index builds in chunks and a keystroke looks at a bounded number of hits", () => {
  const files = Array.from({ length: 30_000 }, (_, i) => `packages/app-${i % 40}/src/components/Widget${i}.tsx`);
  const steps = readRepoPathSteps(files.join("\n"), { chunk: 2000 });
  let yields = 0;
  /** @type {IteratorResult<void, import("../gh44-omnia/mods/gh44-agents/triggers.js").PathIndex>} */
  let step = steps.next();
  for (; !step.done; step = steps.next()) yields += 1;
  const index = step.value;
  // Folders (packages/, each app, its src/ and components/) then the files.
  assert.equal(index.paths.length, 30_000 + 1 + 40 * 3);
  assert.ok(yields >= 30, `built in ${yields} steps`);
  assert.deepEqual(valuesOf(getPathMatches({ index, typed: "widget2999", limit: 3 })), ["packages/app-30/src/components/Widget29990.tsx", "packages/app-31/src/components/Widget29991.tsx", "packages/app-32/src/components/Widget29992.tsx"]);
  assert.equal(getPathMatches({ index, typed: "e", limit: 100 }).length, 100);
  assert.deepEqual(getPathMatches({ index, typed: "zzqx", limit: 100 }), []);
});

test("PRs and issues: a number by its start, words by the title", () => {
  const items = readLinkList({
    prs: JSON.stringify([{ number: 51, title: "Inline tokens", state: "OPEN", url: "https://github.com/acme/web/pull/51" }]),
    issues: JSON.stringify([{ number: 48, title: "Paste fails", state: "CLOSED", url: "https://github.com/acme/web/issues/48" }, { number: 5, title: "x" }]),
  });
  assert.deepEqual(items, [
    { kind: "pr", value: "https://github.com/acme/web/pull/51", title: "Inline tokens", number: 51, state: "open" },
    { kind: "issue", value: "https://github.com/acme/web/issues/48", title: "Paste fails", number: 48, state: "closed" },
  ]);
  assert.deepEqual(valuesOf(getTriggerMatches({ items, typed: "5", limit: 5 })), ["https://github.com/acme/web/pull/51"]);
  assert.deepEqual(valuesOf(getTriggerMatches({ items, typed: "paste", limit: 5 })), ["https://github.com/acme/web/issues/48"]);
  assert.equal(readLinkList({ prs: "not json", issues: "" }).length, 0);
});

test("tokens: the text Claude gets and the label the box shows", () => {
  assert.deepEqual(toToken({ kind: "skill", value: "gh44-implement" }), { id: "skill:gh44-implement", text: "/gh44-implement", label: "/gh44-implement" });
  assert.deepEqual(toToken({ kind: "file", value: "/c/web/src/app.js", root: "/c/web" }), { id: "file:src/app.js", text: "@src/app.js", label: "app.js" });
  assert.deepEqual(toToken({ kind: "file", value: "src/app.js" }), { id: "file:src/app.js", text: "@src/app.js", label: "app.js" });
  assert.deepEqual(toToken({ kind: "file", value: "/tmp/notes.md", root: "/c/web" }), { id: "file:/tmp/notes.md", text: "@/tmp/notes.md", label: "notes.md" });
  assert.deepEqual(toToken({ kind: "folder", value: "/c/web/mods/agents", root: "/c/web" }), { id: "folder:mods/agents/", text: "@mods/agents/", label: "agents/" });
  assert.deepEqual(toToken({ kind: "folder", value: "mods/" }), { id: "folder:mods/", text: "@mods/", label: "mods/" });
  assert.deepEqual(toToken({ kind: "number", value: "51" }), { id: "number:51", text: "#51", label: "#51" });
});

test("tokens: a PR or issue shows its number, with owner/repo when it is not the picked repo", () => {
  const pr = "https://github.com/acme/web/pull/51";
  assert.deepEqual(toToken({ kind: "pr", value: pr, repo: "web" }), { id: `pr:${pr}`, text: pr, label: "#51" });
  assert.deepEqual(toToken({ kind: "pr", value: pr, repo: "auto" }), { id: `pr:${pr}`, text: pr, label: "#51" });
  assert.equal(toToken({ kind: "pr", value: pr, repo: "api" }).label, "acme/web#51");
  assert.equal(toToken({ kind: "issue", value: "https://github.com/acme/web/issues/48", repo: "web" }).label, "#48");
});

test("tokens: a docs link, a note and an image", () => {
  assert.deepEqual(toToken({ kind: "docs", value: "https://docs.github.com/en/pull-requests/about/" }),
    { id: "docs:https://docs.github.com/en/pull-requests/about/", text: "https://docs.github.com/en/pull-requests/about/", label: "docs.github.com/about" });
  assert.equal(toToken({ kind: "docs", value: "https://react.dev" }).label, "react.dev");
  assert.deepEqual(toToken({ kind: "note", value: "  Keep the API stable and add tests " }),
    { id: "note:Keep the API stable and add tests", text: "\n\nInstructions: Keep the API stable and add tests", label: "Note · Keep the API stable" });
  // An image's text names its file, so the task carries it even when the token turns back into text.
  assert.deepEqual(toToken({ kind: "image", value: "/tmp/omnia-images.x/image-2.png", number: 2 }),
    { id: "image:2", text: "[Image #2: /tmp/omnia-images.x/image-2.png]", label: "[Image #2]" });
});

test("a token's kind comes from its id", () => {
  assert.equal(getTokenKind({ id: "pr:https://github.com/a/b/pull/1", text: "" }), "pr");
  assert.equal(getTokenKind({ id: "folder:src/", text: "" }), "folder");
  assert.equal(getTokenKind({ id: "whatever", text: "" }), null);
});

test("images are numbered per task: one more than the highest image in it, token or text", () => {
  assert.equal(getNextImageNumber(""), 1);
  assert.equal(getNextImageNumber("see [Image #1: /t/image-1.png] and [Image #3: /t/image-3.png]"), 4);
  assert.equal(getNextImageNumber("typed [Image #5] by hand"), 6);
});

const PR_URL = "https://github.com/acme/web/pull/51";

test("a GitHub PR or issue link just pasted at the cursor is found, with its range and repo", () => {
  const after = `fix ${PR_URL}`;
  assert.deepEqual(findPastedGithubLink({ before: "fix ", after, cursor: after.length }),
    { range: { start: 4, end: after.length }, kind: "pr", url: PR_URL, owner: "acme", repo: "web", number: 51 });
  const issue = "https://github.com/acme/web/issues/48";
  assert.deepEqual(findPastedGithubLink({ before: "a  b", after: `a ${issue} b`, cursor: 2 + issue.length }),
    { range: { start: 2, end: 2 + issue.length }, kind: "issue", url: issue, owner: "acme", repo: "web", number: 48 });
  // A PR's tab (/files) goes with it.
  assert.equal(findPastedGithubLink({ before: "", after: `${PR_URL}/files`, cursor: PR_URL.length + 6 })?.range.end, PR_URL.length + 6);
});

test("no link: typed next to one, away from the cursor, another site, or already a token", () => {
  assert.equal(findPastedGithubLink({ before: `${PR_URL} `, after: `${PR_URL} x`, cursor: PR_URL.length + 2 }), null);
  assert.equal(findPastedGithubLink({ before: "", after: `${PR_URL} more`, cursor: PR_URL.length + 5 }), null);
  assert.equal(findPastedGithubLink({ before: "", after: "https://gitlab.com/acme/web/pull/51", cursor: 35 }), null);
  assert.equal(findPastedGithubLink({ before: "x", after: `${PR_URL}x`, cursor: PR_URL.length, taken: [{ start: 0, end: PR_URL.length }] }), null);
});

test("a bare #number row matches its digits", () => {
  const items = [{ kind: /** @type {const} */ ("number"), value: "51", title: "" }];
  assert.deepEqual(valuesOf(getTriggerMatches({ items, typed: "51", limit: 5 })), ["51"]);
  assert.deepEqual(valuesOf(getTriggerMatches({ items, typed: "6", limit: 5 })), []);
});

test("a PR's or issue's state, title and CI for its token's dot and tooltip", () => {
  const passing = [{ conclusion: "SUCCESS", status: "COMPLETED" }, { state: "SUCCESS" }];
  assert.deepEqual(readLinkView(JSON.stringify({ state: "OPEN", title: "Tokens", statusCheckRollup: passing })), { state: "open", title: "Tokens", checks: "passing" });
  assert.equal(readLinkView(JSON.stringify({ state: "OPEN", title: "T", statusCheckRollup: [...passing, { conclusion: "FAILURE" }] }))?.checks, "failing");
  assert.equal(readLinkView(JSON.stringify({ state: "OPEN", title: "T", statusCheckRollup: [{ status: "IN_PROGRESS", conclusion: "" }] }))?.checks, "pending");
  assert.deepEqual(readLinkView(JSON.stringify({ state: "CLOSED", title: "Bug" })), { state: "closed", title: "Bug", checks: null });
  assert.equal(readLinkView("oops"), null);
});

test("the task as the box shows it: each token's label in place of its text, the cursor moved with it", () => {
  const url = "https://github.com/acme/web/pull/51";
  const text = `fix ${url} now`;
  const spans = [{ range: { start: 4, end: 4 + url.length }, token: { id: `pr:${url}`, text: url, label: "#51" } }];
  assert.deepEqual(getShownText({ text, spans, cursor: text.length }), { text: "fix #51 now", cursor: 11 });
  assert.deepEqual(getShownText({ text, spans, cursor: 2 }), { text: "fix #51 now", cursor: 2 });
  assert.deepEqual(getShownText({ text: "plain", spans: [], cursor: 3 }), { text: "plain", cursor: 3 });
});

test("only a link put in whole converts: typing one by hand or editing inside one does not", () => {
  const typed = `${PR_URL.slice(0, -1)}`;
  assert.equal(findPastedGithubLink({ before: typed, after: PR_URL, cursor: PR_URL.length }), null);
  const edited = PR_URL.replace("acme", "acm");
  assert.equal(findPastedGithubLink({ before: PR_URL, after: edited, cursor: 22 }), null);
});

test("a trigger list is read when never read, or when stuck loading past its timeout (a stranded read)", () => {
  assert.equal(shouldLoadList({ list: undefined, now: 0, timeoutMs: 10_000 }), true);
  assert.equal(shouldLoadList({ list: { status: "loading", since: 0 }, now: 5_000, timeoutMs: 10_000 }), false);
  assert.equal(shouldLoadList({ list: { status: "loading", since: 0 }, now: 13_000, timeoutMs: 10_000 }), true);
  assert.equal(shouldLoadList({ list: { status: "success" }, now: 99_000, timeoutMs: 10_000 }), false);
  assert.equal(shouldLoadList({ list: { status: "error" }, now: 99_000, timeoutMs: 10_000 }), false);
});
