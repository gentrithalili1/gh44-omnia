import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getTranscriptEntries, getCleanBlocks, getWorkingLine, parseChildReport, getInlineRuns, getReplyMarkdown, getPromptMarkdown, getPromptRuns, escapeMarkdown, getMarkdownLinkText, getRunWords,
  getTranscriptStep, getModeToggle, getMemberMode, MAX_BLOCKS,
} from "../gh44-omnia/mods/gh44-desk/model/clean.js";
import { DEMO_SHARED } from "../gh44-omnia/mods/gh44-desk/model/demoData.js";

// Claude Code 2.1.353 transcript lines in their real shapes (keys, meta, sidechain, tool results,
// hc-wrapped messages, slash commands), with made-up text.
const LINES = readFileSync(new URL("./fixtures/desk-clean/transcript.jsonl", import.meta.url), "utf8").split("\n").filter(Boolean);

test("transcript entries: string prompts, not tool results, meta or Claude Code's own notes", () => {
  const entries = getTranscriptEntries(LINES);
  const users = entries.filter((e) => e.k === "user").map((e) => e.text);
  assert.deepEqual(users, [
    "Spike clean mode: render the transcript in a mod pane",
    "/clear",
    "Look at this layout\n[Image #1]",
  ]);
});

test("transcript entries: assistant text, not tool_use, thinking or sidechains", () => {
  const says = getTranscriptEntries(LINES).filter((e) => e.k === "say").map((e) => e.text);
  assert.equal(says.length, 2);
  assert.equal(says[0], "I'll read the session id from the `revive.session` label first.");
  assert.match(says[1], /^\*\*1 · audit\*\* is done/);
});

test("transcript entries: child reports, wrapped in <hc> or plain, are reports", () => {
  const reports = getTranscriptEntries(LINES).filter((e) => e.k === "report").map((e) => e.text);
  assert.equal(reports.length, 2);
  assert.match(reports[0], /^\[omnia\] child audit \(t42\) done/);
  assert.match(reports[1], /needs-permission/);
});

test("transcript entries: a bad line or an api-request blob is skipped", () => {
  assert.deepEqual(getTranscriptEntries(["{not json", JSON.stringify({ type: "api-request-blob", message: { role: "user", content: "x" } })]), []);
});

test("parseChildReport: name, address, state and result", () => {
  assert.deepEqual(parseChildReport("[omnia] child audit (t42) done: written,\n  253 lines.</hc>"), {
    name: "audit", address: "t42", state: "done", word: "done", result: "written, 253 lines.",
  });
  assert.equal(parseChildReport("[omnia] child x (mini/t9z) needs-permission: run it")?.state, "needs");
  assert.equal(parseChildReport("[omnia] child x (t9) blocked")?.result, "");
  assert.equal(parseChildReport("hello"), null);
});

test("blocks: prompts, replies and reports in order, reports named by label", () => {
  const blocks = getCleanBlocks({ entries: getTranscriptEntries(LINES), state: "done", labels: { t42: "1 · audit" } });
  assert.deepEqual(blocks.map((b) => b.kind), ["prompt", "reply", "report", "note", "prompt", "prompt", "reply", "report"]);
  assert.deepEqual(blocks[3], { kind: "note", id: "b3", note: "message", from: "lead", text: "Lead here: keep the reports short." });
  const report = blocks[2];
  assert.equal(report.kind, "report");
  assert.equal(report.kind === "report" && report.label, "1 · audit");
  assert.equal(report.kind === "report" && report.word, "done");
  const last = blocks[7];
  assert.equal(last.kind === "report" && last.label, "clean-view");
  assert.equal(last.kind === "report" && last.word, "needs permission");
  assert.deepEqual(blocks[5].kind === "prompt" && blocks[5].lines, ["Look at this layout", "[Image #1]"]);
});

test("blocks: hiding reports (Settings › Child reports in clean mode)", () => {
  const blocks = getCleanBlocks({ entries: getTranscriptEntries(LINES), state: "done", showReports: false });
  assert.equal(blocks.some((b) => b.kind === "report"), false);
});

test("blocks: the working line follows the member's state", () => {
  const entries = [{ k: "user", text: "go" }];
  assert.deepEqual(getCleanBlocks({ entries, state: "working", wait: "6m" }).at(-1), { kind: "working", id: "working", state: "working", text: "Working · 6m" });
  assert.deepEqual(getCleanBlocks({ entries, state: "quiet", wait: "12m" }).at(-1), { kind: "working", id: "working", state: "quiet", text: "Working, no output for 12m" });
  assert.equal(getCleanBlocks({ entries, state: "needs", wait: "6m" }).at(-1)?.kind, "prompt");
  assert.equal(getWorkingLine({ state: "working", wait: "" })?.text, "Working");
  assert.equal(getWorkingLine({ state: "idle", wait: "1m" }), null);
});

test("blocks: the comp's demo sessions (tools, thinking, asks and status dropped)", () => {
  const blocks = getCleanBlocks({ entries: DEMO_SHARED.sessions.t43, state: "needs" });
  assert.deepEqual(blocks.map((b) => b.kind), ["prompt", "reply", "reply"]);
  const lead = getCleanBlocks({ entries: DEMO_SHARED.sessions.t41, state: "working", wait: "4m", labels: { t42: "1 · audit" } });
  assert.deepEqual(lead.map((b) => b.kind), ["prompt", "reply", "report", "reply", "working"]);
});

test("blocks: only the newest MAX_BLOCKS, with stable ids", () => {
  const entries = Array.from({ length: MAX_BLOCKS + 5 }, (_, i) => ({ k: "say", text: `r${i}` }));
  const blocks = getCleanBlocks({ entries, state: "idle" });
  assert.equal(blocks.length, MAX_BLOCKS);
  assert.equal(blocks[0].id, "b5");
});

test("inline runs: strong, em and code, code inside strong stays code", () => {
  assert.deepEqual(getInlineRuns("run `readview.py` now"), [
    { text: "run ", style: "plain" }, { text: "readview.py", style: "code" }, { text: " now", style: "plain" },
  ]);
  assert.deepEqual(getInlineRuns("**2 · clean-view**: *soon*"), [
    { text: "2 · clean-view", style: "strong" }, { text: ": ", style: "plain" }, { text: "soon", style: "em" },
  ]);
  assert.deepEqual(getInlineRuns("**`x` done**"), [{ text: "x", style: "code" }, { text: " done", style: "strong" }]);
  assert.deepEqual(getInlineRuns("a * b * c"), [{ text: "a * b * c", style: "plain" }]);
});

test("reply markdown: line breaks kept, bare addresses and address code spans as links, fences untouched", () => {
  const md = getReplyMarkdown("## Plan\nsee localhost:4444/x. or `https://a.b/c`, keep [x](https://y.z) and `npm i`\n\n```js\nconst a = \"localhost:3000\";\n```");
  assert.deepEqual(md.split("\n"), [
    "## Plan  ",
    "see [localhost:4444/x](http://localhost:4444/x). or [https://a\\.b/c](https://a.b/c), keep [x](https://y.z) and `npm i`  ",
    "",
    "```js",
    "const a = \"localhost:3000\";",
    "```",
  ]);
});

test("prompt markdown: what you typed shows as is, addresses as links", () => {
  assert.equal(escapeMarkdown("    *hi* [a](b) #1 <div>"), "\u00A0\u00A0\u00A0\u00A0\\*hi\\* \\[a\\]\\(b\\) \\#1 \\<div\\>");
  assert.equal(escapeMarkdown(""), "\u00A0");
  assert.equal(getPromptMarkdown(getPromptRuns("open localhost:4444, ok_1")), "open [localhost:4444](http://localhost:4444), ok\\_1");
});

test("markdown link text: the words a clicked link names, its address when not found", () => {
  const markdown = "ask [1 · joke\\-1](http://omnia.localhost/agent/t267) now";
  assert.equal(getMarkdownLinkText({ markdown, url: "http://omnia.localhost/agent/t267" }), "1 · joke-1");
  assert.equal(getMarkdownLinkText({ markdown, url: "https://x.y" }), "https://x.y");
});

test("run words: words keep style and the space after them", () => {
  assert.deepEqual(getRunWords([{ text: "run ", style: "plain" }, { text: "a.py", style: "code" }, { text: ", ok", style: "plain" }]), [
    { text: "run", style: "plain", isSpaced: true },
    { text: "a.py", style: "code", isSpaced: false },
    { text: ",", style: "plain", isSpaced: true },
    { text: "ok", style: "plain", isSpaced: false },
  ]);
});

test("transcript step: the first read starts 2 MB before the end, then from the offset", () => {
  assert.deepEqual(getTranscriptStep({ size: 3_000_000, offset: null }), { from: 3_000_000 - 2_097_152, isFirst: true });
  assert.deepEqual(getTranscriptStep({ size: 100, offset: null }), { from: 0, isFirst: true });
  assert.deepEqual(getTranscriptStep({ size: 500, offset: 400 }), { from: 400, isFirst: false });
  // A shorter file is a new one (a rewrite): read it again from its tail.
  assert.deepEqual(getTranscriptStep({ size: 50, offset: 400 }), { from: 0, isFirst: true });
  assert.equal(getTranscriptStep({ size: 400, offset: 400 }), null);
});

test("⌘\\ flips the stage member's mode on a team tab without a diff", () => {
  const tab = { kind: "team", root: "t41", focus: "t43", diff: null };
  assert.deepEqual(getModeToggle({ tab, modes: {} }), { id: "t43", mode: "clean" });
  assert.deepEqual(getModeToggle({ tab, modes: { t43: "clean" } }), { id: "t43", mode: "term" });
  assert.deepEqual(getModeToggle({ tab: { ...tab, focus: null }, modes: null }), { id: "t41", mode: "clean" });
  assert.equal(getModeToggle({ tab: { ...tab, diff: { path: "a" } }, modes: {} }), null);
  assert.equal(getModeToggle({ tab: { kind: "shell", term: "t80" }, modes: {} }), null);
  assert.equal(getModeToggle({ tab: null, modes: {} }), null);
  assert.equal(getMemberMode({ modes: { t1: "weird" }, id: "t1" }), "term");
});

// Round 7 item 15: a sub agent's report typed while the lead works is a queued_command attachment.
const queued = (prompt, commandMode = "prompt") => JSON.stringify({
  type: "attachment", isSidechain: false, attachment: { type: "queued_command", prompt, commandMode },
});

test("transcript entries: messages queued mid-turn, a sub agent's report among them", () => {
  const entries = getTranscriptEntries([
    queued('<hc from="t267 joke-1">[omnia] child joke-1 (t267) done: Summary for lead: Joke delivered.</hc>'),
    queued("also check the footer"),
    queued("<task-notification>x</task-notification>", "task-notification"),
    JSON.stringify({ type: "attachment", attachment: { type: "hook_success", content: "x" } }),
  ]);
  assert.deepEqual(entries.map((e) => e.k), ["report", "user"]);
  const blocks = getCleanBlocks({ entries, state: "idle", labels: { t267: "1 · joke-1" } });
  assert.deepEqual(blocks[0], { kind: "report", id: "b0", state: "done", label: "1 · joke-1", address: "t267", word: "done", result: "Joke delivered." });
});

test("parseChildReport: the renamed wire format, and a report never named by its address", () => {
  assert.equal(parseChildReport("[omnia] sub agent joke-2 (t268) blocked: needs a token")?.state, "blocked");
  const blocks = getCleanBlocks({ entries: [{ k: "report", text: "[omnia] sub agent joke-2 (t268) done: ok" }], state: "idle" });
  assert.equal(blocks[0].kind === "report" && blocks[0].label, "joke-2");
});

test("transcript entries: a Skill call is a skill block, a typed slash command keeps its command", () => {
  const entries = getTranscriptEntries([
    JSON.stringify({ type: "user", message: { role: "user", content: "<command-message>gh44-plan</command-message>\n<command-name>/gh44-plan</command-name>\n<command-args>THU-1</command-args>" } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Opening the PR." }, { type: "tool_use", name: "Skill", input: { skill: "gh44-create-pr", args: "x" } }] } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: "ls" } }] } }),
  ]);
  const blocks = getCleanBlocks({ entries, state: "idle" });
  assert.deepEqual(blocks.map((b) => b.kind), ["prompt", "reply", "skill"]);
  assert.equal(blocks[0].kind === "prompt" && blocks[0].command, "/gh44-plan");
  assert.equal(blocks[2].kind === "skill" && blocks[2].name, "gh44-create-pr");
});

test("inline runs: markdown links keep their href, word by word", () => {
  const runs = getInlineRuns("🟢 [1 · joke-1](http://omnia.localhost/agent/t267) done");
  assert.deepEqual(runs, [
    { text: "🟢 ", style: "plain" },
    { text: "1 · joke-1", style: "link", href: "http://omnia.localhost/agent/t267" },
    { text: " done", style: "plain" },
  ]);
  assert.deepEqual(getRunWords(runs).filter((w) => w.style === "link").map((w) => w.href), Array(3).fill("http://omnia.localhost/agent/t267"));
  assert.deepEqual(getInlineRuns("`[a](http://x)`"), [{ text: "[a](http://x)", style: "code" }]);
});

test("transcript entries: the lead brief is a note, its topic stays your prompt", () => {
  const brief = "You are a lead agent (lead) now. These rules hold.\n\n**Never do the work yourself.**";
  const entries = getTranscriptEntries([
    JSON.stringify({ type: "user", message: { role: "user", content: `${brief}\n\nYour topic: open 4 sub agents` } }),
    JSON.stringify({ type: "user", message: { role: "user", content: "You are a lead now. Never do the work yourself." } }),
    JSON.stringify({ type: "user", message: { role: "user", content: "You are a lead, right?" } }),
  ]);
  assert.deepEqual(entries, [
    { k: "note", note: "brief", text: brief },
    { k: "user", text: "open 4 sub agents" },
    { k: "note", note: "brief", text: "You are a lead now. Never do the work yourself." },
    { k: "user", text: "You are a lead, right?" },
  ]);
  const blocks = getCleanBlocks({ entries, state: "idle" });
  assert.deepEqual(blocks.map((b) => b.kind), ["note", "prompt", "note", "prompt"]);
});

test("blocks: another agent's message names its sender by pane title, never by address", () => {
  const entries = getTranscriptEntries([JSON.stringify({ type: "user", message: { role: "user", content: '<hc from="t24z">Take the side note too.</hc>' } })]);
  assert.equal(getCleanBlocks({ entries, state: "idle", labels: { t24z: "Omnia redesign" } })[0].kind === "note" && getCleanBlocks({ entries, state: "idle", labels: { t24z: "Omnia redesign" } })[0].from, "Omnia redesign");
  const unnamed = getCleanBlocks({ entries, state: "idle" })[0];
  assert.equal(unnamed.kind === "note" && unnamed.from, null);
});

// The brief is found by its text: editing lead-brief.md's first line must break this test, not the view.
test("transcript entries: the lead brief as gh44-agents/lead-brief.md writes it is a note", () => {
  const brief = readFileSync(new URL("../gh44-omnia/mods/gh44-agents/lead-brief.md", import.meta.url), "utf8").trim();
  const entries = getTranscriptEntries([JSON.stringify({ type: "user", message: { role: "user", content: `${brief}\n\nYour topic: tell 4 jokes` } })]);
  assert.deepEqual(entries.map((e) => e.k), ["note", "user"], `Clean no longer finds the lead brief: update LEAD_BRIEF in model/clean.js to match "${brief.split("\n")[0]}"`);
  assert.equal(entries[0].note, "brief");
  assert.equal(entries[1].text, "tell 4 jokes");
});
