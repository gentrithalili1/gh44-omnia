import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getCleanQuery, getSkillMatches, isLocalAddress, getLinksRepo, getPluginArgs, readPluginSkills, getCleanSkills, CLAUDE_COMMANDS, LIST_PLUGIN_SKILLS,
} from "../gh44-omnia/mods/gh44-desk/model/cleanInput.js";

test("query: / only at the start of the message, @ and # after a space, never over a chip", () => {
  assert.deepEqual(getCleanQuery({ text: "/gh4", cursor: 4 }), { trigger: "/", start: 0, typed: "gh4" });
  assert.equal(getCleanQuery({ text: "see /tmp", cursor: 8 }), null);
  assert.deepEqual(getCleanQuery({ text: "look at @src/ma", cursor: 15 }), { trigger: "@", start: 8, typed: "src/ma" });
  assert.deepEqual(getCleanQuery({ text: "fix #12", cursor: 7 }), { trigger: "#", start: 4, typed: "12" });
  assert.equal(getCleanQuery({ text: "/gh44-plan now", cursor: 14 }), null);
  // A picked skill or PR is a chip: the caret right after its text opens no list over it.
  assert.equal(getCleanQuery({ text: "/gh44-plan", cursor: 10, taken: [{ start: 0, end: 10 }] }), null);
  assert.equal(getCleanQuery({ text: "fix #171", cursor: 8, taken: [{ start: 4, end: 8 }] }), null);
});

test("a member is local without a machine in its address; a # list's repo comes from its links", () => {
  assert.equal(isLocalAddress("t4"), true);
  assert.equal(isLocalAddress("mini/t4"), false);
  assert.equal(isLocalAddress(null), false);
  assert.equal(getLinksRepo([{ value: "https://github.com/gh44/gh44-omnia/pull/171" }]), "gh44-omnia");
  assert.equal(getLinksRepo([]), null);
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
