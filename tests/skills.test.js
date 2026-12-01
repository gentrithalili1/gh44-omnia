import { test } from "node:test";
import assert from "node:assert/strict";
import { readSkillNames, getSkillQuery, getSkillMatches, insertSkill } from "../gh44-omnia/mods/gh44-agents/skills.js";

test("skill names come from skills folders and command files, sorted, without repeats", () => {
  const stdout = "/Users/g/.claude/skills/gh44-debug/\n/Users/g/.claude/commands/ship-it.md\n/repo/.claude/skills/gh44-debug/\n/repo/.claude/skills/tdd/\n\n";
  assert.deepEqual(readSkillNames(stdout), ["gh44-debug", "ship-it", "tdd"]);
});

test("a /word right before the cursor is a query; a slash inside a path is not", () => {
  assert.deepEqual(getSkillQuery({ text: "/gh44", cursor: 5 }), { start: 0, typed: "gh44" });
  assert.deepEqual(getSkillQuery({ text: "fix it\n/", cursor: 8 }), { start: 7, typed: "" });
  assert.equal(getSkillQuery({ text: "see src/app", cursor: 11 }), null);
  assert.equal(getSkillQuery({ text: "/gh44 done", cursor: 10 }), null);
});

test("matches: names starting with the typed text first, then names holding it", () => {
  const skills = ["debug", "gh44-debug", "gh44-plan", "tdd"];
  assert.deepEqual(getSkillMatches({ skills, typed: "gh44", limit: 5 }), ["gh44-debug", "gh44-plan"]);
  assert.deepEqual(getSkillMatches({ skills, typed: "deb", limit: 5 }), ["debug", "gh44-debug"]);
  assert.deepEqual(getSkillMatches({ skills, typed: "", limit: 2 }), ["debug", "gh44-debug"]);
});

test("picking a skill replaces the typed /word and puts the cursor after it", () => {
  assert.deepEqual(insertSkill({ text: "/gh4", cursor: 4, start: 0, name: "gh44-debug" }), { text: "/gh44-debug ", cursor: 12 });
  assert.deepEqual(insertSkill({ text: "a /gh then b", cursor: 5, start: 2, name: "gh44-plan" }), { text: "a /gh44-plan then b", cursor: 13 });
});
