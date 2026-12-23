import { test } from "node:test";
import assert from "node:assert/strict";
import { readClaudeDefaults, getDefaultModelName, getDefaultEffort, CLAUDE_FILES_MARK } from "../gh44-omnia/mods/gh44-desk/model/claudeDefaults.js";
import { getModelOptions, getModelLabel } from "../gh44-omnia/mods/gh44-desk/model/newWork.js";

const model = (id, name, section, effort) => ({ id, name, section, runtime: { default_effort: effort } });
const CATALOG = { catalog: { config: {
  models: [
    model("claude-opus-5-6", "Opus 5.6", "main", "medium"), model("claude-sonnet-5-6", "Sonnet 5.6", "main", "low"),
    model("claude-opus-5-5", "Opus 5.5", "overflow", "medium"), model("claude-haiku-4-5", "Haiku 4.5", "overflow", null),
  ],
  provider_alias_targets: { opus: { default: "claude-opus-5-6" }, sonnet: { default: "claude-sonnet-5-6" }, haiku: { default: "claude-haiku-4-5" } },
} } };
const read = (settings, catalog = CATALOG) => readClaudeDefaults(`${JSON.stringify(settings)}${CLAUDE_FILES_MARK}${JSON.stringify(catalog)}`);
const said = (settings) => [getDefaultModelName(read(settings)), getDefaultEffort({ claude: read(settings) })];

test("Default is the settings' model and effort, else Claude's own", () => {
  // Another model's effort does not count.
  assert.deepEqual(said({ modelSettings: { "claude-opus-5-5": { effortLevel: "high" } } }), ["Opus 5.6", "medium"]);
  assert.deepEqual(said({ model: "claude-opus-5-5", modelSettings: { "claude-opus-5-5": { effortLevel: "high" } } }), ["Opus 5.5", "high"]);
  assert.deepEqual(said({ model: "sonnet", effortLevel: "max" }), ["Sonnet 5.6", "max"]);
  assert.deepEqual(said({ model: "opus[1m]" }), ["Opus 5.6", "medium"]);
  assert.deepEqual(said({ model: "opus", env: { ANTHROPIC_MODEL: "sonnet" } }), ["Sonnet 5.6", "low"]);
});

test("the menu and the button name it; a picked model has its own default effort", () => {
  const claude = read({});
  const first = (pick) => { const { models, efforts } = getModelOptions(pick); return [models[0].label, efforts[0].label]; };
  assert.deepEqual(first({ claude }), ["Default (Opus 5.6)", "Default (Medium)"]);
  assert.deepEqual(first({ claude, model: "sonnet" }), ["Default (Opus 5.6)", "Default (Low)"]);
  assert.deepEqual(first({ claude, model: "haiku" }), ["Default (Opus 5.6)", "Default"]);
  assert.deepEqual([getModelLabel({ claude }), getModelLabel({ claude, model: "sonnet" }), getModelLabel({ claude, effort: "high" })], ["Default (Opus 5.6)", "Sonnet", "High effort"]);
});

test("unknown or unreadable: plain Default", () => {
  for (const claude of [null, readClaudeDefaults(""), readClaudeDefaults(`{bad${CLAUDE_FILES_MARK}{`), read({ model: "my-own-model" })]) {
    assert.deepEqual([getModelOptions({ claude }).models[0].label, getModelOptions({ claude }).efforts[0].label, getModelLabel({ claude })], ["Default", "Default", "Default model"]);
  }
});
