import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SETTINGS_DEFAULTS, SETTING_OPTIONS, SETTINGS_NAV, SETTINGS_SECTIONS, KEYBOARD_ROWS, STOP_COPY, DEFAULT_SETTINGS_TAB,
  sanitizeSettings, setSetting, isSwitchKey, toSettingsTab, getRowValue, getDefaultView, getOpenAtStart,
  shouldAskToStop, setAppearanceText, getCrewState, isAstronauts,
} from "../gh44-omnia/mods/gh44-desk/model/settings.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";

test("sanitizeSettings fills every default from nothing", () => {
  assert.deepEqual(sanitizeSettings(null), { ...SETTINGS_DEFAULTS });
  assert.deepEqual(sanitizeSettings("x"), { ...SETTINGS_DEFAULTS });
  assert.deepEqual(sanitizeSettings([]), { ...SETTINGS_DEFAULTS });
});

test("sanitizeSettings keeps the store's first shape (the comp's four keys and icons)", () => {
  const stored = getStoreDefault("settings");
  const out = sanitizeSettings(stored);
  // Its Start mode "Last used" was every store's default: Default view starts on Terminal.
  assert.equal("startMode" in out, false);
  assert.equal(out.defaultView, "term");
  assert.equal(out.peek, true);
  assert.equal(out.reports, true);
  assert.equal(out.icons, "glyphs");
  assert.equal(out.unseenDots, true);
  assert.equal(out.renameWithHaiku, true);
});

test("sanitizeSettings drops bad values and unknown keys", () => {
  // Round 8 removed Layout for new tabs: a stored layout is an unknown key now.
  const out = sanitizeSettings({ layout: "focus", peek: "yes", startMode: "clean", icons: "astronauts", other: 1, openAtStart: "needs" });
  assert.equal("layout" in out, false);
  assert.equal(out.peek, true);
  assert.equal("startMode" in out, false);
  assert.equal(out.defaultView, "clean");
  assert.equal(out.icons, "astronauts");
  assert.equal(out.openAtStart, "needs");
  assert.equal("other" in out, false);
});

test("sanitizeSettings keeps a false switch", () => {
  assert.equal(sanitizeSettings({ unseenDots: false }).unseenDots, false);
  assert.equal(sanitizeSettings({ renameWithHaiku: false }).renameWithHaiku, false);
});

test("setSetting returns the whole value after a valid change, null otherwise", () => {
  const next = setSetting({ settings: { openAtStart: "needs" }, key: "peek", value: false });
  assert.equal(next?.peek, false);
  assert.equal(next?.openAtStart, "needs");
  assert.equal(setSetting({ settings: {}, key: "openAtStart", value: "mosaic" }), null);
  assert.equal(setSetting({ settings: {}, key: "layout", value: "focus" }), null);
  assert.equal(setSetting({ settings: {}, key: "nope", value: 1 }), null);
  assert.equal(setSetting({ settings: {}, key: "peek", value: "off" }), null);
  assert.equal(setSetting({ settings: {}, key: "closeLeadTab", value: "ask" })?.closeLeadTab, "ask");
});

test("isSwitchKey names the four switches", () => {
  assert.deepEqual(Object.keys(SETTINGS_DEFAULTS).filter(isSwitchKey), ["peek", "unseenDots", "renameWithHaiku", "reports"]);
});

test("the nav is the comp's sections, Factory hidden, Desk gone (round 8); General is the first shown", () => {
  assert.deepEqual(SETTINGS_NAV.map((n) => n.label), ["General", "Sidebar", "New work", "Terminal and clean", "Keyboard", "Appearance"]);
  assert.equal(DEFAULT_SETTINGS_TAB, "general");
  assert.equal(toSettingsTab("keyboard"), "keyboard");
  assert.equal(toSettingsTab("factory"), "general");
  assert.equal(toSettingsTab("desk"), "general");
  assert.equal(toSettingsTab(null), "general");
  for (const n of SETTINGS_NAV) assert.ok(SETTINGS_SECTIONS[n.id], n.id);
});

test("every select row has the options its value is checked against", () => {
  for (const { rows } of Object.values(SETTINGS_SECTIONS)) {
    for (const row of rows) {
      if (row.control.kind !== "select") continue;
      assert.ok(row.control.options.length >= 2, row.key);
      assert.equal(row.control.options, SETTING_OPTIONS[row.key]);
      if (row.key in SETTINGS_DEFAULTS) {
        assert.ok(row.control.options.some((o) => o.value === SETTINGS_DEFAULTS[row.key]), `${row.key} default is an option`);
      }
    }
  }
});

test("each section has the comp's rows and copy", () => {
  assert.deepEqual(SETTINGS_SECTIONS.general.rows.map((r) => r.label), ["Open at start", "Closing a lead's tab"]);
  assert.deepEqual(SETTINGS_SECTIONS.sidebar.rows.map((r) => r.key), ["side", "peek", "unseenDots"]);
  assert.deepEqual(SETTINGS_SECTIONS.newwork.rows.map((r) => r.key), ["defaultType", "defaultCheckout", "reposFolder", "renameWithHaiku"]);
  assert.deepEqual(SETTINGS_SECTIONS.newwork.rows.find((r) => r.key === "reposFolder")?.control, { kind: "folder" });
  assert.deepEqual(SETTINGS_SECTIONS.terminal.rows.map((r) => r.key), ["defaultView", "reports"]);
  assert.deepEqual(SETTINGS_SECTIONS.appearance.rows.map((r) => r.key), ["theme", "icons"]);
  assert.deepEqual(SETTING_OPTIONS.icons.map((o) => o.label), ["Minimalist", "Astronauts"]);
});

test("Keyboard is the comp's read-only list of keys (round 8: no ⌘⌥L) plus Herdr's split and settings keys (round 4)", () => {
  assert.equal(KEYBOARD_ROWS.length, 18);
  assert.deepEqual(KEYBOARD_ROWS[0], { keys: "⌘K", label: "Search the sidebar" });
  assert.deepEqual(KEYBOARD_ROWS.at(-1), { keys: "esc", label: "Close one layer" });
  assert.ok(SETTINGS_SECTIONS.keyboard.rows.every((r) => r.control.kind === "kbd" && r.description === ""));
});

test("getRowValue reads the sidebar layout and theme from where they live", () => {
  const settings = sanitizeSettings({ openAtStart: "needs" });
  assert.equal(getRowValue({ key: "openAtStart", settings, side: "sections", appearance: "dark" }), "needs");
  assert.equal(getRowValue({ key: "side", settings, side: "merged", appearance: "dark" }), "merged");
  assert.equal(getRowValue({ key: "side", settings, side: null, appearance: "dark" }), "sections");
  assert.equal(getRowValue({ key: "theme", settings, side: null, appearance: "light" }), "light");
  assert.equal(getRowValue({ key: "peek", settings, side: null, appearance: "light" }), true);
});

test("getDefaultView: Terminal by default, a fixed view wins, Last used follows the last switch", () => {
  assert.equal(getDefaultView({ settings: {}, lastMode: "clean" }), "term");
  assert.equal(getDefaultView({ settings: { defaultView: "clean" }, lastMode: "term" }), "clean");
  assert.equal(getDefaultView({ settings: { defaultView: "term" }, lastMode: "clean" }), "term");
  assert.equal(getDefaultView({ settings: { defaultView: "last" }, lastMode: "clean" }), "clean");
  assert.equal(getDefaultView({ settings: { defaultView: "last" }, lastMode: "term" }), "term");
  assert.equal(getDefaultView({ settings: { defaultView: "last" }, lastMode: null }), "term");
});

test("a saved Start mode carries over to Default view; a saved Default view wins", () => {
  assert.equal(sanitizeSettings({ startMode: "clean" }).defaultView, "clean");
  assert.equal(sanitizeSettings({ startMode: "term" }).defaultView, "term");
  assert.equal(sanitizeSettings({ startMode: "last" }).defaultView, "term");
  assert.equal(sanitizeSettings({ startMode: "clean", defaultView: "term" }).defaultView, "term");
});

test("getOpenAtStart: tabs from last time, or the oldest wait", () => {
  const attention = [{ id: "t44" }, { id: "t53" }];
  assert.deepEqual(getOpenAtStart({ settings: {}, attention }), { kind: "restore" });
  assert.deepEqual(getOpenAtStart({ settings: { openAtStart: "needs" }, attention }), { kind: "attention", id: "t44" });
  assert.deepEqual(getOpenAtStart({ settings: { openAtStart: "needs" }, attention: [] }), { kind: "restore" });
});

test("shouldAskToStop asks only with Ask and a lead that has agents", () => {
  const lead = { id: "t1", root: "t1" };
  const members = [lead, { id: "t2", root: "t1" }, { id: "t5", root: "t5" }];
  const ask = { closeLeadTab: "ask" };
  assert.equal(shouldAskToStop({ settings: ask, root: lead, members }), true);
  assert.equal(shouldAskToStop({ settings: {}, root: lead, members }), false);
  assert.equal(shouldAskToStop({ settings: ask, root: members[2], members }), false);
  assert.equal(shouldAskToStop({ settings: ask, root: null, members }), false);
});

test("the stop question counts the agents", () => {
  assert.equal(STOP_COPY.title("Omnia redesign"), "Stop Omnia redesign's team?");
  assert.match(STOP_COPY.text({ name: "Omnia redesign", n: 1 }), /its agent keep/);
  assert.match(STOP_COPY.text({ name: "Omnia redesign", n: 4 }), /its 4 agents keep/);
});

test("setAppearanceText changes only the appearance value", () => {
  const text = '{\n  "zoom": 1,\n  "appearance": "dark",\n  "font": "Lilex"\n}\n';
  assert.equal(setAppearanceText({ text, appearance: "light" }), '{\n  "zoom": 1,\n  "appearance": "light",\n  "font": "Lilex"\n}\n');
  assert.equal(setAppearanceText({ text, appearance: "dark" }), text);
});

test("setAppearanceText adds appearance when missing, and refuses non-JSON", () => {
  const out = setAppearanceText({ text: '{"zoom": 1}', appearance: "light" });
  assert.deepEqual(JSON.parse(out ?? ""), { zoom: 1, appearance: "light" });
  assert.deepEqual(JSON.parse(setAppearanceText({ text: null, appearance: "dark" }) ?? ""), { appearance: "dark" });
  assert.equal(setAppearanceText({ text: "{ nope", appearance: "dark" }), null);
  assert.equal(setAppearanceText({ text: "[1]", appearance: "dark" }), null);
});

test("getCrewState maps Desk states to the astronaut's, and leaves plan states plain", () => {
  assert.equal(getCrewState("working"), "working");
  assert.equal(getCrewState("quiet"), "working");
  assert.equal(getCrewState("needs"), "needs");
  assert.equal(getCrewState("blocked"), "error");
  assert.equal(getCrewState("done"), "done");
  assert.equal(getCrewState("idle"), "idle");
  assert.equal(getCrewState("todo"), null);
});

test("isAstronauts follows Agent icons", () => {
  assert.equal(isAstronauts({}), false);
  assert.equal(isAstronauts({ icons: "astronauts" }), true);
});

test("Default view: Terminal, Clean or Last used, Terminal by default, anything else falls back", () => {
  assert.equal(SETTINGS_DEFAULTS.defaultView, "term");
  assert.equal(setSetting({ settings: {}, key: "defaultView", value: "clean" })?.defaultView, "clean");
  assert.equal(setSetting({ settings: {}, key: "defaultView", value: "last" })?.defaultView, "last");
  assert.equal(setSetting({ settings: {}, key: "defaultView", value: "focus" }), null);
  assert.equal(sanitizeSettings({ defaultView: "focus" }).defaultView, "term");
});
