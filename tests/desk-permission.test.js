import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getPendingAsk, getScreenAsk, getTranscriptAsk, getAnswerKey, parseApproveMsg, isPermissionWait,
  getDemoAsk, getDemoSession, withDemoAnswers, DEFAULT_OPTIONS, DEFAULT_KEYS, getNoteText,
} from "../gh44-omnia/mods/gh44-desk/model/permission.js";
import {
  getCleanAsk, getScreenQuestion, parseAnswerMsg, isQuestionWait, getDigitAnswer, getInputPlaceholder, getSessionLabel, getAnswerSteps,
  withDemoAsks, withDemoAskSession, getDemoScreen, getDemoReply, DEMO_QUESTION, DEMO_REPLY_MS,
} from "../gh44-omnia/mods/gh44-desk/model/permission.js";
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

test("isQuestionWait: hc's question record or a member that needs you for a Question", () => {
  assert.equal(isQuestionWait(QUESTION_STATUS), true);
  assert.equal(isQuestionWait({ state: "needs", reason: "Question" }), true);
  // A child's blocked report to its lead is red with reason Question: no menu waits there.
  assert.equal(isQuestionWait({ state: "blocked", reason: "Question" }), false);
  assert.equal(isQuestionWait(BASH.status), false);
  assert.equal(isQuestionWait(null), false);
});

test("getScreenQuestion: the AskUserQuestion menu with descriptions, free text left out", () => {
  const q = getScreenQuestion(evidence("c10-screen-question.txt"));
  assert.deepEqual(q, {
    status: "ok",
    title: "Color",
    question: "Which color do you prefer?",
    options: [{ key: "1", label: "Red", description: "Choose red" }, { key: "2", label: "Blue", description: "Choose blue" }],
    hasOther: true, otherKey: "3", isMulti: false, checked: [], cursor: 0, rowCount: 3, tabs: null,
  });
  assert.equal(getScreenQuestion("no menu here"), null);
  assert.equal(getScreenQuestion(""), null);
});

// Claude Code 2.1's menus, read from a scratch agent (round 8).
const RULE_LINE = "─".repeat(40);
const MULTI_SCREEN = [RULE_LINE, "  Ask · Fruits", "", "  Fruits?", "  ❯ 1. [✔] Apple", "           Apple", "    2. [ ] Pear", "           Pear",
  "    3. [ ] Type something else", "       Submit", "", "  ↑/↓ to navigate · space to toggle · esc to cancel"].join("\n");
const TABS_SCREEN = [RULE_LINE, "  Ask  Fruits ✔   Size   Submit", "", "  Size?", "  ❯ 1. Small", "       Small", "    2. Large", "       Large",
  "    3. Type something else", "", "  ↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel"].join("\n");
const TABS_MULTI_SCREEN = [RULE_LINE, "  Ask  Fruits   Size   Submit", "", "  Fruits?", "  ❯ 1. [ ] Apple", "           Apple", "    2. [ ] Pear", "           Pear",
  "    3. [ ] Type something else", "       Next", "", "  ↑/↓ to navigate · ←/→ to switch · space to toggle · esc to cancel"].join("\n");
const REVIEW_SCREEN = [RULE_LINE, "  Ask  Fruits ✔   Size ✔   Submit", "", "  Fruits:  Apple", "  Size:    Large", "", "  ❯ 1. Submit answers", "    2. Cancel",
  "", "  ↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel"].join("\n");

test("getScreenQuestion: a multi-select's boxes, ticks and Submit row", () => {
  const q = getScreenQuestion(MULTI_SCREEN);
  assert.equal(q?.isMulti, true);
  assert.deepEqual(q?.options.map((o) => o.label), ["Apple", "Pear"]);
  assert.deepEqual(q?.checked, ["1"]);
  assert.equal(q?.otherKey, "3");
  assert.equal(q?.rowCount, 3);
  assert.equal(q?.cursor, 0);
  assert.equal(q?.tabs, null);
  assert.equal(q?.question, "Fruits?");
  // ❯ on Submit: the row after the options.
  assert.equal(getScreenQuestion(MULTI_SCREEN.replace("  ❯ 1.", "    1.").replace("       Submit", "     ❯ Submit"))?.cursor, 3);
});

test("getScreenQuestion: several questions give their tabs, the shown one and the review", () => {
  const q = getScreenQuestion(TABS_SCREEN);
  assert.deepEqual(q?.tabs, [{ label: "Fruits", isDone: true }, { label: "Size", isDone: false }, { label: "Submit", isDone: false }]);
  assert.equal(q?.question, "Size?");
  assert.equal(q?.title, null);
  assert.deepEqual(q?.options.map((o) => o.label), ["Small", "Large"]);
  const multi = getScreenQuestion(TABS_MULTI_SCREEN);
  assert.equal(multi?.isMulti, true);
  assert.equal(multi?.rowCount, 3);
  const review = getScreenQuestion(REVIEW_SCREEN);
  assert.equal(review?.question, "Fruits: Apple · Size: Large");
  assert.deepEqual(review?.options.map((o) => `${o.key} ${o.label}`), ["1 Submit answers", "2 Cancel"]);
});

test("getAnswerSteps: a deny with a reason moves to No, presses tab, then types it", () => {
  const ask = getCleanAsk({ status: BASH.status, screen: BASH.screen });
  assert.deepEqual(getAnswerSteps({ cleanAsk: ask, answer: { kind: "denyWithReason", text: "Use a fixed name" } }), [
    { kind: "keys", keys: ["down", "down", "tab"] }, { kind: "text", text: "Use a fixed name" },
  ]);
  // From a cursor below No it moves up.
  assert.deepEqual(getAnswerSteps({ cleanAsk: { ...ask, cursor: 3 }, answer: { kind: "denyWithReason", text: "x" } })?.[0], { kind: "keys", keys: ["up", "tab"] });
  const question = getCleanAsk({ status: QUESTION_STATUS, screen: evidence("c10-screen-question.txt") });
  assert.equal(getAnswerSteps({ cleanAsk: question, answer: { kind: "denyWithReason", text: "x" } }), null);
});

test("getAnswerSteps: your own answer presses Type something else, then types it", () => {
  const question = getCleanAsk({ status: QUESTION_STATUS, screen: evidence("c10-screen-question.txt") });
  assert.deepEqual(getAnswerSteps({ cleanAsk: question, answer: { kind: "other", text: "Green" } }), [{ kind: "keys", keys: ["3"] }, { kind: "text", text: "Green" }]);
  const fromMsg = getCleanAsk({ status: { state: "needs", reason: "Question", msg: QUESTION_STATUS.msg } });
  assert.equal(getAnswerSteps({ cleanAsk: fromMsg, answer: { kind: "other", text: "Green" } }), null);
});

test("getAnswerSteps: a multi-select toggles what changed, moves to Submit and presses enter", () => {
  const multi = getCleanAsk({ status: QUESTION_STATUS, screen: MULTI_SCREEN });
  // Apple is ticked already: Pear toggles on, Apple stays.
  assert.deepEqual(getAnswerSteps({ cleanAsk: multi, answer: { kind: "picks", keys: ["1", "2"], text: null } }), [
    { kind: "keys", keys: ["2", "down", "down", "down", "enter"] },
  ]);
  assert.deepEqual(getAnswerSteps({ cleanAsk: multi, answer: { kind: "picks", keys: [], text: null } }), [
    { kind: "keys", keys: ["1", "down", "down", "down", "enter"] },
  ]);
  // Your own answer: its box, its row, the text (its enter moves to Submit), then enter.
  assert.deepEqual(getAnswerSteps({ cleanAsk: multi, answer: { kind: "picks", keys: ["1"], text: "Mango" } }), [
    { kind: "keys", keys: ["3", "down", "down"] }, { kind: "text", text: "Mango" }, { kind: "keys", keys: ["enter"] },
  ]);
  const single = getCleanAsk({ status: QUESTION_STATUS, screen: TABS_SCREEN });
  assert.equal(getAnswerSteps({ cleanAsk: single, answer: { kind: "picks", keys: ["1"], text: null } }), null);
});

test("getCleanAsk: a permission carries the screen's ask", () => {
  const ask = getCleanAsk({ status: BASH.status, screen: BASH.screen });
  assert.equal(ask?.kind, "permission");
  assert.equal(ask?.kind === "permission" && ask.ask.tool, "Bash");
  assert.deepEqual(ask?.kind === "permission" && ask.ask.options.map((o) => o.key), ["1", "2", "3"]);
});

test("getCleanAsk: a question from the screen, else from hc's msg", () => {
  const fromScreen = getCleanAsk({ status: QUESTION_STATUS, screen: evidence("c10-screen-question.txt") });
  assert.equal(fromScreen?.kind, "question");
  assert.equal(fromScreen?.kind === "question" && fromScreen.options[0].description, "Choose red");
  const fromMsg = getCleanAsk({ status: { state: "needs", reason: "Question", msg: QUESTION_STATUS.msg } });
  assert.deepEqual(fromMsg, {
    kind: "question", title: null, question: "Which color do you prefer?", hasOther: false, otherKey: null, isMulti: false, checked: [], cursor: 0, rowCount: 2, tabs: null,
    options: [{ key: "1", label: "Red", description: null }, { key: "2", label: "Blue", description: null }],
  });
  // No options anywhere: only the terminal can answer.
  assert.deepEqual(getCleanAsk({ status: { state: "blocked", kind: "question", msg: "answer: Go on?" } }), { kind: "terminal", reason: "menu", question: "Go on?" });
});

test("getCleanAsk: auth and an unnamed wait go to the terminal; other states draw nothing", () => {
  assert.deepEqual(getCleanAsk({ status: { state: "blocked", kind: "auth", msg: "sign in" } }), { kind: "terminal", reason: "auth", question: "sign in" });
  assert.deepEqual(getCleanAsk({ status: { state: "needs", reason: "Sign in", msg: null } }), { kind: "terminal", reason: "auth", question: null });
  assert.deepEqual(getCleanAsk({ status: { state: "needs", reason: null, msg: null } }), { kind: "terminal", reason: "menu", question: null });
  assert.equal(getCleanAsk({ status: { state: "working", reason: null } }), null);
  assert.equal(getCleanAsk({ status: { state: "blocked", reason: "Error" } }), null);
  assert.equal(getCleanAsk({ status: null }), null);
});

test("getDigitAnswer: a digit answers the option it names on the menu shown", () => {
  const bash = getCleanAsk({ status: BASH.status, screen: BASH.screen });
  assert.deepEqual(getDigitAnswer({ text: "1", cleanAsk: bash }), { kind: "permission", choice: "once", key: "1" });
  assert.deepEqual(getDigitAnswer({ text: " 2 ", cleanAsk: bash }), { kind: "permission", choice: "session", key: "2" });
  assert.deepEqual(getDigitAnswer({ text: "3", cleanAsk: bash }), { kind: "permission", choice: "deny", key: "3" });
  assert.equal(getDigitAnswer({ text: "4", cleanAsk: bash }), null);
  assert.equal(getDigitAnswer({ text: "12", cleanAsk: bash }), null);
  assert.equal(getDigitAnswer({ text: "yes", cleanAsk: bash }), null);
  // A two-option menu denies with 2.
  const two = getCleanAsk({ status: BASH.status, screen: ["────", " Bash command", " ls", " Do you want to proceed?", " ❯ 1. Yes", "   2. No"].join("\n") });
  assert.deepEqual(getDigitAnswer({ text: "2", cleanAsk: two }), { kind: "permission", choice: "deny", key: "2" });
  const question = getCleanAsk({ status: QUESTION_STATUS, screen: evidence("c10-screen-question.txt") });
  assert.deepEqual(getDigitAnswer({ text: "2", cleanAsk: question }), { kind: "question", key: "2", label: "Blue" });
  // 3 is "Type something else": not an answer a key gives here.
  assert.equal(getDigitAnswer({ text: "3", cleanAsk: question }), null);
  assert.equal(getDigitAnswer({ text: "1", cleanAsk: { kind: "terminal", reason: "auth", question: null } }), null);
  assert.equal(getDigitAnswer({ text: "1", cleanAsk: null }), null);
});

test("getInputPlaceholder: what typing does while something waits", () => {
  const demo = getCleanAsk({ status: { state: "needs", reason: "Permission", msg: "approve Bash: python3 x" } });
  assert.equal(getInputPlaceholder({ label: "2 · clean-view", cleanAsk: demo }), "Or tell 2 · clean-view what to do instead, ↵ denies with it");
  const question = getCleanAsk({ status: QUESTION_STATUS, screen: evidence("c10-screen-question.txt") });
  assert.equal(getInputPlaceholder({ label: "x", cleanAsk: question }), "Or type your own answer, ↵ sends it");
  const multi = getCleanAsk({ status: QUESTION_STATUS, screen: MULTI_SCREEN });
  assert.equal(getInputPlaceholder({ label: "x", cleanAsk: multi }), "Add your own answer, or ↵ to submit the picks");
  const fromMsg = getCleanAsk({ status: { state: "needs", reason: "Question", msg: QUESTION_STATUS.msg } });
  assert.equal(getInputPlaceholder({ label: "x", cleanAsk: fromMsg }), "Pick 1–2");
  assert.equal(getInputPlaceholder({ label: "2 · clean-view", cleanAsk: null }), "Message 2 · clean-view");
  assert.equal(getInputPlaceholder({ label: "lead", cleanAsk: { kind: "terminal", reason: "menu", question: null } }), "Message lead");
});

test("getSessionLabel: the second key's label from the menu's words", () => {
  const ask = (label, extra = {}) => ({ tool: "Bash", command: "python3 readview.py --x", why: null, question: null, options: [
    { key: "1", label: "Yes", choice: "once" }, { key: "2", label, choice: "session" }, { key: "3", label: "No", choice: "deny" }], ...extra });
  assert.equal(getSessionLabel(ask("Yes, for this session")), "Allow python3 this session");
  assert.equal(getSessionLabel(ask("Yes, and don't ask again for python3 commands in /Users/x/omnia-v2")), "Allow python3 this session");
  assert.equal(getSessionLabel(ask("Yes, and don't ask again for example.com")), "Allow example.com this session");
  assert.equal(getSessionLabel(ask("Yes, and switch to auto mode · auto mode handles these prompts for you")), "Switch to auto mode");
  assert.equal(getSessionLabel(ask("Yes, and switch to accept edits (auto-approve file edits and common file commands) for this session (shift+tab)")), "Switch to accept edits");
  assert.equal(getSessionLabel(ask("Yes, for this session", { tool: "Edit", command: "/a/b.txt" })), "Allow this session");
  assert.equal(getSessionLabel({ ...ask("x"), options: [{ key: "1", label: "Yes", choice: "once" }, { key: "2", label: "No", choice: "deny" }] }), null);
  // Real screens.
  assert.equal(getSessionLabel(getPendingAsk({ status: FETCH.status, screen: FETCH.screen })), "Allow example.com this session");
  assert.equal(getSessionLabel(getPendingAsk({ status: EDIT.status, screen: EDIT.screen })), "Switch to accept edits");
});

test("demo question: withDemoAsks makes the member wait, its screen parses, an answer works on", () => {
  const input = getDemoInput({ now: 1_000_000 });
  assert.equal(withDemoAsks({ input, questions: {}, sends: {}, now: 1_000_000 }), input);
  const asked = withDemoAsks({ input, questions: { t44: { at: 990_000 } }, now: 1_000_000 }).terminals.find((t) => t.address === "t44");
  assert.equal(asked.status, "blocked");
  assert.equal(asked.report.kind, "question");
  assert.equal(asked.status_ms, 990_000);
  const ask = getCleanAsk({ status: asked.report, screen: getDemoScreen({ question: { at: 990_000 } }) });
  assert.equal(ask?.kind, "question");
  assert.equal(ask?.kind === "question" && ask.question, "Where should omnia-task keep the task doc?");
  assert.deepEqual(ask?.kind === "question" && ask.options.map((o) => [o.key, o.label]), [["1", "hc doc"], ["2", "JSON file"]]);
  const answer = { key: "1", label: "hc doc", at: 995_000 };
  const answered = withDemoAsks({ input, questions: { t44: { at: 990_000, answer } }, now: 1_000_000 }).terminals.find((t) => t.address === "t44");
  assert.equal(answered.status, "working");
  assert.equal(answered.report.msg, DEMO_QUESTION.note);
  assert.equal(getDemoScreen({ question: { at: 990_000, answer } }), null);
  const session = withDemoAskSession({ entries: DEMO_SHARED.sessions.t44, question: { at: 990_000, answer }, now: 1_000_000 });
  assert.deepEqual(session.at(-1), { k: "say", text: "Going with **hc doc**. Writing the helpers in `bin/omnia-task` next." });
});

test("demo send: the member works for 1.4 s, then the comp's reply lands and it is idle", () => {
  const input = getDemoInput({ now: 1_000_000 });
  const sends = { t42: [{ text: "Add the 1280px sizes\nand more", at: 1_000_000 - 500 }] };
  const working = withDemoAsks({ input, sends, now: 1_000_000 }).terminals.find((t) => t.address === "t42");
  assert.equal(working.status, "working");
  assert.equal(working.report.msg, "Working on your message");
  const mid = withDemoAskSession({ entries: DEMO_SHARED.sessions.t42, sends: sends.t42, now: 1_000_000 });
  assert.deepEqual(mid.at(-1), { k: "user", text: "Add the 1280px sizes\nand more" });
  const later = 1_000_000 - 500 + DEMO_REPLY_MS;
  const idle = withDemoAsks({ input, sends, now: later }).terminals.find((t) => t.address === "t42");
  assert.equal(idle.status, "idle");
  assert.equal(idle.status_ms, later);
  const done = withDemoAskSession({ entries: DEMO_SHARED.sessions.t42, sends: sends.t42, now: later });
  assert.deepEqual(done.at(-1), { k: "say", text: "Got it. Continuing with that: **Add the 1280px sizes**" });
  assert.equal(getDemoReply("x".repeat(70)), `Got it. Continuing with that: **${"x".repeat(60)}…**`);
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
