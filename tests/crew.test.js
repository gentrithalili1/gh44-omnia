import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  isOmniaIconsOn, getToggledOmniaIcons, getCrewState, getRawKidStatus, getCrewIcon, getStateColors, getFaceColors, getCrewOptions, getCrewPx, getLayerFile, CREW_PX,
} from "../gh44-omnia/mods/gh44-agents/crew.js";

const MODS = new URL("../gh44-omnia/mods/", import.meta.url);
const APP_ROOT = new URL("../gh44-omnia/", import.meta.url);

test("Omnia icons are off until someone turns them on, and the switch flips them", () => {
  assert.equal(isOmniaIconsOn(undefined), false);
  assert.equal(isOmniaIconsOn(null), false);
  assert.equal(isOmniaIconsOn(false), false);
  assert.equal(isOmniaIconsOn(true), true);
  assert.equal(getToggledOmniaIcons(undefined), true);
  assert.equal(getToggledOmniaIcons(true), false);
  assert.equal(getToggledOmniaIcons(false), true);
});

test("Herdr's statuses map to Crew states: blocked is needs you, anything unknown is idle", () => {
  assert.equal(getCrewState("working"), "working");
  assert.equal(getCrewState("blocked"), "needs");
  assert.equal(getCrewState("done"), "done");
  assert.equal(getCrewState("idle"), "idle");
  assert.equal(getCrewState("error"), "error");
  assert.equal(getCrewState("closed"), "closed");
  assert.equal(getCrewState(undefined), "idle");
  assert.equal(getCrewState("starting"), "idle");
});

test("a pane-less sub-agent's error is its own state with Omnia icons, blocked without; its done is idle", () => {
  assert.equal(getRawKidStatus({ status: "error", hasErrorState: true }), "error");
  assert.equal(getRawKidStatus({ status: "error", hasErrorState: false }), "blocked");
  assert.equal(getRawKidStatus({ status: "done", hasErrorState: true }), "idle");
  assert.equal(getRawKidStatus({ status: "done", hasErrorState: false }), "idle");
  assert.equal(getRawKidStatus({ status: "working", hasErrorState: false }), "working");
});

const STATES = ["idle", "working", "needs", "done", "error", "closed"];
const ROLES = ["agent", "lead", "child"];
const names = (icon) => icon.layers.map((l) => l.name);

test("every state and role draws only art that exists", () => {
  for (const state of STATES) for (const role of ROLES) {
    for (const l of getCrewIcon({ state, role }).layers) {
      for (const px of CREW_PX) {
        const file = getLayerFile({ layer: l, px });
        assert.ok(existsSync(new URL(file, APP_ROOT)), `${state}/${role}: ${file}`);
      }
    }
  }
});

test("every state but closed is the helmet with its visor and face; a lead adds a crown, a sub-agent is outlined with a tint", () => {
  for (const state of STATES.filter((s) => s !== "closed")) {
    const agent = names(getCrewIcon({ state, role: "agent" }));
    assert.ok(agent.some((n) => n.startsWith("shell")), state);
    assert.ok(agent.some((n) => n.startsWith("visor")), state);
    assert.ok(agent.some((n) => n.startsWith("face-")), state);
    assert.ok(!agent.some((n) => n.startsWith("crown")), state);
    assert.ok(names(getCrewIcon({ state, role: "lead" })).some((n) => n.startsWith("crown")), state);
    const child = getCrewIcon({ state, role: "child" }).layers;
    assert.ok((child.find((l) => l.name.startsWith("shell-tint"))?.opacity ?? 1) < 1, state);
    assert.ok(child.some((l) => l.name.startsWith("shell-ring")), state);
  }
});

test("each state adds at most one piece: the loader arc, a raised hand, a flag, sparks", () => {
  const extras = (state) => names(getCrewIcon({ state, role: "agent" })).filter((n) => !/^(shell|visor|face-|crown)/.test(n));
  assert.deepEqual(extras("idle"), []);
  assert.deepEqual(extras("working"), ["working-arc", "working-moon"]);
  assert.deepEqual(extras("needs"), ["needs-hand"]);
  assert.deepEqual(extras("done"), ["done-flag"]);
  assert.deepEqual(extras("error"), ["error-sparks"]);
  assert.deepEqual(names(getCrewIcon({ state: "closed", role: "agent" })), ["closed"]);
  assert.deepEqual(names(getCrewIcon({ state: "closed", role: "lead" })), ["closed", "crown"]);
});

test("only working and needs you move: the loader orbits, the eyes scan, the hand bounces", () => {
  const working = getCrewIcon({ state: "working", role: "agent" });
  assert.deepEqual(working.layers.filter((l) => l.motion === "spin").map((l) => l.isOrbit), [true, true]);
  assert.ok(working.layers.some((l) => l.motion === "glance"));
  assert.ok(getCrewIcon({ state: "needs", role: "agent" }).bounce < 0);
  for (const state of ["idle", "done", "error", "closed"]) {
    const icon = getCrewIcon({ state, role: "agent" });
    assert.equal(icon.bounce, 0, state);
    assert.ok(icon.layers.every((l) => l.motion === null), state);
  }
});

test("idle is quiet: a faint foreground shell, still", () => {
  const opacity = (role, part) => getCrewIcon({ state: "idle", role }).layers.find((l) => l.name === part)?.opacity;
  assert.equal(opacity("agent", "shell"), 0.4);
  assert.equal(opacity("lead", "shell"), 0.4);
  assert.equal(opacity("child", "shell-tint"), 0.16);
  assert.equal(opacity("child", "shell-ring"), 0.45);
  assert.equal(opacity("agent", "crown"), undefined);
  assert.equal(opacity("lead", "crown"), 1);
  assert.equal(getStateColors(dark).idle, dark.foreground);
});

test("motion: calm keeps only working's orbit, off keeps nothing; both stop the bounce", () => {
  for (const state of STATES) {
    const calm = getCrewIcon({ state, role: "agent", motion: "calm" });
    assert.ok(calm.layers.every((l) => l.motion === null || l.motion === "spin"), state);
    assert.equal(calm.bounce, 0, state);
    const off = getCrewIcon({ state, role: "agent", motion: "off" });
    assert.ok(off.layers.every((l) => l.motion === null), state);
    assert.equal(off.bounce, 0, state);
    assert.deepEqual(names(off), names(getCrewIcon({ state, role: "agent" })), state);
  }
  assert.equal(getCrewIcon({ state: "working", role: "agent", motion: "calm" }).layers.filter((l) => l.motion === "spin").length, 2);
});

test("options default to medium, full motion and a plain visor; unknown values fall back", () => {
  assert.deepEqual(getCrewOptions(undefined), { size: "medium", motion: "full", isVisorTinted: false });
  assert.deepEqual(getCrewOptions({ size: "large", motion: "off", isVisorTinted: true }), { size: "large", motion: "off", isVisorTinted: true });
  assert.deepEqual(getCrewOptions({ size: "huge", motion: 3, isVisorTinted: "yes" }), { size: "medium", motion: "full", isVisorTinted: false });
});

test("sizes are -2, +2 and +6px on each place's own icon size (list rows 16, 20, 24), medium by default, capped where asked", () => {
  assert.equal(getCrewPx({ base: 18, size: "small" }), 16);
  assert.equal(getCrewPx({ base: 18, size: getCrewOptions(undefined).size }), 20);
  assert.equal(getCrewPx({ base: 18, size: "large" }), 24);
  assert.equal(getCrewPx({ base: 12, size: "large", max: 14 }), 14);
});

test("done moves the whole helmet aside, clear of its flag", () => {
  for (const role of ROLES) {
    const helmet = names(getCrewIcon({ state: "done", role })).filter((n) => !n.startsWith("done-flag"));
    assert.ok(helmet.every((n) => n.endsWith("-done") || n === "face-done"), `${role}: ${helmet}`);
  }
});

test("a stroked layer takes the file drawn for the nearest pixel size, so its strokes keep their width; a fill-only one has one file", () => {
  const ring = getCrewIcon({ state: "working", role: "child" }).layers.find((l) => l.name === "shell-ring");
  assert.equal(getLayerFile({ layer: ring, px: 22 }), "mods/gh44-agents/icons/crew/22/shell-ring.svg");
  assert.equal(getLayerFile({ layer: ring, px: 21 }), "mods/gh44-agents/icons/crew/20/shell-ring.svg");
  assert.equal(getLayerFile({ layer: ring, px: 40 }), "mods/gh44-agents/icons/crew/28/shell-ring.svg");
  const shell = getCrewIcon({ state: "error", role: "agent" }).layers.find((l) => l.name === "shell-error");
  assert.equal(getLayerFile({ layer: shell, px: 22 }), "mods/gh44-agents/icons/crew/shell-error.svg");
  const width = (px) => +/stroke-width="([\d.]+)"/.exec(readFileSync(new URL(getLayerFile({ layer: ring, px }), APP_ROOT), "utf8").replace(/^<svg[^>]*>/, ""))[1];
  // Drawn width in px: units * px / 16, the same at every size.
  assert.ok(Math.abs(width(14) * 14 / 16 - width(24) * 24 / 16) < 0.01);
});

test("error tilts the whole helmet", () => {
  for (const role of ROLES) {
    const helmet = names(getCrewIcon({ state: "error", role })).filter((n) => n !== "error-sparks");
    assert.ok(helmet.every((n) => n.endsWith("-error")), `${role}: ${helmet}`);
  }
});

const dark = { background: "#101114", foreground: "#DFE1E5", done: "#9EBF7A", unknown: "#5C5F66", ansi1: "#FD5D62", ansi3: "#D4B25E", ansi6: "#5CB8A2" };
const light = { ...dark, background: "#FAF7F3", foreground: "#2B2D30" };

test("states take the theme's cyan, amber, green and red; the visor is always the dark one of ink and paper", () => {
  assert.deepEqual(getStateColors(dark), { idle: "#DFE1E5", working: "#5CB8A2", needs: "#D4B25E", done: "#9EBF7A", error: "#FD5D62", closed: "#5C5F66" });
  assert.deepEqual(getFaceColors(dark), { visor: "#101114", eye: "#DFE1E5", crown: "#DFE1E5" });
  assert.deepEqual(getFaceColors(light), { visor: "#2B2D30", eye: "#FAF7F3", crown: "#2B2D30" });
});

test("a tinted visor takes a dark shade of its state's colour, never idle's or closed's", () => {
  const visor = (state) => getFaceColors(dark, { state, isVisorTinted: true }).visor;
  assert.equal(visor("idle"), dark.background);
  assert.equal(visor("closed"), dark.background);
  // 30% of the error red (#FD5D62) into the dark background (#101114).
  assert.equal(visor("error"), "#57282b");
  assert.notEqual(visor("working"), dark.background);
  assert.equal(getFaceColors(dark, { state: "error", isVisorTinted: false }).visor, dark.background);
});

test("the copies of crew.js and crewIcon.js in the other mods match gh44-agents'", () => {
  const read = (path) => readFileSync(new URL(path, MODS), "utf8");
  for (const mod of ["gh44-omnia", "gh44-omnia-tabs", "gh44-spaces"]) assert.equal(read(`${mod}/crew.js`), read("gh44-agents/crew.js"), mod);
  for (const mod of ["gh44-omnia", "gh44-omnia-tabs", "gh44-spaces"]) assert.equal(read(`${mod}/crewIcon.js`), read("gh44-agents/crewIcon.js"), mod);
});
