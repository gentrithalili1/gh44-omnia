// Settings at work (model/settings.js, slice 6.2): read and save them, open the dialog, and the
// places that act on them: the mode an agent opens in, what the desk shows at start, the theme in
// Herdr's settings.json (Q23), and stopping a team when its lead's tab closes. Thin.
import { run, openOverlay, closeOverlay, settings as herdrSettings, terminals, appHome, readTextFile, writeTextFile, checking } from "herdr";
import {
  sanitizeSettings, setSetting, getModesWithStart, getOpenAtStart, setAppearanceText, toSettingsTab, STOP_COPY,
} from "../model/settings.js";
import { getAppearance } from "../model/tokens.js";
import { getAttention } from "../model/attention.js";
import { getMember } from "../model/world.js";
import { getTeamToStop } from "../lib/agents/leads.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { showToast } from "./toasts.js";

/** @typedef {import("../model/settings.js").DeskSettings} DeskSettings */

// desk.css dialog.b-dlg: 760 wide. Herdr centers a dialog; the panel is centered inside a box tall
// enough for its longest section (Keyboard), so a section switch never clips it.
export const SETTINGS_BOX = { width: 760, height: 780 };
// The stop-the-team question: a small dialog in the same look.
export const CONFIRM_BOX = { width: 440, height: 200 };
// Open at start waits this long, at most, for Herdr to list the agents.
const START_WAIT_MS = 10_000;
const START_POLL_MS = 300;

/** @returns {DeskSettings} */
export const readSettings = () => sanitizeSettings(readStore("settings"));

export const readAppearance = () => getAppearance(herdrSettings());

export const isPeekOn = () => readSettings().peek;
export const isUnseenDotsOn = () => readSettings().unseenDots;
export const isReportsOn = () => readSettings().reports;

// One control changed: saved at once ("Saved as you change them"). Sidebar layout has its own store
// (the sidebar head's switch writes it too); the theme is Herdr's appearance.
/** @param {{ key: string, value: unknown }} params */
export const writeSetting = ({ key, value }) => {
  if (key === "side") {
    if (value === "sections" || value === "merged") writeStore({ name: "side", value });
    return;
  }
  if (key === "theme") {
    if (value === "dark" || value === "light") void setTheme({ appearance: value });
    return;
  }
  const next = setSetting({ settings: readStore("settings"), key, value });
  if (next) writeStore({ name: "settings", value: next });
};

// Theme (Q23): Herdr's `appearance` in settings.json; the Desk layout names gh44-dark and
// gh44-light, and Herdr follows the file live. Desk's tokens follow settings().
/** @param {{ appearance: "dark" | "light" }} params */
export const setTheme = async ({ appearance }) => {
  if (checking() || readAppearance() === appearance) return;
  const path = `${appHome()}/settings.json`;
  try {
    const text = await readTextFile(path);
    const next = setAppearanceText({ text, appearance });
    if (next === null) {
      showToast({ text: "Could not switch the theme: settings.json is not JSON." });
      return;
    }
    await writeTextFile(path, next, text);
  } catch (error) {
    showToast({ text: `Could not switch the theme: ${error instanceof Error ? error.message : String(error)}` });
  }
};

// ── The dialog ──

// ⌘, or the tab row's Settings button: opens on the section last shown (the comp starts on Desk).
// A dialog already open is replaced in place.
/** @param {{ tab?: string | null }} [params] */
export const openSettings = ({ tab = null } = {}) => {
  if (checking()) return;
  const shown = toSettingsTab(tab ?? readStore("settingsTab"));
  writeStore({ name: "settingsTab", value: shown });
  closeSettings();
  const id = openOverlay({ mod: "gh44-desk", kind: "dialog", frame: "none", modal: true, ...SETTINGS_BOX, props: { part: "settings" } });
  writeStore({ name: "settingsOverlay", value: id });
};

export const closeSettings = () => {
  const open = readStore("settingsOverlay");
  if (open) closeOverlay(String(open));
  writeStore({ name: "settingsOverlay", value: null });
};

// The dialog went (×, esc): forget its id if it is still this one.
/** @param {string | null} id */
export const forgetSettings = (id) => {
  if (id && readStore("settingsOverlay") === id) writeStore({ name: "settingsOverlay", value: null });
};

// ── Terminal and clean › Start mode ──

// An agent put on the stage for the first time opens in the start mode (desk.js openAgent).
/** @param {{ id: string }} params */
export const applyStartMode = ({ id }) => {
  const next = getModesWithStart({ modes: readStore("modes"), id, settings: readStore("settings"), lastMode: readStore("lastMode") });
  if (next) writeStore({ name: "modes", value: next });
};

// ── General › Open at start ──

// When Desk opens (the tab row's init): the tabs from last time stay, or the oldest wait goes on
// the stage. Herdr lists terminals a moment after start, so it waits for a world with members.
/** @param {{ cx: any, putOnStage: (p: { id: string }) => unknown }} params */
export const runOpenAtStart = ({ cx, putOnStage }) => {
  if (checking() || readSettings().openAtStart === "last") return;
  cx.spawn(async (/** @type {any} */ cx) => {
    for (let waited = 0; readWorld().members.length === 0 && waited < START_WAIT_MS; waited += START_POLL_MS) await cx.sleep(START_POLL_MS);
    const plan = getOpenAtStart({ settings: readStore("settings"), attention: getAttention({ members: readWorld().members }) });
    switch (plan.kind) {
      case "restore":
        return;
      case "attention":
        putOnStage({ id: plan.id });
        return;
      default:
        throw new Error(`unknown start plan: ${JSON.stringify(plan)}`);
    }
  });
};

// ── General › Closing a lead's tab ──

// Ask whether to stop the team of a lead whose tab just closed.
/** @param {{ lead: string, name: string }} params */
export const askToStopTeam = ({ lead, name }) => {
  if (checking()) return;
  closeSettings();
  const id = openOverlay({ mod: "gh44-desk", kind: "dialog", frame: "none", modal: true, ...CONFIRM_BOX, props: { part: "settings", confirm: "stopTeam", lead, name } });
  writeStore({ name: "settingsOverlay", value: id });
};

// Stop the lead and every agent under it (lib getTeamToStop), children first. Demo mode only says
// so: demo ids can match real terminals.
/** @param {{ lead: string, name: string }} params */
export const stopTeam = ({ lead, name }) => {
  if (checking()) return;
  if (isDemo()) {
    showToast({ text: STOP_COPY.stopped(name) });
    return;
  }
  try {
    const world = readWorld();
    const team = getTeamToStop({ lead, terminals: /** @type {any[]} */ (terminals() ?? []) });
    for (const address of [...team.reverse(), lead]) {
      const pane = getMember({ world, id: address })?.pane ?? null;
      if (pane) run("pane.close", { pane });
      else run("terminal.kill", { terminal: address });
    }
    showToast({ text: STOP_COPY.stopped(name) });
  } catch (error) {
    showToast({ text: STOP_COPY.failed({ name, reason: error instanceof Error ? error.message : String(error) }) });
  }
};
