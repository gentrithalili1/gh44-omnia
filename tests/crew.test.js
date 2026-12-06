import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  isOmniaIconsOn, getToggledOmniaIcons, getCrewState, getRawKidStatus, getCrewIcon, getStateColors, getFaceColors, CREW_FOLDER,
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
const names = (icon) => icon.layers.map((l) => l.file.slice(CREW_FOLDER.length + 1, -".svg".length));

test("every state and role draws only art that exists", () => {
  for (const state of STATES) for (const role of ROLES) {
    for (const l of getCrewIcon({ state, role }).layers) assert.ok(existsSync(new URL(l.file, APP_ROOT)), `${state}/${role}: ${l.file}`);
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
    assert.equal(child.find((l) => l.file.includes("/shell-tint"))?.opacity, 0.28, state);
    assert.ok(child.some((l) => l.file.includes("/shell-ring")), state);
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

test("only working, needs you and idle move: the loader orbits, the eyes scan, the hand bounces, the face dozes", () => {
  const working = getCrewIcon({ state: "working", role: "agent" });
  assert.deepEqual(working.layers.filter((l) => l.motion === "spin").map((l) => l.isOrbit), [true, true]);
  assert.ok(working.layers.some((l) => l.motion === "glance"));
  assert.ok(getCrewIcon({ state: "needs", role: "agent" }).bounce < 0);
  assert.ok(getCrewIcon({ state: "idle", role: "agent" }).layers.some((l) => l.motion === "snooze"));
  for (const state of ["done", "error", "closed"]) {
    const icon = getCrewIcon({ state, role: "agent" });
    assert.equal(icon.bounce, 0, state);
    assert.ok(icon.layers.every((l) => l.motion === null), state);
  }
});

test("error tilts the whole helmet", () => {
  for (const role of ROLES) {
    const helmet = names(getCrewIcon({ state: "error", role })).filter((n) => n !== "error-sparks");
    assert.ok(helmet.every((n) => n.endsWith("-error")), `${role}: ${helmet}`);
  }
});

const dark = { background: "#101114", foreground: "#DFE1E5", idle: "#868A92", done: "#9EBF7A", unknown: "#5C5F66", ansi1: "#FD5D62", ansi3: "#D4B25E", ansi6: "#5CB8A2" };
const light = { ...dark, background: "#FAF7F3", foreground: "#2B2D30" };

test("states take the theme's cyan, amber, green and red; the visor is always the dark one of ink and paper", () => {
  assert.deepEqual(getStateColors(dark), { idle: "#868A92", working: "#5CB8A2", needs: "#D4B25E", done: "#9EBF7A", error: "#FD5D62", closed: "#5C5F66" });
  assert.deepEqual(getFaceColors(dark), { visor: "#101114", eye: "#DFE1E5", crown: "#DFE1E5" });
  assert.deepEqual(getFaceColors(light), { visor: "#2B2D30", eye: "#FAF7F3", crown: "#2B2D30" });
});

test("the copies of crew.js and crewIcon.js in the other mods match gh44-agents'", () => {
  const read = (path) => readFileSync(new URL(path, MODS), "utf8");
  for (const mod of ["gh44-omnia", "gh44-omnia-tabs", "gh44-spaces"]) assert.equal(read(`${mod}/crew.js`), read("gh44-agents/crew.js"), mod);
  for (const mod of ["gh44-omnia-tabs", "gh44-spaces"]) assert.equal(read(`${mod}/crewIcon.js`), read("gh44-agents/crewIcon.js"), mod);
});
