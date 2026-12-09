import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { READ_TRANSCRIPT, NO_READ, mergeTranscriptChunk, getTranscriptTexts, TAIL_LINES, WORK_LINES } from "../gh44-omnia/mods/gh44-omnia/context/transcript-read.js";

const prompt = (n) => JSON.stringify({ type: "user", message: { role: "user", content: `prompt ${n}` } });
const metaPrompt = (n) => JSON.stringify({ type: "user", isMeta: true, message: { role: "user", content: `meta ${n}` } });
const reply = (n) => JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: `reply ${n}` }] } });
const prCreate = (n) => JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: `create-${n}`, name: "Bash", input: { command: "gh pr create" } }] } });
const prLink = (n) => JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: `create-${n - 1}`, content: `https://github.com/o/r/pull/${n}` }] } });
const otherResult = (n) => JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: `read-${n}`, content: "see https://github.com/o/r" }] } });
const noise = (n) => JSON.stringify({ type: "system", note: `noise ${n}` });

/** @param {number} count */
const makeLines = (count) => Array.from({ length: count }, (_, i) => [prompt, reply, otherResult, prCreate, prLink, metaPrompt, noise][i % 7](i));

/** @param {{ path: string, previous: import("../gh44-omnia/mods/gh44-omnia/context/transcript-read.js").TranscriptRead }} params */
const readStep = ({ path, previous }) => {
  const r = spawnSync("sh", ["-c", READ_TRANSCRIPT, "sh", path, String(previous.size)], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return mergeTranscriptChunk({ output: r.stdout, previous });
};

const withFile = (run) => {
  const dir = mkdtempSync(join(tmpdir(), "omnia-transcript-"));
  try {
    run(join(dir, "t.jsonl"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("reading a transcript in appended steps gives what one read of the whole file gives", () => {
  withFile((path) => {
    const lines = makeLines(1500);
    writeFileSync(path, "");
    let read = NO_READ;
    for (const step of [1, 40, 59, 400, 3, 997]) {
      const start = read.lineCount;
      appendFileSync(path, lines.slice(start, start + step).map((l) => `${l}\n`).join(""));
      read = readStep({ path, previous: read }) ?? read;
    }
    const whole = readStep({ path, previous: NO_READ });
    assert.ok(whole);
    assert.equal(read.lineCount, 1500);
    assert.deepEqual(getTranscriptTexts(read), getTranscriptTexts(whole));
  });
});

test("the tail is the agent's lines among the last ones, the work its newest lines after up to 3 older prompts", () => {
  withFile((path) => {
    const lines = makeLines(1500);
    writeFileSync(path, lines.map((l) => `${l}\n`).join(""));
    const read = readStep({ path, previous: NO_READ });
    assert.ok(read);
    assert.deepEqual(read.tail.map((e) => e.line), lines.slice(-TAIL_LINES).filter((l) => l.includes('"type":"assistant"')));
    assert.equal(read.work.length, WORK_LINES);
    assert.equal(read.older.length, 3);
    assert.ok(read.older.every((e) => e.line.includes('"content":"prompt') && e.at < read.work[0].at));
    assert.ok(!read.work.some((e) => e.line.includes("meta ") || e.line.includes("noise ")));
    assert.ok(read.links.some((l) => l.includes("github.com/o/r/pull/4")));
    assert.ok(!read.links.some((l) => l.includes("noise ") || l.includes('"read-')));
  });
});

test("nothing new, a half-written last line, or a shrunk file", () => {
  withFile((path) => {
    writeFileSync(path, `${prompt(1)}\n${reply(1)}\n`);
    const first = readStep({ path, previous: NO_READ });
    assert.ok(first);
    assert.equal(readStep({ path, previous: first }), null);
    appendFileSync(path, reply(2).slice(0, 10));
    assert.equal(readStep({ path, previous: first }), null);
    appendFileSync(path, `${reply(2).slice(10)}\n`);
    const second = readStep({ path, previous: first });
    assert.ok(second);
    assert.equal(second.lineCount, 3);
    assert.deepEqual(second.tail.map((e) => e.line), [reply(1), reply(2)]);
    writeFileSync(path, `${prompt(9)}\n`);
    const fresh = readStep({ path, previous: second });
    assert.ok(fresh);
    assert.equal(fresh.lineCount, 1);
    assert.deepEqual(fresh.work.map((e) => e.line), [prompt(9)]);
  });
});
