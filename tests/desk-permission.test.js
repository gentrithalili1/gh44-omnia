import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getPendingAsk, getScreenAsk, getTranscriptAsk, getAnswerKey, parseApproveMsg, isPermissionWait,
  getDemoAsk, getDemoSession, withDemoAnswers, DEFAULT_OPTIONS, DEFAULT_KEYS, getNoteText,
} from "../gh44-omnia/mods/gh44-desk/model/permission.js";
import { parseAnswerMsg } from "../gh44-omnia/mods/gh44-desk/model/permission.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { DEMO_SHARED } from "../gh44-omnia/mods/gh44-desk/model/demoData.js";

// Real Claude Code 2.1.353 screens as `hc read <t> --lines 10` returned them (Haiku, --permission-mode
// default, slice 3.5), their hc status records and transcript tails; the spike 0.2 screens.
const fixture = (name) => readFileSync(new URL(`./fixtures/desk-permission/${name}`, import.meta.url), "utf8");
const evidence = (name) => readFileSync(new URL(`../docs/redesign/spikes/data/evidence/${name}`, import.meta.url), "utf8");
const DIR = "/private/tmp/claude-501/s/669776474367/scratchpad/p35";

const BASH = {
  screen: fixture("screen-bash.txt"),
  transcript: fixture("transcript-bash.jsonl"),
  status: { app: "claude-code", kind: "permission", msg: `approve Bash: touch ${DIR}/marker-$RANDOM.txt`, state: "blocked" },
};
const EDIT = {
  screen: fixture("screen-edit.txt"),
  transcript: fixture("transcript-edit.jsonl"),
  status: { app: "claude-code", kind: "permission", msg: `approve Update: ${DIR}/note.txt`, state: "blocked" },
};
const FETCH = {
  screen: fixture("screen-fetch.txt"),
  status: { app: "claude-code", kind: "permission", msg: "approve Fetch: https://example.com", state: "blocked" },
};

test("isPermissionWait: hc's blocked permission record or a Desk member waiting on a Permission", () => {
  assert.equal(isPermissionWait(BASH.status), true);
  assert.equal(isPermissionWait({ state: "needs", reason: "Permission" }), true);
  assert.equal(isPermissionWait({ state: "blocked", kind: "question" }), false);
  assert.equal(isPermissionWait({ state: "needs", reason: "Question" }), false);
  assert.equal(isPermissionWait({ state: "working" }), false);
  assert.equal(isPermissionWait(null), false);
});

test("parseApproveMsg splits hc's msg into the tool and its command", () => {
  assert.deepEqual(parseApproveMsg(BASH.status.msg), { tool: "Bash", command: `touch ${DIR}/marker-$RANDOM.txt` });
  assert.deepEqual(parseApproveMsg("approve Fetch: https://example.com"), { tool: "Fetch", command: "https://example.com" });
  assert.equal(parseApproveMsg("answer: Which color do you prefer? (Red · Blue)"), null);
  assert.equal(parseApproveMsg(null), null);
});

test("getScreenAsk reads a Bash dialog: title, description, command, warning, question, menu", () => {
  const ask = getScreenAsk(BASH.screen);
  assert.equal(ask?.tool, "Bash");
  assert.equal(ask?.title, "Bash command");
  assert.equal(ask?.detail, "Create marker file in scratchpad p35 folder");
  assert.equal(ask?.body, `touch ${DIR}/marker-$RANDOM.txt`);
  assert.equal(ask?.warning, "A variable in this command can't be checked before it runs");
  assert.equal(ask?.question, "Do you want to proceed?");
  assert.deepEqual(ask?.options, [
    { key: "1", label: "Yes", choice: "once" },
    { key: "2", label: "Yes, and switch to auto mode · auto mode handles these prompts for you", choice: "session" },
    { key: "3", label: "No", choice: "deny" },
  ]);
});

test("getScreenAsk reads an Edit dialog and a Fetch dialog with a right-aligned hint in its title", () => {
  const edit = getScreenAsk(EDIT.screen);
  assert.equal(edit?.tool, "Edit");
  assert.equal(edit?.detail, "note.txt");
  assert.equal(edit?.body, "1 -hello\n1 +goodbye");
  assert.equal(edit?.warning, null);
  assert.equal(edit?.question, "Do you want to make this edit to note.txt?");
  assert.deepEqual(edit?.options.map((o) => o.choice), ["once", "session", "deny"]);
  const fetch = getScreenAsk(FETCH.screen);
  assert.equal(fetch?.title, "Fetch · from the web-fetch agent");
  assert.equal(fetch?.tool, "Fetch");
  assert.equal(fetch?.detail, "Claude wants to fetch content from example.com");
  assert.deepEqual(fetch?.options.at(-1), { key: "3", label: "No, and tell Claude what to do differently", choice: "deny" });
});

test("getScreenAsk: the spike's screen with conversation above the dialog; a question menu is no ask", () => {
  const ask = getScreenAsk(evidence("c10-screen-permission.txt"));
  assert.equal(ask?.tool, "Bash");
  assert.match(ask?.body ?? "", /^touch \/private\/tmp\/.*c10-perm-\$RANDOM\.txt$/);
  assert.equal(ask?.options.length, 3);
  assert.equal(getScreenAsk(evidence("c10-screen-question.txt")), null);
  assert.equal(getScreenAsk("⏺ Done.\n\n1. first\n2. second"), null);
  assert.equal(getScreenAsk(""), null);
});

test("getScreenAsk: a two-option menu denies with 2", () => {
  const screen = ["─".repeat(40), " Bash command", " Remove the build folder", "", " rm -rf build", "", " Do you want to proceed?", " ❯ 1. Yes", "   2. No"].join("\n");
  const ask = getPendingAsk({ status: { state: "blocked", kind: "permission", msg: "approve Bash: rm -rf build" }, screen });
  assert.equal(getAnswerKey({ ask, choice: "once" }), "1");
  assert.equal(getAnswerKey({ ask, choice: "deny" }), "2");
  assert.equal(getAnswerKey({ ask, choice: "session" }), null);
});

test("getTranscriptAsk: the last tool call without a result", () => {
  assert.deepEqual(getTranscriptAsk(BASH.transcript), { tool: "Bash", command: `touch ${DIR}/marker-$RANDOM.txt`, why: "Create marker file in scratchpad p35 folder" });
  // The Read before the Edit has its result, so the Edit is the one asked about.
  assert.deepEqual(getTranscriptAsk(EDIT.transcript), { tool: "Edit", command: `${DIR}/note.txt`, why: null });
  assert.equal(getTranscriptAsk(EDIT.transcript.split("\n").slice(0, 2).join("\n")), null);
  assert.equal(getTranscriptAsk('{"type":"assistant","mess'), null);
  assert.equal(getTranscriptAsk(""), null);
});

test("getPendingAsk: hc's msg names tool and command, the screen gives menu and warning", () => {
  assert.deepEqual(getPendingAsk({ status: BASH.status, screen: BASH.screen, transcriptTail: BASH.transcript }), {
    tool: "Bash",
    command: `touch ${DIR}/marker-$RANDOM.txt`,
    options: getScreenAsk(BASH.screen)?.options,
    why: "A variable in this command can't be checked before it runs",
    question: "Do you want to proceed?",
  });
  const edit = getPendingAsk({ status: EDIT.status, screen: EDIT.screen, transcriptTail: EDIT.transcript });
  assert.equal(edit?.tool, "Update");
  assert.equal(edit?.command, `${DIR}/note.txt`);
  assert.equal(edit?.why, null);
  const fetch = getPendingAsk({ status: FETCH.status, screen: FETCH.screen });
  assert.equal(fetch?.why, "Claude wants to fetch content from example.com");
});

test("getPendingAsk: status only, transcript only, screen only, and no wait", () => {
  const statusOnly = getPendingAsk({ status: BASH.status });
  assert.equal(statusOnly?.tool, "Bash");
  assert.deepEqual(statusOnly?.options, DEFAULT_OPTIONS);
  const noMsg = getPendingAsk({ status: { state: "needs", reason: "Permission", msg: null }, transcriptTail: BASH.transcript });
  assert.equal(noMsg?.tool, "Bash");
  assert.equal(noMsg?.why, "Create marker file in scratchpad p35 folder");
  const screenOnly = getPendingAsk({ screen: EDIT.screen });
  assert.equal(screenOnly?.tool, "Edit");
  assert.equal(screenOnly?.command, "1 -hello\n1 +goodbye");
  // A status that waits on something else wins over a stale dialog on the screen.
  assert.equal(getPendingAsk({ status: { state: "working", msg: "Running touch" }, screen: BASH.screen }), null);
  assert.equal(getPendingAsk({ status: { state: "blocked", kind: "question", msg: "answer: Which color?" }, screen: evidence("c10-screen-question.txt") }), null);
  assert.equal(getPendingAsk({ screen: evidence("c10-screen-question.txt") }), null);
  assert.equal(getPendingAsk({}), null);
});

test("getAnswerKey: the screen's key for each choice, Claude Code's usual keys without an ask", () => {
  const ask = getPendingAsk({ status: BASH.status, screen: BASH.screen });
  assert.equal(getAnswerKey({ ask, choice: "once" }), "1");
  assert.equal(getAnswerKey({ ask, choice: "session" }), "2");
  assert.equal(getAnswerKey({ ask, choice: "deny" }), "3");
  assert.equal(getAnswerKey({ ask: null, choice: "deny" }), DEFAULT_KEYS.deny);
  assert.throws(() => getAnswerKey({ ask, choice: /** @type {any} */ ("maybe") }), /unknown permission answer/);
});

test("getDemoAsk: the comp's ask entry of 2 · clean-view", () => {
  const ask = getDemoAsk(DEMO_SHARED.sessions.t43);
  assert.equal(ask?.tool, "Bash");
  assert.match(ask?.command ?? "", /^python3 ~\/Code\/Gentrit\/gh44-omnia-spikes\/read-view\/readview\.py/);
  assert.equal(ask?.why, "Runs a script outside this worktree. Claude Code waits for your answer.");
  assert.equal(getDemoAsk(DEMO_SHARED.sessions.t44), null);
  assert.equal(getDemoAsk(undefined), null);
});

test("getDemoSession plays session.js answer(): allowed runs the tool, denied replies", () => {
  const entries = DEMO_SHARED.sessions.t43;
  assert.equal(getDemoSession({ entries }), entries);
  const allowed = getDemoSession({ entries, answer: { choice: "once" } });
  assert.equal(allowed.some((e) => e.k === "ask"), false);
  assert.deepEqual(allowed.slice(-3).map((e) => e.k), ["tool", "say", "status"]);
  assert.equal(allowed.at(-3)?.arg, "python3 ~/Code/Gentrit/gh44-omnia-spikes/read-view/readview.py --session 7f3e2c1a --cwd ~/.herdr/worktrees/gh44-omnia/omnia-v2 --blocks prompt,reply");
  assert.equal(allowed.at(-1)?.text, "Working… (2s · esc to interrupt)");
  const denied = getDemoSession({ entries, answer: { choice: "deny" } });
  assert.deepEqual(denied.at(-1), { k: "say", text: "Understood, I won't run it. Tell me what to do instead." });
  assert.equal(denied.length, entries.length);
});

test("withDemoAnswers: an allowed demo agent works again, a denied one waits for direction", () => {
  const input = getDemoInput({ now: 1_000_000 });
  assert.equal(withDemoAnswers({ input, answers: {} }), input);
  assert.equal(withDemoAnswers({ input, answers: null }), input);
  const allowed = withDemoAnswers({ input, answers: { t43: { choice: "once", at: 999_000 } } });
  const t43 = allowed.terminals.find((t) => t.address === "t43");
  assert.equal(t43.status, "working");
  assert.equal(t43.status_ms, 999_000);
  assert.deepEqual(t43.report, { app: "claude-code", state: "working", kind: null, msg: "Wiring parser into a mod pane" });
  const denied = withDemoAnswers({ input, answers: { t43: { choice: "deny", at: 999_000 } } }).terminals.find((t) => t.address === "t43");
  assert.equal(denied.status, "idle");
  assert.equal(denied.report.msg, "Waiting for direction");
  // An answer for an agent that waits on no permission changes nothing.
  const t61 = withDemoAnswers({ input, answers: { t61: { choice: "once", at: 1 } } }).terminals.find((t) => t.address === "t61");
  assert.equal(t61.status, "blocked");
});

// ---------- Clean mode's ask (slice 4.2) ----------

const QUESTION_STATUS = { app: "claude-code", state: "blocked", kind: "question", msg: "answer: Which color do you prefer? (Red · Blue)" };

test("parseAnswerMsg: hc's question msg gives the question and the options in order", () => {
  assert.deepEqual(parseAnswerMsg(QUESTION_STATUS.msg), { question: "Which color do you prefer?", labels: ["Red", "Blue"] });
  assert.deepEqual(parseAnswerMsg("answer: Go on?"), { question: "Go on?", labels: [] });
  assert.equal(parseAnswerMsg("approve Bash: ls"), null);
  assert.equal(parseAnswerMsg(null), null);
});

test("note text: a question shows without its answer prefix and options, a permission as Tool · arg", () => {
  assert.equal(getNoteText("answer: Merge two sections of code.md? (Yes · No)"), "Merge two sections of code.md?");
  assert.equal(getNoteText("answer: Which way?"), "Which way?");
  assert.equal(getNoteText("approve Bash: python3 readview.py"), "Bash · python3 readview.py");
  assert.equal(getNoteText("Bash · python3 readview.py"), "Bash · python3 readview.py");
  assert.equal(getNoteText("  writing bin/omnia-task "), "writing bin/omnia-task");
  assert.equal(getNoteText(""), null);
  assert.equal(getNoteText(null), null);
});
