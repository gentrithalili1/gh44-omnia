import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SETTINGS_DEFAULTS, SETTING_OPTIONS, SETTINGS_NAV, SETTINGS_SECTIONS, getRowDescription, getSectionRows, KEYBOARD_ROWS, DEFAULT_SETTINGS_TAB,
  sanitizeSettings, setSetting, isSwitchKey, toSettingsTab, getShownNav, getShownSettingsTab, getRowValue, getOpenAtStart,
  setAppearanceText, getCrewState, isAstronauts, isLogos,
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
  assert.equal("startMode" in out, false);
  assert.equal(out.icons, "logos");
  assert.equal(out.renameWithHaiku, true);
});

test("sanitizeSettings drops bad values and unknown keys", () => {
  // Round 8 removed Layout for new tabs: a stored layout is an unknown key now.
  const out = sanitizeSettings({ layout: "focus", peek: "yes", startMode: "clean", icons: "astronauts", other: 1, openAtStart: "needs" });
  assert.equal("layout" in out, false);
  // Peek is gone: a saved Peek on hover switch is an unknown key now.
  assert.equal("peek" in out, false);
  // Clean is gone: a saved Start mode, Terminal view or child reports switch is an unknown key now.
  assert.equal("startMode" in out, false);
  assert.equal("defaultView" in sanitizeSettings({ defaultView: "clean", reports: false }), false);
  assert.equal("reports" in sanitizeSettings({ defaultView: "clean", reports: false }), false);
  assert.equal(out.icons, "astronauts");
  assert.equal(out.openAtStart, "needs");
  // Not seen dots are gone: a saved switch is an unknown key now.
  assert.equal("unseenDots" in sanitizeSettings({ unseenDots: false }), false);
  assert.equal("other" in out, false);
});

test("sanitizeSettings keeps a false switch", () => {
  assert.equal(sanitizeSettings({ renameWithHaiku: false }).renameWithHaiku, false);
});

test("setSetting returns the whole value after a valid change, null otherwise", () => {
  const next = setSetting({ settings: { openAtStart: "needs" }, key: "renameWithHaiku", value: false });
  assert.equal(next?.renameWithHaiku, false);
  assert.equal(next?.openAtStart, "needs");
  assert.equal(setSetting({ settings: {}, key: "openAtStart", value: "mosaic" }), null);
  assert.equal(setSetting({ settings: {}, key: "layout", value: "focus" }), null);
  assert.equal(setSetting({ settings: {}, key: "nope", value: 1 }), null);
  assert.equal(setSetting({ settings: {}, key: "renameWithHaiku", value: "off" }), null);
  assert.equal(setSetting({ settings: {}, key: "peek", value: false }), null);
  assert.equal(setSetting({ settings: {}, key: "closeLeadTab", value: "ask" }), null);
});

test("isSwitchKey names the switches", () => {
  assert.deepEqual(Object.keys(SETTINGS_DEFAULTS).filter(isSwitchKey), ["renameWithHaiku", "githubFollow", "panel:github"]);
});

test("the nav is the comp's sections, Factory hidden, Desk gone (round 8); General is the first shown", () => {
  assert.deepEqual(SETTINGS_NAV.map((n) => n.label), ["General", "Sidebar", "Panel tabs", "GitHub", "New work", "Keyboard", "Appearance"]);
  assert.equal(DEFAULT_SETTINGS_TAB, "general");
  assert.equal(toSettingsTab("keyboard"), "keyboard");
  assert.equal(toSettingsTab("factory"), "general");
  assert.equal(toSettingsTab("desk"), "general");
  assert.equal(toSettingsTab("terminal"), "general");
  assert.equal(toSettingsTab(null), "general");
  for (const n of SETTINGS_NAV) assert.ok(SETTINGS_SECTIONS[n.id], n.id);
});

test("GitHub is a section only while its panel tab is on; hidden, Panel tabs shows in its place", () => {
  const off = { "panel:github": false };
  assert.ok(getShownNav({ settings: null }).some((n) => n.id === "github"));
  assert.deepEqual(getShownNav({ settings: off }).map((n) => n.id), SETTINGS_NAV.map((n) => n.id).filter((id) => id !== "github"));
  assert.equal(getShownSettingsTab({ tab: "github", settings: null }), "github");
  assert.equal(getShownSettingsTab({ tab: "github", settings: off }), "panel");
  assert.equal(getShownSettingsTab({ tab: "keyboard", settings: off }), "keyboard");
});

test("every select row has the options its value is checked against", () => {
  for (const { id } of SETTINGS_NAV) {
    for (const row of getSectionRows(id)) {
      if (row.control.kind !== "select") continue;
      assert.ok(row.control.options.length >= 2, row.key);
      assert.equal(row.control.options, SETTING_OPTIONS[row.key]);
      if (row.key in SETTINGS_DEFAULTS) {
        assert.ok(row.control.options.some((o) => o.value === SETTINGS_DEFAULTS[row.key]), `${row.key} default is an option`);
      }
    }
  }
});

test("GitHub's follow switch is first, on by default, and says what each side does", () => {
  const [row, ...skills] = getSectionRows("github");
  assert.equal(row.key, "githubFollow");
  assert.equal(sanitizeSettings(null).githubFollow, true);
  assert.equal(setSetting({ settings: {}, key: "githubFollow", value: false })?.githubFollow, false);
  assert.equal(getRowDescription({ row, value: true }), "Switching agent loads its repo.");
  assert.equal(getRowDescription({ row, value: false }), "The repo you picked stays until you pick another.");
  assert.equal(skills.length, 10);
  assert.ok(skills.every((r) => r.control.kind === "skill"));
});

test("each section has the comp's rows and copy", () => {
  assert.deepEqual(SETTINGS_SECTIONS.general.rows.map((r) => r.label), ["Open at start"]);
  assert.deepEqual(SETTINGS_SECTIONS.sidebar.rows.map((r) => r.key), ["side"]);
  assert.deepEqual(SETTINGS_SECTIONS.newwork.rows.map((r) => r.key), ["defaultType", "defaultCheckout", "reposFolder", "renameWithHaiku"]);
  assert.deepEqual(SETTINGS_SECTIONS.newwork.rows.find((r) => r.key === "reposFolder")?.control, { kind: "folder" });
  assert.deepEqual(SETTINGS_SECTIONS.appearance.rows.map((r) => r.key), ["theme", "icons"]);
  assert.deepEqual(SETTING_OPTIONS.icons.map((o) => o.label), ["Logos", "Minimalist", "Astronauts"]);
});

test("Keyboard is the comp's read-only list of keys (round 8: no ⌘⌥L) plus Herdr's split and settings keys (round 4)", () => {
  assert.equal(KEYBOARD_ROWS.length, 16);
  assert.ok(!KEYBOARD_ROWS.some((k) => k.keys === "⌘\\"));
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
  assert.equal(getRowValue({ key: "renameWithHaiku", settings, side: null, appearance: "light" }), true);
});

test("getOpenAtStart: tabs from last time, or the oldest wait", () => {
  const attention = [{ id: "t44" }, { id: "t53" }];
  assert.deepEqual(getOpenAtStart({ settings: {}, attention }), { kind: "restore" });
  assert.deepEqual(getOpenAtStart({ settings: { openAtStart: "needs" }, attention }), { kind: "attention", id: "t44" });
  assert.deepEqual(getOpenAtStart({ settings: { openAtStart: "needs" }, attention: [] }), { kind: "restore" });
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

test("isLogos: the default; a stored Minimalist or Astronauts stays", () => {
  assert.equal(isLogos({}), true);
  assert.equal(isLogos({ icons: "glyphs" }), false);
  assert.equal(isLogos({ icons: "astronauts" }), false);
});
