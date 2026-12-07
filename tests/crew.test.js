import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  isOmniaIconsOn, getToggledOmniaIcons, getCrewState, getRawKidStatus, getCrewIcon, getStateColors, getPilotColors, getCrewOptions, getCrewPx,
  getLayerFile, getFamilyIcon, getFamilyColors, getFamilyVisor, getCrownGold, CREW_PX, FAMILY_KINDS, PILOT_PALETTE, PILOT_MOTION,
} from "../gh44-omnia/mods/gh44-agents/crew.js";
import { readMasters, isStroked, getSizedSvg, SIZES, OMNIA_ICON_DIR } from "../tools/size-omnia-icons.mjs";
import { readdirSync } from "node:fs";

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

test("Herdr's statuses map to Pilot states: blocked is needs you, anything unknown is idle", () => {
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
const LEVELS = ["full", "calm", "off"];
const all = (icon) => [...icon.back, ...icon.body, ...icon.front];
const names = (layers) => layers.map((l) => l.name);
const exists = (file) => existsSync(new URL(file, APP_ROOT));

test("every Pilot state, role and motion level draws only art that exists, at every pixel size", () => {
  for (const state of STATES) for (const role of ROLES) for (const motion of LEVELS) {
    for (const l of all(getCrewIcon({ state, role, motion }))) {
      for (const px of CREW_PX) assert.ok(exists(getLayerFile({ layer: l, px })), `${state}/${role}: ${l.name}@${px}`);
    }
  }
});

test("every family icon draws only art that exists", () => {
  for (const kind of FAMILY_KINDS) for (const l of getFamilyIcon({ kind })) {
    for (const px of CREW_PX) assert.ok(exists(getLayerFile({ layer: l, px })), `${kind}: ${l.name}@${px}`);
  }
});

test("a layer is stroked exactly when its art has strokes, so fill-only art keeps one file", () => {
  const layers = [...STATES.flatMap((state) => ROLES.flatMap((role) => all(getCrewIcon({ state, role })))), ...FAMILY_KINDS.flatMap((kind) => getFamilyIcon({ kind }))];
  for (const l of layers) {
    const body = readFileSync(new URL(`mods/gh44-agents/icons/omnia/${l.name}.svg`, APP_ROOT), "utf8").replace(/^<svg[^>]*>/, "");
    const shapes = (body.match(/<(circle|path|rect|ellipse)\b/g) ?? []).length;
    const unstroked = (body.match(/stroke="none"/g) ?? []).length;
    assert.equal(l.isStroked, unstroked < shapes, l.name);
  }
});

test("the Pilot: suit, shell, visor and face; a lead swaps the antenna for a crown; a sub-agent drops the suit and the hand", () => {
  for (const state of STATES.filter((s) => s !== "closed")) {
    const agent = names(getCrewIcon({ state, role: "agent" }).body).map((n) => n.replace(/-error$/, ""));
    for (const part of ["pilot-suit", "pilot-shell", "pilot-visor", "pilot-antenna", "pilot-bulb"]) assert.ok(agent.includes(part), `${state}: ${part}`);
    assert.ok(!agent.includes("pilot-crown"), state);
    const lead = names(getCrewIcon({ state, role: "lead" }).body).map((n) => n.replace(/-error$/, ""));
    assert.ok(lead.includes("pilot-crown") && !lead.includes("pilot-antenna") && !lead.includes("pilot-bulb"), state);
    const child = names(getCrewIcon({ state, role: "child" }).body).map((n) => n.replace(/-error$/, ""));
    assert.ok(!child.includes("pilot-suit") && !child.includes("pilot-arm") && child.includes("pilot-antenna"), state);
  }
  assert.ok(names(getCrewIcon({ state: "needs", role: "agent" }).body).includes("pilot-hand"));
});

test("each state's extras: working's orbit and scan, done's check and visor twinkle, error's sparks", () => {
  const extras = (state) => [names(getCrewIcon({ state, role: "agent" }).back), names(getCrewIcon({ state, role: "agent" }).front)];
  assert.deepEqual(extras("idle"), [[], []]);
  assert.deepEqual(extras("needs"), [[], []]);
  assert.deepEqual(extras("working"), [["pilot-orbit-arc", "pilot-orbit-moon"], []]);
  assert.deepEqual(extras("done"), [[], ["pilot-done-check", "pilot-visor-twinkle"]]);
  assert.deepEqual(extras("error"), [[], ["pilot-sparks"]]);
  assert.ok(names(getCrewIcon({ state: "working", role: "agent" }).body).includes("pilot-scan"));
  assert.deepEqual(names(all(getCrewIcon({ state: "closed", role: "agent" }))), ["pilot-closed"]);
  assert.deepEqual(names(all(getCrewIcon({ state: "closed", role: "lead" }))), ["pilot-closed", "pilot-crown"]);
});

test("motion: idle hovers, needs you hops, error jitters, done is still but its twinkle; only working spins", () => {
  assert.deepEqual(getCrewIcon({ state: "idle", role: "agent" }).bodyMotion, PILOT_MOTION.idle);
  assert.equal(PILOT_MOTION.idle.prop, "top");
  assert.ok(PILOT_MOTION.needs.to < 0);
  const done = getCrewIcon({ state: "done", role: "agent" });
  assert.equal(done.bodyMotion, null);
  assert.deepEqual(all(done).flatMap((l) => l.motions.map((m) => m.prop)), ["opacity"]);
  for (const state of STATES.filter((s) => s !== "working")) for (const role of ROLES) {
    assert.ok(all(getCrewIcon({ state, role })).every((l) => l.motions.every((m) => m.prop !== "spin")), `${state}/${role}`);
  }
  assert.equal(PILOT_MOTION.error.prop, "left");
  const working = getCrewIcon({ state: "working", role: "agent" });
  assert.equal(working.bodyMotion, null);
  assert.ok(working.back.every((l) => l.motions[0]?.prop === "spin"));
  const bulb = (state) => getCrewIcon({ state, role: "agent" }).body.find((l) => l.name.startsWith("pilot-bulb"))?.motions[0]?.prop;
  assert.equal(bulb("idle"), "opacity");
  assert.equal(bulb("working"), "opacity");
  assert.equal(bulb("needs"), "opacity");
  assert.equal(getCrewIcon({ state: "closed", role: "agent" }).bodyMotion, null);
});

test("motion levels: calm keeps only working's motion, off keeps none; the layers stay the same", () => {
  for (const state of STATES) {
    const full = getCrewIcon({ state, role: "agent" });
    const off = getCrewIcon({ state, role: "agent", motion: "off" });
    assert.equal(off.bodyMotion, null, state);
    assert.ok(all(off).every((l) => l.motions.length === 0), state);
    assert.deepEqual(names(all(off)), names(all(full)), state);
    const calm = getCrewIcon({ state, role: "agent", motion: "calm" });
    assert.deepEqual(calm, state === "working" ? full : off, state);
  }
});

test("family icons move only at full motion", () => {
  assert.ok(getFamilyIcon({ kind: "space" }).some((l) => l.motions.length > 0));
  for (const motion of ["calm", "off"]) for (const kind of FAMILY_KINDS) {
    assert.ok(getFamilyIcon({ kind, motion }).every((l) => l.motions.length === 0), `${kind}/${motion}`);
  }
});

test("options default to medium and full motion; unknown values fall back", () => {
  assert.deepEqual(getCrewOptions(undefined), { size: "medium", motion: "full" });
  assert.deepEqual(getCrewOptions({ size: "large", motion: "off", isVisorTinted: true }), { size: "large", motion: "off" });
  assert.deepEqual(getCrewOptions({ size: "huge", motion: 3 }), { size: "medium", motion: "full" });
});

test("sizes are -2, +2 and +6px on each place's own icon size (list rows 16, 20, 24), medium by default, capped where asked", () => {
  assert.equal(getCrewPx({ base: 18, size: "small" }), 16);
  assert.equal(getCrewPx({ base: 18, size: getCrewOptions(undefined).size }), 20);
  assert.equal(getCrewPx({ base: 18, size: "large" }), 24);
  assert.equal(getCrewPx({ base: 12, size: "large", max: 14 }), 14);
});

test("a stroked layer takes the file drawn for the nearest pixel size, so its strokes keep their width; a fill-only one has one file", () => {
  const line = getCrewIcon({ state: "idle", role: "agent" }).body.find((l) => l.name === "pilot-line");
  assert.equal(getLayerFile({ layer: line, px: 22 }), "mods/gh44-agents/icons/omnia/22/pilot-line.svg");
  assert.equal(getLayerFile({ layer: line, px: 21 }), "mods/gh44-agents/icons/omnia/20/pilot-line.svg");
  assert.equal(getLayerFile({ layer: line, px: 40 }), "mods/gh44-agents/icons/omnia/28/pilot-line.svg");
  const shell = getCrewIcon({ state: "error", role: "agent" }).body.find((l) => l.name === "pilot-shell-error");
  assert.equal(getLayerFile({ layer: shell, px: 22 }), "mods/gh44-agents/icons/omnia/pilot-shell-error.svg");
  const width = (px) => +/stroke-width="([\d.]+)"/.exec(readFileSync(new URL(getLayerFile({ layer: line, px }), APP_ROOT), "utf8").replace(/^<svg[^>]*>/, ""))[1];
  // Drawn width in px: units * px / 16, the same at every size.
  assert.ok(Math.abs(width(14) * 14 / 16 - width(24) * 24 / 16) < 0.01);
});

test("error tilts the whole Pilot", () => {
  for (const role of ROLES) {
    const body = names(getCrewIcon({ state: "error", role }).body);
    assert.ok(body.every((n) => n.endsWith("-error") || n === "pilot-face-error"), `${role}: ${body}`);
  }
});

const dark = { background: "#101114", foreground: "#DFE1E5", done: "#9EBF7A", unknown: "#5C5F66", ansi1: "#FD5D62", ansi3: "#D4B25E", ansi5: "#B48EF0", ansi6: "#5CB8A2", muted: "#A9ADB3", dim: "#8B8F95" };
const light = { ...dark, background: "#FAF7F3", foreground: "#2B2D30" };

test("states take the theme's cyan, green and red; needs you is a fixed orange-amber, apart from the crown's gold", () => {
  assert.deepEqual(getStateColors(dark), { idle: "#DFE1E5", working: "#5CB8A2", needs: "#ff8a3d", done: "#9EBF7A", error: "#FD5D62", closed: "#5C5F66" });
  assert.equal(getStateColors(light).needs, "#c85a00");
  assert.equal(getCrownGold(dark), "#f7c948");
  assert.equal(getCrownGold(light), "#c99a06");
});

test("a lead's crown is gold with a glint that twinkles, still with motion off", () => {
  const lead = getCrewIcon({ state: "working", role: "lead" }).body;
  assert.equal(lead.find((l) => l.name === "pilot-crown")?.tone, "crown");
  assert.equal(lead.find((l) => l.name === "pilot-crown-glint")?.motions[0]?.prop, "opacity");
  assert.deepEqual(getCrewIcon({ state: "idle", role: "lead", motion: "off" }).body.find((l) => l.name === "pilot-crown-glint")?.motions, []);
  assert.ok(!getCrewIcon({ state: "idle", role: "agent" }).body.some((l) => l.name.startsWith("pilot-crown")));
  assert.equal(getPilotColors(dark, { state: "idle" }).crown, "#f7c948");
  assert.equal(getPilotColors(dark, { state: "idle" }).glint, "#fffbe6");
  assert.equal(getFamilyColors(light).leads, "#c99a06");
  assert.equal(getCrewIcon({ state: "idle", role: "lead" }).body.find((l) => l.name === "pilot-stripes")?.tone, "crown");
  assert.ok(getCrewIcon({ state: "error", role: "lead" }).body.some((l) => l.name === "pilot-stripes-error"));
  for (const role of ["agent", "child"]) assert.ok(!getCrewIcon({ state: "idle", role }).body.some((l) => l.name.startsWith("pilot-stripes")), role);
  assert.ok(!getCrewIcon({ state: "closed", role: "lead" }).body.some((l) => l.name.startsWith("pilot-stripes")));
});

test("the Pilot's palette is fixed, dark or light by the background; its visor and light take the state's colour, idle's stay navy and glow", () => {
  const idle = getPilotColors(dark, { state: "idle" });
  assert.equal(idle.shell, "#ece6da");
  assert.equal(idle.line, "transparent");
  assert.equal(idle.suit, "#8a96b8");
  assert.equal(idle.visor, PILOT_PALETTE.navy);
  assert.equal(idle.eye, PILOT_PALETTE.glow);
  assert.equal(idle.light, PILOT_PALETTE.glow);
  const error = getPilotColors(light, { state: "error" });
  assert.equal(error.shell, "#ffffff");
  assert.equal(error.line, "#b9c0cf");
  assert.equal(error.suit, "#6f7fa6");
  assert.equal(error.visor, dark.ansi1);
  assert.equal(error.eye, PILOT_PALETTE.navy);
  assert.equal(error.light, dark.ansi1);
  assert.equal(error.crown, "#c99a06");
});

test("every Pilot and family tone has a colour", () => {
  for (const state of STATES) for (const role of ROLES) {
    const colors = getPilotColors(dark, { state });
    for (const l of all(getCrewIcon({ state, role }))) assert.ok(colors[l.tone], `${state}/${role}: ${l.name} ${l.tone}`);
  }
  for (const kind of FAMILY_KINDS) {
    assert.ok(getFamilyColors(dark)[kind], kind);
    for (const l of getFamilyIcon({ kind })) assert.ok(["main", "visor"].includes(l.tone), `${kind}: ${l.name}`);
  }
  assert.equal(getFamilyVisor(dark), dark.background);
  assert.equal(getFamilyVisor(light), light.foreground);
});

test("the per-size art is what tools/size-omnia-icons.mjs makes from the masters, nothing more", () => {
  const masters = readMasters();
  const stroked = masters.filter((m) => isStroked(m.text));
  assert.ok(stroked.length > 0);
  assert.deepEqual(SIZES, CREW_PX);
  for (const px of SIZES) {
    assert.deepEqual(readdirSync(`${OMNIA_ICON_DIR}${px}`).sort(), stroked.map((m) => `${m.name}.svg`).sort(), String(px));
    for (const m of stroked) assert.equal(readFileSync(`${OMNIA_ICON_DIR}${px}/${m.name}.svg`, "utf8"), getSizedSvg({ text: m.text, px }), `${px}/${m.name}`);
  }
});

test("the copies of crew.js and crewIcon.js in the other mods match gh44-agents'", () => {
  const read = (path) => readFileSync(new URL(path, MODS), "utf8");
  for (const mod of ["gh44-omnia", "gh44-omnia-tabs", "gh44-spaces", "gh44-running"]) assert.equal(read(`${mod}/crew.js`), read("gh44-agents/crew.js"), mod);
  for (const mod of ["gh44-omnia", "gh44-omnia-tabs", "gh44-spaces", "gh44-running"]) assert.equal(read(`${mod}/crewIcon.js`), read("gh44-agents/crewIcon.js"), mod);
});
