import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  PANEL_TABS, getPanelTab, getPanelSettingKey, getPanelSettingDefaults, isPanelTabOn, getShownPanelTabs,
  getOpenPanelTab, getNextPanel, getPanelCount, getPanelTabLabel,
} from "../gh44-omnia/mods/gh44-desk/model/panelTabs.js";
import { sanitizeSettings, setSetting, isSwitchKey, SETTINGS_NAV, SETTINGS_SECTIONS } from "../gh44-omnia/mods/gh44-desk/model/settings.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";

const DESK = new URL("../gh44-omnia/mods/gh44-desk/", import.meta.url);
const OFF = { "panel:github": false };

test("every panel tab has a unique id, an icon, a description and a part that draws it", () => {
  assert.equal(new Set(PANEL_TABS.map((t) => t.id)).size, PANEL_TABS.length);
  const parts = readFileSync(new URL("parts/panelParts.js", DESK), "utf8");
  const drawn = /PANEL_PARTS = \{([^}]*)\}/.exec(parts)?.[1].split(",").map((s) => s.trim()) ?? [];
  for (const tab of PANEL_TABS) {
    assert.ok(tab.name && tab.description, tab.id);
    assert.ok(existsSync(new URL(`ui/icons/${tab.icon}.svg`, DESK)), tab.icon);
    assert.ok(existsSync(new URL(`parts/${tab.part}.js`, DESK)), tab.part);
    assert.ok(drawn.includes(tab.part), `${tab.part} is in PANEL_PARTS`);
  }
  assert.equal(getPanelTab("github")?.name, "GitHub");
  assert.equal(getPanelTab("nope"), null);
});

test("a tab is on until its switch goes off; an unknown tab is off", () => {
  assert.deepEqual(getPanelSettingDefaults(), { "panel:github": true });
  for (const settings of [null, undefined, {}, getStoreDefault("settings"), { "panel:github": "no" }]) {
    assert.equal(isPanelTabOn({ settings, tab: "github" }), true);
  }
  assert.equal(isPanelTabOn({ settings: OFF, tab: "github" }), false);
  assert.equal(isPanelTabOn({ settings: {}, tab: "nope" }), false);
  assert.deepEqual(getShownPanelTabs({ settings: {} }).map((t) => t.id), ["github"]);
  assert.deepEqual(getShownPanelTabs({ settings: OFF }), []);
});

test("the open tab: none by default, and none while its switch is off", () => {
  assert.equal(getStoreDefault("panel"), null);
  assert.equal(getOpenPanelTab({ panel: null, settings: {} }), null);
  assert.equal(getOpenPanelTab({ panel: "github", settings: {} })?.id, "github");
  assert.equal(getOpenPanelTab({ panel: "github", settings: OFF }), null);
  assert.equal(getOpenPanelTab({ panel: "nope", settings: {} }), null);
});

test("a click opens a tab and closes the open one; a switched-off or unknown tab changes nothing", () => {
  assert.equal(getNextPanel({ panel: null, settings: {}, tab: "github" }), "github");
  assert.equal(getNextPanel({ panel: "github", settings: {}, tab: "github" }), null);
  assert.equal(getNextPanel({ panel: "gone", settings: {}, tab: "github" }), "github");
  assert.equal(getNextPanel({ panel: "github", settings: {}, tab: "nope" }), "github");
  assert.equal(getNextPanel({ panel: "github", settings: {}, tab: null }), "github");
  assert.equal(getNextPanel({ panel: null, settings: OFF, tab: "github" }), null);
});

test("the count hides at 0 and joins the label", () => {
  assert.deepEqual(getStoreDefault("panelCounts"), {});
  assert.equal(getPanelCount({ counts: { github: 7 }, tab: "github" }), 7);
  for (const counts of [null, {}, { github: 0 }, { github: -1 }, { github: "7" }, { github: 1.5 }]) assert.equal(getPanelCount({ counts, tab: "github" }), 0);
  const tab = PANEL_TABS[0];
  assert.equal(getPanelTabLabel({ tab, count: 0 }), "GitHub");
  assert.equal(getPanelTabLabel({ tab, count: 1 }), "GitHub, 1 needs you");
  assert.equal(getPanelTabLabel({ tab, count: 7 }), "GitHub, 7 need you");
});

test("Settings › Panel tabs has one switch row per tab, saved with Desk's settings", () => {
  assert.ok(SETTINGS_NAV.some((n) => n.id === "panel" && n.label === "Panel tabs"));
  assert.deepEqual(
    SETTINGS_SECTIONS.panel.rows,
    PANEL_TABS.map((t) => ({ key: getPanelSettingKey(t.id), label: t.name, description: t.description, icon: t.icon, control: { kind: "switch" } })),
  );
  for (const t of PANEL_TABS) assert.ok(isSwitchKey(getPanelSettingKey(t.id)));
  const next = setSetting({ settings: {}, key: "panel:github", value: false });
  assert.equal(isPanelTabOn({ settings: next, tab: "github" }), false);
  assert.equal(isPanelTabOn({ settings: sanitizeSettings(next), tab: "github" }), false);
});
