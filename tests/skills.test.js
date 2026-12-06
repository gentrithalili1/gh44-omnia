import { test } from "node:test";
import assert from "node:assert/strict";
import { readSkills, getCaretLine } from "../gh44-omnia/mods/gh44-agents/skills.js";

test("skills come from skills folders and command files, sorted, without repeats, with their descriptions", () => {
  const stdout = "/Users/g/.claude/skills/gh44-debug/\tDiagnose a bug.\n/Users/g/.claude/commands/ship-it.md\t\"Ship it.\"\n/repo/.claude/skills/gh44-debug/\tOther\n/repo/.claude/skills/tdd/\t\n\n";
  assert.deepEqual(readSkills(stdout), [
    { name: "gh44-debug", description: "Diagnose a bug." },
    { name: "ship-it", description: "Ship it." },
    { name: "tdd", description: "" },
  ]);
});

test("caret line: counts newlines and wrapped lines before the cursor", () => {
  assert.equal(getCaretLine({ text: "abc", cursor: 3, charsPerLine: 10 }), 0);
  assert.equal(getCaretLine({ text: "a\nb\n/d", cursor: 6, charsPerLine: 10 }), 2);
  assert.equal(getCaretLine({ text: "x".repeat(25), cursor: 25, charsPerLine: 10 }), 2);
  assert.equal(getCaretLine({ text: "x".repeat(25) + "\n/", cursor: 27, charsPerLine: 10 }), 3);
});
