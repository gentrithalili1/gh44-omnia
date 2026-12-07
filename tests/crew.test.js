import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  isOmniaIconsOn, getToggledOmniaIcons, getCrewState, getRawKidStatus, getCrewIcon, getStateColors, getPilotColors, getCrewOptions, getCrewPx,
  getLayerFile, getFamilyIcon, getFamilyColors, getFamilyTones, getCrownGold, CREW_PX, FAMILY_KINDS, PILOT_PALETTE, PILOT_MOTION, SMALL_PX,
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
const all = (icon) => [...icon.body, ...icon.front, ...icon.badge];
const names = (layers) => layers.map((l) => l.name);
const plain = (layers) => names(layers).map((n) => n.replace(/-error$/, ""));
const exists = (file) => existsSync(new URL(file, APP_ROOT));
const moving = (icon) => all(icon).filter((l) => l.motions.length > 0);

test("every Pilot state, role, motion level and size draws only art that exists", () => {
  for (const state of STATES) for (const role of ROLES) for (const motion of LEVELS) for (const px of CREW_PX) {
    for (const l of all(getCrewIcon({ state, role, motion, px }))) assert.ok(exists(getLayerFile({ layer: l, px })), `${state}/${role}: ${l.name}@${px}`);
  }
});

test("every family icon draws only art that exists", () => {
  for (const kind of FAMILY_KINDS) for (const isActive of [true, false]) for (const l of getFamilyIcon({ kind, isActive })) {
    for (const px of CREW_PX) assert.ok(exists(getLayerFile({ layer: l, px })), `${kind}: ${l.name}@${px}`);
  }
});

test("a layer is stroked exactly when its art has strokes, so fill-only art keeps one file", () => {
  const layers = [
    ...STATES.flatMap((state) => ROLES.flatMap((role) => all(getCrewIcon({ state, role })))),
    ...FAMILY_KINDS.flatMap((kind) => getFamilyIcon({ kind, isActive: true })),
  ];
  for (const l of layers) {
    const text = readFileSync(new URL(`mods/gh44-agents/icons/omnia/${l.name}.svg`, APP_ROOT), "utf8");
    assert.equal(l.isStroked, isStroked(text), l.name);
  }
});

test("the Pilot: suit, helmet, visor, face; a lead swaps the antenna for a crown and wears stripes; a sub-agent has no suit", () => {
  for (const state of STATES) {
    const agent = plain(getCrewIcon({ state, role: "agent" }).body);
    for (const part of ["pilot-suit", "pilot-shell", "pilot-visor", "pilot-antenna", "pilot-bulb"]) assert.ok(agent.includes(part), `${state}: ${part}`);
    const lead = plain(getCrewIcon({ state, role: "lead" }).body);
    assert.ok(lead.includes("pilot-crown") && !lead.includes("pilot-antenna"), state);
    assert.equal(lead.includes("pilot-stripes"), state !== "closed", state);
    const child = plain(getCrewIcon({ state, role: "child" }).body);
    assert.ok(!child.includes("pilot-suit") && !child.includes("pilot-arm") && child.includes("pilot-antenna"), state);
  }
});

test("one badge slot for every state but idle and closed, on top and never moving with the body", () => {
  const marks = { working: "badge-arc", needs: "badge-bang", done: "badge-check", error: "badge-x" };
  for (const role of ROLES) for (const state of ["idle", "closed"]) assert.deepEqual(getCrewIcon({ state, role }).badge, [], `${state}/${role}`);
  for (const state of Object.keys(marks)) for (const role of ROLES) {
    const icon = getCrewIcon({ state, role });
    const badge = names(icon.badge);
    assert.deepEqual(badge.slice(0, 2), ["badge-disc", "badge-rim"], state);
    assert.ok(badge.includes(marks[state]), `${state}/${role}`);
    assert.ok(!names([...icon.body, ...icon.front]).some((n) => n.startsWith("badge-")), state);
  }
  const arc = getCrewIcon({ state: "working", role: "agent" }).badge.find((l) => l.name === "badge-arc");
  assert.deepEqual(arc.motions, [{ prop: "spin", period: 900 }]);
  assert.ok(arc.box, "the loader turns around the badge's centre");
  assert.ok(getCrewIcon({ state: "needs", role: "agent" }).badge.every((l) => l.motions[0]?.prop === "opacity"));
});

test("working types on a keyboard, hands in opposite phase; at 12px the keyboard only; no orbit or scan", () => {
  const front = getCrewIcon({ state: "working", role: "agent", px: 20 }).front;
  assert.deepEqual(names(front), ["pilot-keyboard", "pilot-keyboard-rim", "pilot-keys", "pilot-typing-left", "pilot-typing-left-line", "pilot-typing-right", "pilot-typing-right-line"]);
  const left = front.find((l) => l.name === "pilot-typing-left").motions[0];
  const right = front.find((l) => l.name === "pilot-typing-right").motions[0];
  assert.equal(left.from, right.to);
  assert.equal(left.to, right.from);
  assert.deepEqual(names(getCrewIcon({ state: "working", role: "agent", px: SMALL_PX - 1 }).front), ["pilot-keyboard", "pilot-keyboard-rim"]);
  assert.deepEqual(names(getCrewIcon({ state: "working", role: "child", px: 20 }).front), names(front));
  assert.ok(names(getCrewIcon({ state: "working", role: "agent" }).body).includes("pilot-code"));
  assert.ok(!all(getCrewIcon({ state: "working", role: "agent" })).some((l) => /orbit|scan/.test(l.name)));
});

test("needs you raises its left hand and hops; done is still with its check badge; error tilts the head only", () => {
  const needs = getCrewIcon({ state: "needs", role: "agent" });
  assert.ok(names(needs.body).includes("pilot-hand"));
  assert.deepEqual(needs.bodyMotion, PILOT_MOTION.needs);
  assert.ok(!names(getCrewIcon({ state: "needs", role: "child" }).body).includes("pilot-hand"));
  const done = getCrewIcon({ state: "done", role: "agent" });
  assert.equal(done.bodyMotion, null);
  assert.deepEqual(done.front, []);
  assert.deepEqual(moving(done), []);
  for (const role of ROLES) {
    const error = getCrewIcon({ state: "error", role });
    for (const n of names(error.body)) assert.equal(n.endsWith("-error") || n === "pilot-face-error", !["pilot-suit", "pilot-stripes"].includes(n), `${role}: ${n}`);
    assert.deepEqual(error.bodyMotion, PILOT_MOTION.error);
    assert.deepEqual(names(error.front), ["pilot-sparks"]);
  }
});

test("idle hovers with a breathing light; closed is its pose, still; only working's loader spins", () => {
  const idle = getCrewIcon({ state: "idle", role: "agent" });
  assert.deepEqual(idle.bodyMotion, PILOT_MOTION.idle);
  assert.deepEqual(names(moving(idle)), ["pilot-bulb"]);
  for (const role of ROLES) {
    const closed = getCrewIcon({ state: "closed", role });
    assert.deepEqual(moving(closed), [], role);
    assert.ok(!names(closed.body).some((n) => /shine|glint|stripes/.test(n)), role);
  }
  assert.deepEqual(plain(getCrewIcon({ state: "closed", role: "agent" }).body), plain(getCrewIcon({ state: "idle", role: "agent" }).body).filter((n) => n !== "pilot-shine"));
  for (const state of STATES) for (const role of ROLES) {
    const spins = all(getCrewIcon({ state, role })).filter((l) => l.motions.some((m) => m.prop === "spin"));
    assert.deepEqual(names(spins), state === "working" ? ["badge-arc"] : [], `${state}/${role}`);
  }
});

test("motion levels: calm keeps only working's motion, off keeps none; the layers stay the same", () => {
  for (const state of STATES) {
    const full = getCrewIcon({ state, role: "agent" });
    const off = getCrewIcon({ state, role: "agent", motion: "off" });
    assert.equal(off.bodyMotion, null, state);
    assert.deepEqual(moving(off), [], state);
    assert.deepEqual(names(all(off)), names(all(full)), state);
    assert.deepEqual(getCrewIcon({ state, role: "agent", motion: "calm" }), state === "working" ? full : off, state);
  }
});

test("the plain family: one colour each; only a reachable remote's light and a running terminal's cursor move", () => {
  for (const kind of FAMILY_KINDS) {
    const moves = getFamilyIcon({ kind, isActive: true }).filter((l) => l.motions.length > 0);
    assert.deepEqual(names(moves), kind === "remote" ? ["remote-light"] : kind === "terminal" ? ["terminal-cursor"] : [], kind);
    assert.ok(getFamilyIcon({ kind, isActive: false }).every((l) => l.motions.length === 0), kind);
    for (const motion of ["calm", "off"]) assert.ok(getFamilyIcon({ kind, motion, isActive: true }).every((l) => l.motions.length === 0), `${kind}/${motion}`);
  }
  assert.ok(!names(getFamilyIcon({ kind: "terminal", isActive: false })).includes("terminal-cursor"));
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

const dark = { background: "#101114", foreground: "#DFE1E5", done: "#9EBF7A", unknown: "#5C5F66", ansi1: "#FD5D62", ansi3: "#D4B25E", ansi5: "#B48EF0", ansi6: "#5CB8A2", muted: "#A9ADB3", dim: "#8B8F95", idle: "#8B9097" };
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
  assert.equal(getPilotColors(dark, { state: "idle" }).crown, "#f7c948");
  assert.equal(getFamilyColors(light).leads, "#c99a06");
});

test("the Pilot's palette: fixed, dark or light; visor and light lit by state; the badge in the state's colour; closed in greys", () => {
  const idle = getPilotColors(dark, { state: "idle" });
  assert.equal(idle.shell, "#ece6da");
  assert.equal(idle.line, "transparent");
  assert.equal(idle.visor, PILOT_PALETTE.navy);
  assert.equal(idle.eye, PILOT_PALETTE.glow);
  const error = getPilotColors(light, { state: "error" });
  assert.equal(error.shell, "#ffffff");
  assert.equal(error.line, "#b9c0cf");
  assert.equal(error.visor, dark.ansi1);
  assert.equal(error.badge, dark.ansi1);
  assert.equal(error.eye, PILOT_PALETTE.navy);
  const closed = getPilotColors(dark, { state: "closed" });
  assert.deepEqual([closed.shell, closed.suit, closed.visor, closed.eye, closed.light, closed.crown, closed.line], ["#6b7076", "#4f545a", "#2a2e33", "#9aa0a6", "#9aa0a6", "#4f545a", "transparent"]);
  assert.equal(getPilotColors(light, { state: "closed" }).shell, "#d5d8dc");
});

test("every Pilot and family tone has a colour", () => {
  for (const state of STATES) for (const role of ROLES) {
    const colors = getPilotColors(dark, { state });
    for (const l of all(getCrewIcon({ state, role }))) assert.ok(colors[l.tone], `${state}/${role}: ${l.name} ${l.tone}`);
  }
  const tones = { main: "x", ...getFamilyTones(dark) };
  for (const kind of FAMILY_KINDS) {
    assert.ok(getFamilyColors(dark)[kind], kind);
    for (const l of getFamilyIcon({ kind, isActive: true })) assert.ok(tones[l.tone], `${kind}: ${l.name}`);
  }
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
