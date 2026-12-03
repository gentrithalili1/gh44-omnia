import { test } from "node:test";
import assert from "node:assert/strict";
import { getSettings, getSetupState, applySetupAnswers, addSkill, ASK_ACTION, CHECKS_ENTRY } from "../gh44-omnia/mods/gh44-omnia/settings.js";

const INSTALLED = ["gh44-code-review", "gh44-address-review", "gh44-resolve-conflicts", "gh44-plan", "gh44-implement", "my-review"];
/** @param {unknown} saved */
const settingsOf = (saved) => getSettings({ saved, installedSkills: INSTALLED });
/** @param {{ saved?: unknown, answers: unknown }} params */
const apply = ({ saved = {}, answers }) => applySetupAnswers({ saved, answers, installedSkills: INSTALLED });

test("the setup state lists the tabs shown and each row tab's own skills, without Ask or link entries", () => {
  const state = getSetupState(settingsOf({ shouldShowOncall: false }));
  assert.deepEqual(state.tabs, { github: true, linear: true, oncall: false });
  assert.deepEqual(state.skills.github, ["gh44-code-review", "gh44-address-review", "gh44-resolve-conflicts"]);
  assert.deepEqual(state.skills.linear, ["gh44-plan", "gh44-implement", "gh44-address-review", "gh44-code-review"], "gh44-clarify is not installed");
});

test("answered tabs are saved, unanswered ones and other settings stay", () => {
  const next = apply({ saved: { rowClick: "select", shouldShowLinear: false }, answers: { tabs: { oncall: false } } });
  assert.deepEqual(next, { rowClick: "select", shouldShowLinear: false, shouldShowOncall: false });
});

test("an offered skill not picked goes, a picked one is added, the rest of the tab stays", () => {
  const next = apply({
    answers: { skills: { github: { offered: ["gh44-code-review", "gh44-address-review", "my-review"], picked: ["gh44-address-review", "my-review"] } } },
  });
  const names = settingsOf(next).skills.github.list.map((e) => e.name);
  assert.ok(!names.includes("gh44-code-review"));
  assert.ok(names.includes("my-review"));
  assert.ok(names.includes("gh44-resolve-conflicts"), "not offered, so kept");
  assert.ok(names.includes(CHECKS_ENTRY) && names.includes(ASK_ACTION), "link entries and Ask stay");
  assert.equal(next.skills && "linear" in next.skills, false, "the Linear tab keeps following the defaults");
});

test("a repo's own skill and a saved key stay when the setup picks again", () => {
  const { skills } = settingsOf({});
  const withRepo = addSkill({ skills, tab: "linear", skill: "deploy", repo: "acme/web" });
  const next = apply({ saved: { skills: { linear: withRepo.linear } }, answers: { skills: { linear: { offered: ["gh44-plan"], picked: ["gh44-plan"] } } } });
  const list = settingsOf(next).skills.linear.list;
  assert.deepEqual(list.find((e) => e.name === "deploy"), { name: "deploy", key: null, repo: "acme/web" });
  assert.equal(list.find((e) => e.name === "gh44-plan")?.key, "p");
});

test("no answers change nothing; broken ones are ignored", () => {
  assert.deepEqual(apply({ saved: { rowClick: "select" }, answers: {} }), { rowClick: "select" });
  assert.deepEqual(apply({ answers: { tabs: { github: "yes" }, skills: { github: { picked: "x" }, oncall: { picked: [] } } } }), {});
  assert.deepEqual(apply({ answers: null }), {});
});

test("a skill left unpicked goes from the tab, but a repo's own skill of the same name stays", () => {
  const { skills } = settingsOf({});
  const withRepo = addSkill({ skills, tab: "github", skill: "my-review", repo: "acme/web" });
  const next = apply({ saved: { skills: { github: withRepo.github } }, answers: { skills: { github: { offered: ["my-review"], picked: [] } } } });
  assert.deepEqual(settingsOf(next).skills.github.list.filter((e) => e.name === "my-review"), [{ name: "my-review", key: null, repo: "acme/web" }]);
});
