import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getDefaultSettings, getPresetId, getPresetSettings, sanitizeSettings, setSetting, parseSettingsFile, formatSettingsFile,
  getPromptBackground, getReplyBackground, mixColors, isColorShown, getSettingsPath, SETTING_GROUPS, PRESET_IDS, isRowOff, getToneColors, getToneChip,
} from "../gh44-omnia/mods/gh44-omnia/agent-session.js";
import {
  unwrapMessage, parseChildReport, getOtherMessageText, getChipColors, getToolSummary, getDividerText, formatDuration,
} from "../gh44-omnia/claude-mods/gh44-agent-session/hooks/conversation.js";
import { CLAUDE_COPIES } from "../tools/sync-shared.mjs";

const ENTRY = new URL("../gh44-omnia/", import.meta.url);

test("the Claude mod's copy of the settings model matches its master", () => {
  for (const [master, copy] of CLAUDE_COPIES) {
    assert.equal(readFileSync(new URL(copy, ENTRY), "utf8"), readFileSync(new URL(master, ENTRY), "utf8"), copy);
  }
});

test("the defaults are Balanced, and each preset is told apart from a custom mix", () => {
  assert.equal(getPresetId(getDefaultSettings()), "balanced");
  for (const id of PRESET_IDS) assert.equal(getPresetId(getPresetSettings(id)), id);
  assert.equal(getPresetId(setSetting({ settings: getPresetSettings("quiet"), key: "time", value: "right" })), "custom");
});

test("the chip's color counts only while the chip uses one color", () => {
  const byStatus = getPresetSettings("balanced");
  assert.equal(getPresetId({ ...byStatus, chipColor: "pink" }), "balanced");
  assert.equal(getPresetId({ ...getPresetSettings("quiet"), chipColor: "pink" }), "custom");
  const chipRow = SETTING_GROUPS.flatMap((g) => g.rows).find((r) => r.key === "chip");
  assert.equal(isColorShown({ settings: byStatus, row: chipRow }), false);
  assert.equal(isColorShown({ settings: { ...byStatus, chip: "single" }, row: chipRow }), true);
});

test("unknown keys and values fall back to the defaults; a bad value is not set", () => {
  const settings = sanitizeSettings({ prompt: "pilot", gap: 9, time: "right", divider: "short", extra: 1 });
  assert.equal(settings.prompt, "chevron");
  assert.equal(settings.gap, 1);
  assert.equal(settings.time, "right");
  assert.equal("extra" in settings, false);
  assert.equal("divider" in settings, false, "the divider is always a full rule: a saved short or centered one is dropped");
  assert.equal(setSetting({ settings, key: "reply", value: "pilot" }), settings);
  assert.equal(sanitizeSettings({ reply: "pilot" }).reply, "dot", "a saved Pilot marker falls back to the dot");
  assert.equal("corners" in sanitizeSettings({ corners: "rounded" }), false);
  assert.equal(setSetting({ settings, key: "promptGap", value: 1.5 }), settings);
});

test("spacing is whole lines, 0 to 3; a saved half line rounds up", () => {
  const rows = SETTING_GROUPS.flatMap((g) => g.rows).filter((r) => r.unit === "lines");
  assert.deepEqual(rows.map((r) => r.key), ["promptGap", "gap"]);
  for (const row of rows) assert.deepEqual(row.options.map((o) => o.value), [0, 1, 2, 3]);
  assert.deepEqual([sanitizeSettings({ gap: 2.5, promptGap: 0.5 }).gap, sanitizeSettings({ gap: 2.5, promptGap: 0.5 }).promptGap], [3, 1]);
  for (const id of PRESET_IDS) assert.deepEqual(sanitizeSettings(getPresetSettings(id)), getPresetSettings(id), id);
});
test("the settings file round-trips, and a missing or broken file reads as the defaults", () => {
  const clear = getPresetSettings("clear");
  assert.deepEqual(parseSettingsFile(formatSettingsFile(clear)), clear);
  assert.deepEqual(parseSettingsFile(null), getDefaultSettings());
  assert.deepEqual(parseSettingsFile("{not json"), getDefaultSettings());
  assert.equal(JSON.parse(formatSettingsFile(clear)).version, 1);
  assert.equal(getSettingsPath("/h/herdr-app"), "/h/herdr-app/hub/agent-session.json");
});

test("other rows: presets place agent messages and notices; a bad or missing value falls back to Balanced's", () => {
  const balanced = getPresetSettings("balanced");
  assert.deepEqual(
    [balanced.agents, balanced.agentsTone, balanced.notices, balanced.noticesTone, balanced.toolFirst],
    ["top", "dim", "top", "dim", "marker"],
  );
  assert.equal(getPresetSettings("quiet").notices, "hidden");
  assert.equal(getPresetSettings("clear").agentsTone, "normal");
  const saved = sanitizeSettings({ ...getPresetSettings("clear"), agents: "floating", noticesTone: undefined });
  assert.equal(saved.agents, "top");
  assert.equal(saved.noticesTone, "dim");
  assert.equal(saved.toolFirst, "marker");
});

test("other rows: a tone row is off while its rows are hidden; tones step the chip back", () => {
  const toneRow = SETTING_GROUPS.flatMap((g) => g.rows).find((r) => r.key === "noticesTone");
  assert.ok(toneRow);
  assert.equal(isRowOff({ settings: getPresetSettings("quiet"), row: toneRow }), true);
  assert.equal(isRowOff({ settings: getPresetSettings("balanced"), row: toneRow }), false);
  assert.equal(getToneColors("faint").glyph, "·");
  assert.equal(getToneColors("dim").glyph, null);
  assert.deepEqual(getToneChip({ tone: "normal", background: "#4eba65", text: "#0d0d0d" }), { background: "#4eba65", text: "#0d0d0d" });
  const dim = getToneChip({ tone: "dim", background: "#4eba65", text: "#0d0d0d" });
  assert.equal(dim.background, mixColors({ color: "#4eba65", base: "#141414", share: 0.55 }));
  const faint = getToneChip({ tone: "faint", background: "#4eba65", text: "#0d0d0d" });
  assert.equal(faint.background, null);
  assert.equal(faint.text, dim.background);
});

test("bands: none draws nothing, faint and soft are fixed, accent tint mixes the marker color", () => {
  const quiet = getPresetSettings("quiet");
  assert.equal(getPromptBackground(quiet), null);
  assert.equal(getReplyBackground(quiet), null);
  const balanced = getPresetSettings("balanced");
  assert.equal(getPromptBackground(balanced), "#1e2023");
  assert.equal(getReplyBackground(balanced), "#18191b");
  assert.equal(getPromptBackground(getPresetSettings("clear")), mixColors({ color: "#6fa8f7", base: "#141414", share: 0.17 }));
  assert.equal(getReplyBackground({ ...balanced, tint: "accent", replyColor: "violet" }), mixColors({ color: "#a993f5", base: "#141414", share: 0.07 }));
  assert.equal(mixColors({ color: "#ffffff", base: "#000000", share: 0.5 }), "#808080");
});

test("an hc message names its innermost sender; a child report becomes id, status and summary", () => {
  const raw = '<hc from="t4s lead"><hc from="t4j review-feedback">[omnia] child review-feedback (t4j) done: Next: step 5.</hc></hc>';
  const message = unwrapMessage(raw);
  assert.equal(message.from, "t4j review-feedback");
  assert.deepEqual(parseChildReport(message.body), { name: "review-feedback", id: "t4j", status: "done", summary: "Next: step 5." });
  assert.deepEqual(unwrapMessage("who is t4j?"), { from: null, body: "who is t4j?" });
  assert.equal(parseChildReport("who is t4j?"), null);
  assert.equal(parseChildReport("[omnia] child x (t1) needs-permission: Bash prompt").status, "needs-permission");
});

test("the chip takes its status color, or the one color picked", () => {
  assert.equal(getChipColors({ chip: "status", chipHex: "#4fc1c9", status: "blocked" }).background, "#e5a54b");
  assert.equal(getChipColors({ chip: "single", chipHex: "#4fc1c9", status: "blocked" }).background, "#4fc1c9");
});

test("a finished tool group reads as one quiet line; a running or failed one keeps the engine's rows", () => {
  const call = (tool, extra = {}) => ({ tool, isErrored: false, isInterrupted: false, isRunning: false, ...extra });
  assert.equal(getToolSummary([call("Bash")]), "Ran 1 shell command");
  assert.equal(getToolSummary([call("Bash"), call("Bash"), call("Read"), call("Agent")]), "Ran 2 shell commands, read 1 file, used 1 tool");
  assert.equal(getToolSummary([call("Bash", { isErrored: true })]), null);
  assert.equal(getToolSummary([call("Bash", { isRunning: true })]), null);
  assert.equal(getToolSummary([]), null);
});

test("the divider words the turn like the engine, with the time inline or on the right", () => {
  assert.deepEqual([3_000, 64_000, 3_720_000].map(formatDuration), ["3s", "1m 4s", "1h 2m"]);
  assert.deepEqual(getDividerText({ word: "Baked", durationMs: 2_000, clock: "5:11 PM", time: "inline" }), { label: "✻ Baked for 2s · done 5:11 PM", right: null });
  assert.deepEqual(getDividerText({ word: "Baked", durationMs: 2_000, clock: "5:11 PM", time: "right" }), { label: "✻ Baked for 2s", right: "5:11 PM" });
  assert.deepEqual(getDividerText({ word: "Baked", durationMs: 2_000, clock: null, time: "right" }), { label: "✻ Baked for 2s", right: null });
});

// The ⚙ › Agent session view, with Herdr's file calls kept in memory and every GPUI builder a chain that draws nothing.
const CHAIN = "const chain = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : () => chain), apply: () => chain });";
const STUBS = {
  "gpui-kit": `data:text/javascript,${CHAIN} export const div = () => chain; export const svg = () => chain;`,
  "gpui-base": `data:text/javascript,${CHAIN} export const h_flex = () => chain; export const v_flex = () => chain;`,
  herdr: `data:text/javascript,${CHAIN}
    export const files = new Map();
    export const writes = [];
    export const theme = () => new Proxy({}, { get: () => '#000000' });
    export const props = () => ({}); export const closeOverlay = () => {}; export const notify = () => {};
    export const appHome = () => '/app';
    export const exec = async () => ({ code: 0, stdout: '', stderr: '' });
    export const readTextFile = async (path) => files.get(path) ?? null;
    export const writeTextFile = async (path, text, expected) => {
      if ((files.get(path) ?? null) !== expected) throw new Error('stale');
      files.set(path, text); writes.push(text); return null;
    };`,
};
const { registerHooks } = await import("node:module");
// The stubs' code goes in a data: URL, encoded so a # or a newline stays code.
/** @param {string} url */
const encodeStub = (url) => `data:text/javascript,${encodeURIComponent(url.slice("data:text/javascript,".length))}`;
registerHooks({ resolve: (specifier, context, next) => (STUBS[specifier] ? { url: encodeStub(STUBS[specifier]), shortCircuit: true } : next(specifier, context)) });
const herdrStub = await import("herdr");
const { AgentSessionView } = await import("../gh44-omnia/mods/gh44-omnia/agent-session-view.js");
const cx = { spawn: (run) => run(cx), notify: () => {} };
const FILE = "/app/hub/agent-session.json";

test("Session settings load the file, and each change is written whole, one save after another", async () => {
  herdrStub.files.set(FILE, formatSettingsFile(getPresetSettings("quiet")));
  const view = new AgentSessionView({ openSettingSelect: () => {} });
  await view.load(cx);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(getPresetId(view.settings), "quiet");
  view.save(getPresetSettings("clear"));
  view.set({ key: "time", value: "inline" });
  view.set({ key: "reply", value: "pilot" });
  await view.saving;
  assert.equal(herdrStub.writes.length, 2, "the unknown marker is not saved");
  const saved = parseSettingsFile(herdrStub.files.get(FILE));
  assert.equal(saved.time, "inline");
  assert.equal(saved.prompt, "block");
  assert.equal(getPresetId(saved), "custom");
});

test("Session settings draw for every preset and a custom mix", () => {
  const view = new AgentSessionView({ openSettingSelect: () => {} });
  for (const id of PRESET_IDS) {
    view.settings = getPresetSettings(id);
    assert.equal(view.groups().length, SETTING_GROUPS.length + 1);
  }
  view.settings = { ...getPresetSettings("quiet"), chip: "single", replyEdge: "on" };
  assert.equal(view.groups().length, SETTING_GROUPS.length + 1);
});

test("a queued notice is told by its summary, an agent message whole, the person's own words not at all", () => {
  const notice = "<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>Background command \"Wait\" completed (exit code 0)</summary>\n</task-notification>";
  assert.equal(getOtherMessageText(notice), 'Background command "Wait" completed (exit code 0)');
  const report = '<hc from="t4s lead">[omnia] child joke (t6s) done: a joke</hc>';
  assert.equal(getOtherMessageText(`${report}\n`), report);
  assert.equal(getOtherMessageText("then say ok"), null);
});
