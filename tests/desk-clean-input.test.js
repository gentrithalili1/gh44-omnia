import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getCleanQuery, getSkillMatches, insertCleanPick, getPluginArgs, readPluginSkills, getCleanSkills, CLAUDE_COMMANDS, LIST_PLUGIN_SKILLS,
} from "../gh44-omnia/mods/gh44-desk/model/cleanInput.js";

test("query: / only at the start of the message, @ after a space, # never", () => {
  assert.deepEqual(getCleanQuery({ text: "/gh4", cursor: 4 }), { trigger: "/", start: 0, typed: "gh4" });
  assert.equal(getCleanQuery({ text: "see /tmp", cursor: 8 }), null);
  assert.deepEqual(getCleanQuery({ text: "look at @src/ma", cursor: 15 }), { trigger: "@", start: 8, typed: "src/ma" });
  assert.equal(getCleanQuery({ text: "fix #12", cursor: 7 }), null);
  assert.equal(getCleanQuery({ text: "/gh44-plan now", cursor: 14 }), null);
});

test("pick: replaces the word, adds a space, the cursor after it", () => {
  assert.deepEqual(insertCleanPick({ text: "/gh", cursor: 3, query: { trigger: "/", start: 0, typed: "gh" }, value: "gh44-plan" }), { text: "/gh44-plan ", cursor: 11 });
  assert.deepEqual(insertCleanPick({ text: "read @sr now", cursor: 8, query: { trigger: "@", start: 5, typed: "sr" }, value: "src/a.js" }), { text: "read @src/a.js now", cursor: 15 });
});

test("skills: yours first, then plugins', then Claude Code's commands, each name once", () => {
  const skills = getCleanSkills({ own: [{ name: "gh44-plan", description: "Plan" }, { name: "clear", description: "mine" }], plugins: [{ name: "x:y", description: "" }] });
  assert.deepEqual(skills.slice(0, 3).map((s) => s.name), ["gh44-plan", "clear", "x:y"]);
  assert.equal(skills.filter((s) => s.name === "clear").length, 1);
  assert.equal(skills.length, 2 + 1 + CLAUDE_COMMANDS.length - 1);
  assert.deepEqual(getSkillMatches({ skills, typed: "pl", limit: 3 }).map((s) => s.name)[0], "gh44-plan");
});

test("plugins: enabled installs as arguments, their skills as plugin:name", () => {
  const installed = JSON.stringify({ plugins: { "a@m": [{ installPath: "/p/a" }], "b@m": [{ installPath: "/p/b" }], "c@m": [] } });
  const settings = JSON.stringify({ enabledPlugins: { "b@m": false } });
  assert.deepEqual(getPluginArgs({ installed, settings }), ["a=/p/a"]);
  assert.deepEqual(getPluginArgs({ installed: "{bad", settings: "" }), []);
  assert.deepEqual(readPluginSkills("a:one\t\"Does one\"\nnot a skill\na:one\tagain\n"), [{ name: "a:one", description: "Does one" }]);
  assert.match(LIST_PLUGIN_SKILLS, /^desc\(\) \{/);
});
