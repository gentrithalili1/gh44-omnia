import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getDefaultSettings, getPresetId, getPresetSettings, sanitizeSettings, setSetting, parseSettingsFile, formatSettingsFile,
  getPromptBackground, getReplyBackground, mixColors, isColorShown, formatLines, getSettingsPath, getRowOptions, SETTING_GROUPS, PRESET_IDS,
} from "../gh44-omnia/mods/gh44-omnia/agent-session.js";
import {
  unwrapMessage, parseChildReport, getChipColors, getClosingHalves, getHalvesAbove, getHalvesBelow, getEdgeCell, getCornerCell, getPilotHead, packHalves, getToolSummary, getDividerText, formatDuration,
} from "../gh44-omnia/claude-mods/gh44-conversation/hooks/conversation.js";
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
  assert.equal(getPresetId(setSetting({ settings: getPresetSettings("quiet"), key: "divider", value: "full" })), "custom");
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
  const settings = sanitizeSettings({ prompt: "pilot", gap: 9, divider: "short", extra: 1 });
  assert.equal(settings.prompt, "chevron");
  assert.equal(settings.gap, 1);
  assert.equal(settings.divider, "short");
  assert.equal("extra" in settings, false);
  assert.equal(setSetting({ settings, key: "reply", value: "comet" }), settings);
  assert.equal(setSetting({ settings, key: "reply", value: "pilot" }).reply, "pilot");
  assert.equal(setSetting({ settings, key: "promptGap", value: 1.5 }).promptGap, 1.5);
});

test("with no background a half-line gap can't show: whole lines only, and a half rounds up", () => {
  const spacing = SETTING_GROUPS.flatMap((g) => g.rows).find((r) => r.key === "gap");
  const balanced = getPresetSettings("balanced");
  assert.equal(getRowOptions({ settings: balanced, row: spacing }).length, 7);
  const bare = setSetting({ settings: { ...balanced, gap: 1.5, promptGap: 0.5 }, key: "tint", value: "none" });
  assert.equal(bare.gap, 1.5);
  const none = setSetting({ settings: bare, key: "promptBg", value: "none" });
  assert.deepEqual([none.gap, none.promptGap], [2, 1]);
  assert.deepEqual(getRowOptions({ settings: none, row: spacing }).map((o) => o.value), [0, 1, 2, 3]);
  assert.equal(sanitizeSettings({ ...none, gap: 2.5 }).gap, 3);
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

test("bands: none draws nothing, faint and soft are fixed, accent tint mixes the marker color", () => {
  const quiet = getPresetSettings("quiet");
  assert.equal(getPromptBackground(quiet), null);
  assert.equal(getReplyBackground(quiet), null);
  const balanced = getPresetSettings("balanced");
  assert.equal(getPromptBackground(balanced), "#18191b");
  assert.equal(getReplyBackground(balanced), "#18191b");
  assert.equal(getPromptBackground(getPresetSettings("clear")), mixColors({ color: "#6fa8f7", base: "#141414", share: 0.17 }));
  assert.equal(getReplyBackground({ ...balanced, tint: "accent", replyColor: "violet" }), mixColors({ color: "#a993f5", base: "#141414", share: 0.07 }));
  assert.equal(mixColors({ color: "#ffffff", base: "#000000", share: 0.5 }), "#808080");
});

test("line steps read as 0, ½, 1, 1½", () => {
  assert.deepEqual([0, 0.5, 1, 1.5, 2.5].map(formatLines), ["0", "½", "1", "1½", "2½"]);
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

test("every half step of a gap shows: a band's padding takes the odd half, else it rounds up", () => {
  const P = { band: "#p", edge: null };
  const R = { band: "#r", edge: null };
  const BLANK = { band: null, edge: null };
  /** @param {{ band: string | null }[]} halves */
  const blanks = (halves) => halves.filter((half) => half.band === null).length;
  const steps = [0, 0.5, 1, 1.5, 2, 2.5, 3];
  for (const band of ["#p", null]) {
    for (const replyBand of ["#r", null]) {
      for (const gap of steps) {
        const below = getHalvesBelow({ promptGap: gap, band, edge: null, replyBand, replyEdge: null });
        const closing = getClosingHalves({ gap, band, replyBand, replyEdge: null });
        const above = getHalvesAbove({ gap, band, edge: null, replyBand });
        const expected = band || replyBand ? gap * 2 : Math.ceil(gap) * 2;
        assert.equal(below.length % 2, 0);
        assert.equal(closing.length % 2, 0);
        assert.equal(above.length % 2, 0);
        assert.equal(blanks(below), expected, `prompt to reply ${gap} ${band} ${replyBand}`);
        // A turn's closing padding needs a reply band, so between turns starts after its first half.
        if (gap > 0 || !band || !replyBand) assert.equal(blanks(closing) + blanks(above), expected, `between turns ${gap} ${band} ${replyBand}`);
      }
    }
  }
  // The band after the gap takes the odd half: the reply below a prompt, the prompt between turns.
  assert.deepEqual(getHalvesBelow({ promptGap: 0.5, band: "#p", edge: null, replyBand: "#r", replyEdge: null }), [P, BLANK, R, R]);
  assert.deepEqual(getHalvesBelow({ promptGap: 1, band: "#p", edge: null, replyBand: "#r", replyEdge: null }), [P, BLANK, BLANK, R]);
  assert.deepEqual(getHalvesBelow({ promptGap: 1, band: "#p", edge: null, replyBand: null, replyEdge: null }), [P, P, BLANK, BLANK]);
  assert.deepEqual(getClosingHalves({ gap: 1, band: "#p", replyBand: "#r", replyEdge: null }), [R, BLANK]);
  assert.deepEqual(getHalvesAbove({ gap: 1, band: "#p", edge: null, replyBand: "#r" }), [BLANK, P]);
  assert.deepEqual(getClosingHalves({ gap: 1.5, band: "#p", replyBand: "#r", replyEdge: null }), [R, R]);
  assert.deepEqual(getHalvesAbove({ gap: 1.5, band: "#p", edge: null, replyBand: "#r" }), [BLANK, BLANK, BLANK, P]);
  assert.deepEqual(getHalvesBelow({ promptGap: 0.5, band: null, edge: null, replyBand: null, replyEdge: null }), [BLANK, BLANK]);
  assert.deepEqual(packHalves({ halves: [P, BLANK, BLANK, R] }), [
    { glyph: "▀", color: "#p", background: null, edgeCell: null, corner: null },
    { glyph: "▄", color: "#r", background: null, edgeCell: null, corner: null },
  ]);
  assert.deepEqual(packHalves({ halves: [P, R] }), [{ glyph: "▀", color: "#p", background: "#r", edgeCell: null, corner: null }]);
  // An edge is a right-half bar in each half of an edged block; a half without one shows its band.
  assert.deepEqual(getEdgeCell({ top: BLANK, bottom: { band: "#p", edge: "#e" } }), { glyph: "▗", color: "#e", background: null });
  assert.deepEqual(getEdgeCell({ top: { band: "#p", edge: "#e" }, bottom: R }), { glyph: "▝", color: "#e", background: "#r" });
  assert.deepEqual(getEdgeCell({ top: { band: "#p", edge: "#e" }, bottom: { band: "#r", edge: "#f" } }), { glyph: "▗", color: "#f", background: "#p" });
  assert.deepEqual(getEdgeCell({ top: { band: "#p", edge: "#e" }, bottom: { band: "#p", edge: "#e" } }), { glyph: "▐", color: "#e", background: "#p" });
  assert.equal(getEdgeCell({ top: P, bottom: R }), null);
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
    export const props = () => ({}); export const closeOverlay = () => {}; export const notify = () => {}; export const shared = () => null;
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
  view.set({ key: "divider", value: "full" });
  view.set({ key: "reply", value: "comet" });
  await view.saving;
  assert.equal(herdrStub.writes.length, 2, "the unknown marker is not saved");
  const saved = parseSettingsFile(herdrStub.files.get(FILE));
  assert.equal(saved.divider, "full");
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

test("rounded corners drop a quarter row at a band's outer edge, and stay square where bands touch", () => {
  const P = { band: "#p", edge: null };
  const BLANK = { band: null, edge: null };
  const rows = packHalves({ halves: [P, BLANK, BLANK, P], before: "#p", after: "#p", isRounded: true });
  assert.deepEqual(rows.map((r) => r.corner?.glyph), ["\u{1FB82}", "▂"]);
  assert.equal(packHalves({ halves: [P, BLANK, BLANK, P] })[0].corner, null);
  // A full padding row: its outer edge is the cell's top or bottom.
  assert.equal(getCornerCell({ top: "#p", bottom: "#p", prev: null, next: "#p" }).glyph, "▆");
  assert.equal(getCornerCell({ top: "#r", bottom: "#r", prev: "#r", next: null }).glyph, "\u{1FB85}");
  // Two bands meeting in one cell, or a band against a band: square.
  assert.equal(getCornerCell({ top: "#p", bottom: "#r", prev: "#p", next: "#r" }), null);
  assert.equal(getCornerCell({ top: "#p", bottom: "#p", prev: "#r", next: "#p" }), null);
  assert.equal(getPresetSettings("balanced").corners, "square");
});

test("the Pilot marker is a white helmet whose visor takes the reply's state color", () => {
  assert.deepEqual(getPilotHead("working"), { glyph: "▛▜", color: "#ffffff", background: "#5b9cff" });
  assert.equal(getPilotHead("done").background, "#4fbf86");
});
