import { test } from "node:test";
import assert from "node:assert/strict";
import { readSkills, getSkillQuery, getSkillMatches, getCaretLine, insertSkill } from "../gh44-omnia/mods/gh44-agents/skills.js";

test("skills come from skills folders and command files, sorted, without repeats, with their descriptions", () => {
  const stdout = "/Users/g/.claude/skills/gh44-debug/\tDiagnose a bug.\n/Users/g/.claude/commands/ship-it.md\t\"Ship it.\"\n/repo/.claude/skills/gh44-debug/\tOther\n/repo/.claude/skills/tdd/\t\n\n";
  assert.deepEqual(readSkills(stdout), [
    { name: "gh44-debug", description: "Diagnose a bug." },
    { name: "ship-it", description: "Ship it." },
    { name: "tdd", description: "" },
  ]);
});

test("a /word right before the cursor is a query; a slash inside a path is not", () => {
  assert.deepEqual(getSkillQuery({ text: "/gh44", cursor: 5 }), { start: 0, typed: "gh44" });
  assert.deepEqual(getSkillQuery({ text: "fix it\n/", cursor: 8 }), { start: 7, typed: "" });
  assert.equal(getSkillQuery({ text: "see src/app", cursor: 11 }), null);
  assert.equal(getSkillQuery({ text: "/gh44 done", cursor: 10 }), null);
});

const named = (/** @type {string[]} */ names) => names.map((name) => ({ name, description: "" }));
const namesOf = (/** @type {{ name: string }[]} */ skills) => skills.map((s) => s.name);

test("matches: names starting with the typed text first, then a word starting with it, then names holding it", () => {
  const skills = named(["apple-design", "debug", "gh44-debug", "gh44-plan", "tdd", "frontend-design"]);
  assert.deepEqual(namesOf(getSkillMatches({ skills, typed: "gh44", limit: 5 })), ["gh44-debug", "gh44-plan"]);
  assert.deepEqual(namesOf(getSkillMatches({ skills, typed: "deb", limit: 5 })), ["debug", "gh44-debug"]);
  assert.deepEqual(namesOf(getSkillMatches({ skills, typed: "d", limit: 6 })), ["debug", "apple-design", "gh44-debug", "frontend-design", "tdd"]);
  assert.deepEqual(namesOf(getSkillMatches({ skills, typed: "", limit: 2 })), ["apple-design", "debug"]);
});

test("matches: a camelCase word start counts", () => {
  assert.deepEqual(namesOf(getSkillMatches({ skills: named(["myDeploy", "undo"]), typed: "d", limit: 5 })), ["myDeploy", "undo"]);
});

test("caret line: counts newlines and wrapped lines before the cursor", () => {
  assert.equal(getCaretLine({ text: "abc", cursor: 3, charsPerLine: 10 }), 0);
  assert.equal(getCaretLine({ text: "a\nb\n/d", cursor: 6, charsPerLine: 10 }), 2);
  assert.equal(getCaretLine({ text: "x".repeat(25), cursor: 25, charsPerLine: 10 }), 2);
  assert.equal(getCaretLine({ text: "x".repeat(25) + "\n/", cursor: 27, charsPerLine: 10 }), 3);
});

test("picking a skill replaces the typed /word and puts the cursor after it", () => {
  assert.deepEqual(insertSkill({ text: "/gh4", cursor: 4, start: 0, name: "gh44-debug" }), { text: "/gh44-debug ", cursor: 12 });
  assert.deepEqual(insertSkill({ text: "a /gh then b", cursor: 5, start: 2, name: "gh44-plan" }), { text: "a /gh44-plan then b", cursor: 13 });
});
