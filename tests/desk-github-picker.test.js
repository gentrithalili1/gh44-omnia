import { test } from "node:test";
import assert from "node:assert/strict";
import { getChangedTypes, getMainButton, getPickerGroups, getSkillsNote, isChoiceMissing } from "../gh44-omnia/mods/gh44-desk/model/githubPicker.js";
import { GITHUB_TYPES, OPEN_CHOICE, getChoiceOptions } from "../gh44-omnia/mods/gh44-desk/model/githubTypes.js";

const SKILLS = [{ name: "gh44-debug", description: "Finds bugs" }, { name: "review-pr", description: "Reviews" }];
const rows = (/** @type {{ choice: string, query?: string, skills?: typeof SKILLS | null }} */ { choice, query = "", skills = SKILLS }) => getPickerGroups({
  options: getChoiceOptions({ skills, choice }), choice, query,
}).flatMap((g) => g.options);

test("the picker lists the picked choice first, then Open on GitHub and the skills by their full names", () => {
  assert.deepEqual(rows({ choice: "review-pr" }).map((o) => o.label), ["review-pr", "Open on GitHub", "gh44-debug"]);
  assert.deepEqual(rows({ choice: OPEN_CHOICE }).map((o) => o.label), ["Open on GitHub", "gh44-debug", "review-pr"]);
  assert.deepEqual(rows({ choice: "gh44-old" }).map((o) => o.label), ["gh44-old", "Open on GitHub", "gh44-debug", "review-pr"]);
});

test("the picker finds a skill by any part of its full name", () => {
  assert.deepEqual(rows({ choice: OPEN_CHOICE, query: "DEB" }).map((o) => o.value), ["gh44-debug"]);
  assert.deepEqual(rows({ choice: OPEN_CHOICE, query: " gh44-" }).map((o) => o.value), ["gh44-debug"]);
  assert.deepEqual(rows({ choice: OPEN_CHOICE, query: "nope" }), []);
});

test("a chosen skill that is gone stays in the menu and is marked", () => {
  const missing = rows({ choice: "gh44-old" }).filter((o) => o.hint);
  assert.deepEqual(missing.map((o) => [o.value, o.hint]), [["gh44-old", "not installed"]]);
  assert.equal(isChoiceMissing({ options: getChoiceOptions({ skills: SKILLS, choice: "gh44-old" }), choice: "gh44-old" }), true);
});

test("while only the user's own skills are listed, a repo's skill is not called missing", () => {
  assert.equal(isChoiceMissing({ options: getChoiceOptions({ skills: SKILLS, choice: "shop-only", isComplete: false }), choice: "shop-only" }), false);
});

test("nothing is marked missing for an installed skill, Open on GitHub, or while the skills load", () => {
  for (const [skills, choice] of /** @type {const} */ ([[SKILLS, "gh44-debug"], [SKILLS, OPEN_CHOICE], [null, "gh44-old"]])) {
    assert.equal(isChoiceMissing({ options: getChoiceOptions({ skills, choice }), choice }), false, choice);
  }
});

test("getChangedTypes keeps the types that left their default", () => {
  const types = GITHUB_TYPES.map((t) => ({ id: t.id, choice: t.id === "myDraft" ? "review-pr" : t.defaultSkill }));
  assert.deepEqual(getChangedTypes(types).map((t) => t.id), ["myDraft"]);
});

test("the main button follows the PR's action and names the skill in full; opening the page has none", () => {
  const action = { label: "debug", tip: "", skill: null, url: "" };
  assert.deepEqual(getMainButton({ ...action, kind: "run", skill: "gh44-debug" }), { label: "Run gh44-debug", iconName: "play", isDisabled: false });
  assert.equal(getMainButton({ ...action, kind: "agent", label: "Go to agent" })?.label, "Go to agent");
  assert.equal(getMainButton({ ...action, kind: "starting", label: "Starting" })?.isDisabled, true);
  assert.equal(getMainButton({ ...action, kind: "open" }), null);
});

test("the menu says that the skills load or failed; only an error offers Try again", () => {
  assert.deepEqual(getSkillsNote("loading"), { text: "Loading skills…", isError: false });
  assert.deepEqual(getSkillsNote("error"), { text: "Couldn't load the skills", isError: true });
  assert.equal(getSkillsNote("ready"), null);
});

test("the picked skill keeps its name, first in the menu, while no skill is listed", () => {
  assert.deepEqual(rows({ choice: "gh44-debug", skills: null }).map((o) => [o.label, o.hint]), [["gh44-debug", ""], ["Open on GitHub", ""]]);
});
